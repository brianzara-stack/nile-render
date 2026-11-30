#!/usr/bin/env node
/**
 * clip-finder — find, cut and caption clips ourselves, without Particle.
 *
 *   1. Ask the clip-finder edge function for episodes to process (newest
 *      unprocessed episodes of watchlist shows with own_clips = true).
 *   2. Download each episode once and keep that exact file.
 *   3. Transcribe it with Whisper (scripts/transcribe.py, fast model) — word
 *      timings come from the file we cut, so dynamic ads can't shift them.
 *   4. Send the transcript, in sentence-sized segments, to the edge function,
 *      which asks Claude for the best moments (the API key stays in Supabase).
 *   5. Cut each moment with ffmpeg, re-transcribe just the cut with a more
 *      accurate model for the burned-in captions, upload the MP3 to the
 *      social-clips bucket and record a social_clips row with status 'found'.
 *
 * The clip robot then renders 'found' rows (SOURCE=nile) into videos with
 * status 'review'. Nothing here posts anywhere.
 *
 * Env:
 *   SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY   required
 *   MAX_EPISODES     episodes per run (default 2)
 *   EPISODE_ID       process one specific public.clips id (ignores "already done")
 *   FIND_MODEL       Whisper model for the whole episode (default base.en)
 *   CAPTION_MODEL    Whisper model for each cut (default medium.en)
 *   DRY_RUN=1        find and cut, but no upload and no records
 *   WORK_DIR         scratch directory (default ./clip-finder-work)
 *
 * Run from the repo root:  node scripts/clip-finder.mjs
 */
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import fs from "node:fs/promises";
import { createWriteStream } from "node:fs";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const run = promisify(execFile);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const WORK = path.resolve(process.env.WORK_DIR ?? path.join(ROOT, "clip-finder-work"));
const SUPABASE_URL = process.env.SUPABASE_URL?.replace(/\/$/, "");
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const DRY_RUN = process.env.DRY_RUN === "1";
const MAX_EPISODES = Number(process.env.MAX_EPISODES ?? 2);
const FIND_MODEL = process.env.FIND_MODEL || "base.en";
const CAPTION_MODEL = process.env.CAPTION_MODEL || "medium.en";
const BUCKET = "social-clips";

const log = (...a) => console.log("[clip-finder]", ...a);
const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);

async function callFunction(body) {
  const res = await fetch(`${SUPABASE_URL}/functions/v1/clip-finder`, {
    method: "POST",
    headers: { Authorization: `Bearer ${SERVICE_KEY}`, apikey: SERVICE_KEY, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`clip-finder ${body.action} → ${res.status}: ${text.slice(0, 400)}`);
  return JSON.parse(text);
}

async function download(url, file) {
  const res = await fetch(url, { redirect: "follow", headers: { "User-Agent": "TheNile/1.0 (+https://thenile.app)" } });
  if (!res.ok || !res.body) throw new Error(`download → ${res.status}`);
  await pipeline(Readable.fromWeb(res.body), createWriteStream(file));
}

async function transcribe(audio, model, out) {
  const { stderr } = await run("python3", [path.join(ROOT, "scripts", "transcribe.py"), audio, "--model", model, "--out", out], {
    maxBuffer: 1 << 26,
    timeout: 90 * 60 * 1000,
  });
  if (stderr.trim()) log(stderr.trim().split("\n").at(-1));
  return JSON.parse(await fs.readFile(out, "utf8"));
}

/**
 * Sentence-sized segments for the model: break after . ? ! (4+ words), at a
 * pause over a second, or at 40 words. Each is [index, start, end, text].
 */
function segmentsFor(words) {
  const out = [];
  let cur = [];
  const flush = () => {
    if (!cur.length) return;
    out.push([out.length, cur[0][1], cur.at(-1)[2], cur.map((w) => w[0]).join(" ")]);
    cur = [];
  };
  words.forEach((w, i) => {
    cur.push(w);
    const next = words[i + 1];
    const pause = next ? next[1] - w[2] : 0;
    if ((/[.?!]["”']?$/.test(w[0]) && cur.length >= 4) || pause > 1.0 || cur.length >= 40) flush();
  });
  flush();
  return out;
}

/** Pad the cut a little without clipping into the neighbouring words. */
function cutBounds(words, start, end) {
  const prev = [...words].reverse().find((w) => w[2] <= start + 0.01);
  const next = words.find((w) => w[1] >= end - 0.01);
  const a = Math.max(0, start - 0.15, prev ? prev[2] : 0);
  const b = Math.min(end + 0.35, next ? next[1] - 0.02 : end + 0.35);
  return [Math.round(a * 1000) / 1000, Math.round(Math.max(b, end) * 1000) / 1000];
}

async function upload(file, objectPath, contentType) {
  const res = await fetch(`${SUPABASE_URL}/storage/v1/object/${BUCKET}/${objectPath}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${SERVICE_KEY}`, apikey: SERVICE_KEY, "Content-Type": contentType, "x-upsert": "true" },
    body: await fs.readFile(file),
  });
  if (!res.ok) throw new Error(`upload ${objectPath} → ${res.status}: ${(await res.text()).slice(0, 300)}`);
  return `${SUPABASE_URL}/storage/v1/object/public/${BUCKET}/${objectPath}`;
}

async function processEpisode(ep, summary) {
  const dir = path.join(WORK, ep.episode_id);
  await fs.mkdir(dir, { recursive: true });
  const src = path.join(dir, "episode");
  const wav = path.join(dir, "episode.wav");

  log(`${ep.show_title} — ${ep.episode_title}: downloading`);
  await download(ep.audio_url, src);
  // The pinned file: everything below — transcript and cuts — comes from this.
  await run("ffmpeg", ["-v", "error", "-y", "-i", src, "-ac", "1", "-ar", "16000", wav]);

  const t = await transcribe(wav, FIND_MODEL, path.join(dir, "episode.json"));
  if (t.words.length < 200) throw new Error(`transcript too short (${t.words.length} words)`);
  const segments = segmentsFor(t.words);
  log(`${t.words.length} words, ${segments.length} segments; asking for moments`);

  const found = await callFunction({
    action: "moments",
    show_title: ep.show_title,
    episode_title: ep.episode_title,
    description: ep.description,
    count: ep.count,
    max_duration_s: ep.max_duration_s,
    skip_terms: ep.skip_terms,
    segments,
  });
  for (const r of found.rejected ?? []) log(`rejected: ${r.title} (${r.reason})`);

  const clips = [];
  for (const m of found.moments ?? []) {
    const [a, b] = cutBounds(t.words, m.start, m.end);
    const id = `nile:${ep.episode_id}:${Math.round(a * 1000)}`;
    const mp3 = path.join(dir, `${Math.round(a * 1000)}.mp3`);
    // Re-encode (not stream-copy) so the cut is sample-accurate, with tiny fades against clicks.
    const fadeOut = Math.max(0, b - a - 0.25).toFixed(3);
    await run("ffmpeg", [
      "-v", "error", "-y", "-ss", String(a), "-to", String(b), "-i", src,
      "-af", `afade=t=in:d=0.04,afade=t=out:st=${fadeOut}:d=0.25`,
      "-ac", "2", "-ar", "44100", "-c:a", "libmp3lame", "-b:a", "160k", mp3,
    ]);

    // Captions: re-transcribe just the cut with the accurate model. Fall back to
    // the episode pass, shifted to the cut, if that fails.
    let words;
    try {
      const ct = await transcribe(mp3, CAPTION_MODEL, mp3.replace(/\.mp3$/, ".json"));
      words = ct.words.map(([text, s, e]) => [text, s, e, ""]);
    } catch (e) {
      log(`caption pass failed, using episode words: ${e.message}`);
    }
    if (!words?.length) {
      words = t.words.filter((w) => w[1] >= a && w[2] <= b + 0.05).map(([text, s, e]) => [text, +(s - a).toFixed(3), +(e - a).toFixed(3), ""]);
    }

    const row = {
      particle_clip_id: id,
      particle_podcast_id: ep.particle_podcast_id,
      episode_id: ep.episode_id,
      show_title: ep.show_title,
      episode_title: ep.episode_title,
      title: m.title,
      quote: m.hook,
      reason: m.reason,
      engagement_score: m.score,
      start_seconds: a,
      end_seconds: b,
      duration_seconds: +(b - a).toFixed(2),
      words,
      status: "found",
      error: null,
    };
    if (!DRY_RUN) {
      row.audio_url = await upload(mp3, `audio/${slug(ep.show_title)}/${ep.episode_id}-${Math.round(a * 1000)}.mp3`, "audio/mpeg");
      await callFunction({ action: "record_clip", clip: row });
    }
    log(`found: ${m.score} ${m.title} (${Math.round(a)}s–${Math.round(b)}s) — ${m.reason}`);
    clips.push(row);
  }

  if (!DRY_RUN) {
    await callFunction({
      action: "record_episode",
      episode: {
        episode_id: ep.episode_id,
        particle_podcast_id: ep.particle_podcast_id,
        status: "done",
        audio_seconds: t.seconds,
        transcribe_seconds: t.transcribe_seconds,
        whisper_model: FIND_MODEL,
        moments_found: clips.length,
        error: null,
      },
    });
  }
  summary.push({ ep, clips, rejected: found.rejected ?? [], seconds: t.seconds, transcribe: t.transcribe_seconds });
  await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
}

async function main() {
  if (!SUPABASE_URL || !SERVICE_KEY) throw new Error("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required");
  const { episodes = [] } = await callFunction({ action: "episodes", max_episodes: MAX_EPISODES, episode_id: process.env.EPISODE_ID || undefined });
  log(`${episodes.length} episode(s) to process`);
  await fs.mkdir(WORK, { recursive: true });

  const summary = [];
  const failures = [];
  for (const ep of episodes) {
    try {
      await processEpisode(ep, summary);
    } catch (e) {
      log(`failed: ${ep.show_title} — ${ep.episode_title}:`, e.message);
      failures.push({ ep, error: e.message });
      if (!DRY_RUN) {
        await callFunction({
          action: "record_episode",
          episode: { episode_id: ep.episode_id, particle_podcast_id: ep.particle_podcast_id, status: "failed", error: e.message.slice(0, 500) },
        }).catch(() => {});
      }
    }
  }

  if (process.env.GITHUB_STEP_SUMMARY) {
    const lines = ["## Clip finder", ""];
    for (const s of summary) {
      lines.push(`### ${s.ep.show_title} — ${s.ep.episode_title}`, "", `${Math.round(s.seconds / 60)} min transcribed in ${Math.round(s.transcribe / 60)} min (${FIND_MODEL}).`, "");
      for (const c of s.clips) lines.push(`- **${c.engagement_score}** ${c.title} (${Math.round(c.start_seconds / 60)}:${String(Math.round(c.start_seconds % 60)).padStart(2, "0")}, ${Math.round(c.duration_seconds)}s) — ${c.reason}`);
      for (const r of s.rejected) lines.push(`- rejected: ${r.title} (${r.reason})`);
      lines.push("");
    }
    for (const f of failures) lines.push(`- **failed:** ${f.ep.show_title} — ${f.ep.episode_title}: ${f.error}`);
    await fs.appendFile(process.env.GITHUB_STEP_SUMMARY, lines.join("\n") + "\n");
  }
  if (failures.length && !summary.length) process.exit(1);
}

main().catch((e) => {
  console.error("[clip-finder] fatal:", e);
  process.exit(1);
});
