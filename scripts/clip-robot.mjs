#!/usr/bin/env node
/**
 * clip-robot — render Particle clips as branded 9:16 videos for social.
 *
 *   1. Ask the clip-robot edge function for today's jobs (the Particle key
 *      stays in Supabase; this script never sees it).
 *   2. For each job: download the clip audio and speaker image, measure the
 *      loudness envelope, break the transcript into caption lines.
 *   3. Bundle the Remotion project in video/ once, render every job.
 *   4. Upload each MP4 to the public `social-clips` bucket and report back.
 *
 * Nothing here posts anywhere. A separate scheduled task schedules `rendered`
 * clips into Metricool automatically (no approval step). See
 * docs/clip-pipeline.md.
 *
 * Env:
 *   SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY   required unless JOBS_FILE + DRY_RUN
 *   JOBS_FILE        read jobs from a local JSON file instead of the function
 *   CLIP_IDS         comma-separated Particle clip ids to re-render (e.g. after a
 *                    template change); their status is left as it is
 *   DRY_RUN=1        render only: no upload, no record
 *   MAX_JOBS         cap jobs per run (default 3, matching the 3 TikTok posts a day)
 *   SOURCE=nile      render our own clips (scripts/clip-finder.mjs) instead of
 *                    Particle's; recorded as 'rendered' (RECORD_STATUS overrides)
 *   OUT_DIR          where MP4s are written (default video/out)
 *   REMOTION_BROWSER path to a Chromium/headless_shell (optional)
 *
 * Run from the repo root:  node scripts/clip-robot.mjs
 */
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const run = promisify(execFile);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const VIDEO = path.join(ROOT, "video");
const JOBS_DIR = path.join(VIDEO, "public", "jobs");
const OUT_DIR = path.resolve(process.env.OUT_DIR ?? path.join(VIDEO, "out"));
const require = createRequire(path.join(VIDEO, "package.json"));
const { bundle } = require("@remotion/bundler");
const { renderMedia, renderStill, selectComposition } = require("@remotion/renderer");

const SUPABASE_URL = process.env.SUPABASE_URL?.replace(/\/$/, "");
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const DRY_RUN = process.env.DRY_RUN === "1";
// Preview mode: render only the cover stills into video/out, upload and record nothing.
const COVERS_ONLY = process.env.COVERS_ONLY === "1";
// Preview mode: render videos and covers into video/out, upload and record nothing.
const PREVIEW = process.env.PREVIEW === "1";
const MAX_JOBS = Number(process.env.MAX_JOBS ?? 3);
const BUCKET = "social-clips";

const log = (...a) => console.log("[clip-robot]", ...a);

async function callFunction(body) {
  const res = await fetch(`${SUPABASE_URL}/functions/v1/clip-robot`, {
    method: "POST",
    headers: { Authorization: `Bearer ${SERVICE_KEY}`, apikey: SERVICE_KEY, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`clip-robot ${body.action} → ${res.status}: ${text.slice(0, 400)}`);
  return JSON.parse(text);
}

async function download(url, file) {
  // Wikimedia (and some feeds) refuse requests without a descriptive User-Agent.
  const res = await fetch(url, { headers: { "User-Agent": "TheNileClipRobot/1.0 (https://thenileapp.com)" } });
  if (!res.ok) throw new Error(`download ${url} → ${res.status}`);
  await fs.writeFile(file, Buffer.from(await res.arrayBuffer()));
}

/** RMS loudness per 1/30 s, normalised to the 97th percentile, gently compressed. */
async function envelope(audioFile) {
  const { stdout } = await run("ffmpeg", ["-v", "error", "-i", audioFile, "-ac", "1", "-ar", "16000", "-f", "s16le", "-"], {
    encoding: "buffer",
    maxBuffer: 1 << 28,
  });
  const samples = new Int16Array(stdout.buffer, stdout.byteOffset, Math.floor(stdout.length / 2));
  const hop = Math.floor(16000 / 30);
  const env = [];
  for (let i = 0; i < samples.length; i += hop) {
    let s = 0;
    const end = Math.min(i + hop, samples.length);
    for (let j = i; j < end; j++) s += samples[j] * samples[j];
    env.push(Math.sqrt(s / Math.max(1, end - i)));
  }
  const peak = [...env].sort((a, b) => a - b)[Math.floor(env.length * 0.97)] || 1;
  return { env: env.map((e) => Math.round(Math.min(1, e / peak) ** 0.7 * 1000) / 1000), seconds: samples.length / 16000 };
}

/**
 * Caption lines: break after a sentence end (2+ words), after a comma (4+),
 * at a pause (3+), or at 8 words; never leave a one-word line.
 */
function phrasesFor(words) {
  const out = [];
  let cur = [];
  words.forEach((w, i) => {
    cur.push(i);
    const last = w.text.at(-1);
    const gap = i + 1 < words.length && words[i + 1].start - w.end > 0.55;
    if ((".?!".includes(last) && cur.length >= 2) || (last === "," && cur.length >= 4) || cur.length >= 8 || (gap && cur.length >= 3)) {
      out.push(cur);
      cur = [];
    }
  });
  if (cur.length) out.push(cur);
  for (let i = 1; i < out.length; i++) {
    if (out[i].length === 1) {
      out[i - 1].push(...out[i]);
      out.splice(i--, 1);
    }
  }
  return out;
}

const SCENE_TAGS = {
  reel: "#mindset #selfgrowth",
  mic: "#news #currentevents",
  turntable: "#lifestyle #inspiration",
  car: "#comedy #entertainment",
};

/**
 * Lead with the clip title: Particle's quotes often start mid-sentence, which
 * reads badly as a hook. Add the quote only when it is short and complete.
 */
function captionFor(job) {
  const lines = [job.title ?? job.episode_title ?? ""];
  const q = (job.quote ?? "").trim();
  if (q && q.length <= 120 && /^[A-Z“"]/.test(q) && /[.!?]["”]?$/.test(q)) lines.push("", `“${q}”`);
  const showTag = "#" + String(job.show_title ?? "").toLowerCase().replace(/^the /, "").replace(/[^a-z0-9]/g, "").slice(0, 30);
  return [
    ...lines,
    "",
    `🎙️ ${job.show_title}`,
    "🎧 Full episode on The Nile — link in bio",
    "",
    `${showTag} #podcastclips #thenile ${SCENE_TAGS[job.scene] ?? ""}`.trim(),
  ].join("\n");
}

/**
 * Background gradient from the artwork's own colours: the most vivid colour on
 * top, a contrasting colour (darkened) at the bottom. Both are pulled into a
 * lightness range where white text stays readable.
 */
/** Deep tone of the bottom of an image, for fading cover art into the title area. */
async function fadeFor(imageFile) {
  const { stdout } = await run("ffmpeg", ["-v", "error", "-i", imageFile, "-vf", "crop=iw:ih*0.3:0:ih*0.55,scale=1:1:flags=area", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], { encoding: "buffer" });
  const p = rgbToHsl(stdout[0], stdout[1], stdout[2]);
  return hslToHex(p.h, Math.min(p.s, 0.55), 0.11);
}

async function paletteFor(imageFile) {
  const { stdout } = await run("ffmpeg", ["-v", "error", "-i", imageFile, "-vf", "scale=8:8:flags=area", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], {
    encoding: "buffer",
    maxBuffer: 1 << 20,
  });
  const px = [];
  for (let i = 0; i + 2 < stdout.length; i += 3) px.push(rgbToHsl(stdout[i], stdout[i + 1], stdout[i + 2]));
  if (!px.length) return null;
  const vivid = (p) => p.s * (1 - Math.abs(p.l - 0.5) * 1.6);
  const a = px.reduce((m, p) => (vivid(p) > vivid(m) ? p : m));
  const hueGap = (p) => {
    const d = Math.abs(p.h - a.h);
    return Math.min(d, 1 - d) * 2;
  };
  // Near-black and near-white pixels have unreliable hue, so they never pick the second colour.
  const pool = px.filter((p) => p.l > 0.14 && p.l < 0.86);
  const b = (pool.length ? pool : px).reduce((m, p) => (hueGap(p) * (0.3 + p.s) > hueGap(m) * (0.3 + m.s) ? p : m));
  const fit = (p, lMin, lMax, sMax) => hslToHex(p.h, Math.min(p.s, sMax), Math.min(lMax, Math.max(lMin, p.l)));
  const useB = hueGap(b) > 0.12 && b.s > 0.12;
  // Keep colours bright and saturated so every show gets its own look; a heavy
  // darkening turned every warm cover into the same brown.
  const boost = (p, sMin, sMax) => ({ ...p, s: p.s < 0.1 ? p.s : Math.min(sMax, Math.max(sMin, p.s)) });
  const top = boost(a, 0.55, 0.9);
  const bot = useB ? boost(b, 0.45, 0.85) : { ...boost(a, 0.5, 0.85), h: (a.h + 0.06) % 1 };
  return {
    top: fit(top, 0.44, 0.56, 0.9),
    bottom: fit(bot, 0.2, 0.3, 0.85),
    glow: fit(top, 0.6, 0.68, 0.95),
    // One solid colour from the artwork for backgrounds without AI art (Nov 10):
    // its most vivid colour, a little deeper so white and gold text stay readable.
    solid: fit(top, 0.3, 0.38, 0.85),
  };
}

function rgbToHsl(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l };
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === r ? ((g - b) / d + (g < b ? 6 : 0)) / 6 : max === g ? ((b - r) / d + 2) / 6 : ((r - g) / d + 4) / 6;
  return { h, s, l };
}

function hslToHex(h, s, l) {
  const f = (n) => {
    const k = (n + h * 12) % 12;
    const c = l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(c * 255).toString(16).padStart(2, "0");
  };
  return `#${f(0)}${f(8)}${f(4)}`;
}

/** "#2569 - Bill Thompson", "Ep. 146: ...", "146. ..." → "146". */
function episodeNumber(job) {
  if (job.episode_number) return String(job.episode_number);
  const t = job.episode_title ?? "";
  const m = t.match(/#\s?(\d{1,5})\b/) ?? t.match(/\bEp(?:isode)?\.?\s?(\d{1,5})\b/i) ?? t.match(/^(\d{1,5})[.:\s-]/);
  return m ? m[1] : undefined;
}

async function imageSize(file) {
  const { stdout } = await run("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "csv=p=0", file]);
  const [w, h] = stdout.trim().split(",").map(Number);
  return Math.min(w || 0, h || 0);
}

async function bestArt(urls, dir, clipId) {
  const seen = new Set();
  let best = null;
  for (const [i, url] of urls.entries()) {
    if (!url || seen.has(url)) continue;
    seen.add(url);
    try {
      const raw = path.join(dir, `art-src-${i}`);
      await download(url, raw);
      const size = await imageSize(raw);
      // The first candidate (episode image) wins when it is at least 1000px.
      if (!best || (i === 0 && size >= 1000) || (size > best.size && !(best.i === 0 && best.size >= 1000))) best = { raw, size, i };
    } catch (e) {
      log("art candidate failed", url, e.message);
    }
  }
  if (!best) return null;
  const side = Math.min(1400, Math.max(best.size, 1));
  await run("ffmpeg", ["-v", "error", "-i", best.raw, "-vf", `crop='min(iw,ih)':'min(iw,ih)',scale=${side}:${side}:flags=lanczos`, "-frames:v", "1", path.join(dir, "art.png"), "-y"]);
  log(`art ${clipId}: ${best.size}px from ${best.i === 0 ? "episode/primary" : "show"} image`);
  return `jobs/${fileKey(clipId)}/art.png`;
}
/** File- and URL-safe form of a clip id (our own ids look like nile:<uuid>:<ms>). */
const fileKey = (id) => String(id).replace(/[^A-Za-z0-9_-]/g, "-");

const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);

/**
 * Test format for a clip, stable per clip id, overridable with VARIANT=A|B|C|D|E:
 * A = waveform card, B = cinematic poster, C = read-along script, D = emoji pop,
 * E = script with a hook: the clip's strongest sentence as a cold open under an
 * AI-written headline, then the full clip from the top.
 */
const VARIANTS = ["A", "B", "C", "D", "E", "V"];
// Formats in the live test (Nov 10: A, B and C; E dropped at Brian's request; D and E can still be forced with VARIANT).
const LIVE_VARIANTS = ["A", "B", "C"];
const COMPOSITIONS = {
  A: { clip: "NileClip", cover: "NileCover" },
  B: { clip: "PosterClip", cover: "PosterCover" },
  C: { clip: "ScriptClip", cover: "ScriptCover" },
  D: { clip: "EmojiClip", cover: "EmojiCover" },
  E: { clip: "ScriptClip", cover: "ScriptCover" },
  V: { clip: "RealClip", cover: "RealCover" },
};

/**
 * Format V (Nov 11, 2026): the show's real video. Only for shows listed in
 * scripts/video-feeds.json, whose own podcast feed carries video. The episode is
 * found in the feed by title, the Particle clip is located inside it by matching
 * the sound (scripts/align.py), and that stretch of footage is cut. Any failure
 * returns null and the clip renders in its normal format.
 */
const VIDEO_FEEDS = JSON.parse(await fs.readFile(path.join(ROOT, "scripts", "video-feeds.json"), "utf8"));
const norm = (t) => String(t ?? "").toLowerCase().replace(/&amp;/g, "&").replace(/[^a-z0-9]+/g, " ").trim();
function titleScore(a, b) {
  const A = new Set(norm(a).split(" ").filter(Boolean));
  const B = new Set(norm(b).split(" ").filter(Boolean));
  if (!A.size || !B.size) return 0;
  let hit = 0;
  for (const w of A) if (B.has(w)) hit++;
  return hit / Math.max(A.size, B.size);
}
/**
 * Stock footage (BROLL=1, demo Nov 11, 2026): openly licensed video from Wikimedia
 * Commons that matches the clip's topic, cut into short shots behind the host's
 * voice. Returns { videoSrc, credit } or null. Commons asks for attribution, so the
 * authors and licences go in a credit line on the video.
 */
const STOP = new Set("the a an and or of to in on for with is are was were be why how what who when your you our we they it its this that my his her their about from into not no than then just more most very".split(" "));
async function brollVideo(job, dir, seconds) {
  const ua = { "User-Agent": "TheNileClipRobot/1.0 (https://thenileapp.com)" };
  const words = norm(job.title).split(" ").filter((w) => w.length > 2 && !STOP.has(w));
  // BROLL_QUERY: comma-separated search words (demo); otherwise words from the title.
  const queries = process.env.BROLL_QUERY
    ? process.env.BROLL_QUERY.split(",").map((q) => q.trim()).filter(Boolean)
    : [words.slice(0, 3).join(" "), words.slice(0, 2).join(" "), words[0], (job.category ?? "").toLowerCase()].filter(Boolean);
  const picked = [];
  for (const q of queries) {
    if (picked.length >= 4) break;
    const u = `https://commons.wikimedia.org/w/api.php?action=query&format=json&generator=search&gsrnamespace=6&gsrlimit=15&gsrsearch=${encodeURIComponent(q + " filetype:video")}&prop=imageinfo&iiprop=url|size|mime|extmetadata`;
    try {
      const pages = Object.values((await (await fetch(u, { headers: ua })).json()).query?.pages ?? {});
      for (const pg of pages) {
        const ii = pg.imageinfo?.[0];
        const lic = ii?.extmetadata?.LicenseShortName?.value ?? "";
        if (!ii || !/^video\//.test(ii.mime) || ii.size > 150e6 || /NC|ND/.test(lic) || picked.some((x) => x.url === ii.url)) continue;
        // Keep it calm: nothing violent, military or disaster-like behind a podcast clip.
        if (/explo|war\b|military|weapon|gun|bomb|crash|fire|riot|protest|attack|blood|dead|death|funeral|nazi|police|army|missile|tank/i.test(pg.title)) continue;
        const artist = String(ii.extmetadata?.Artist?.value ?? "").replace(/<[^>]+>/g, "").trim().slice(0, 40);
        picked.push({ url: ii.url, lic, artist, title: pg.title, q });
        if (picked.length >= 4 || (process.env.BROLL_QUERY && picked.filter((x) => x.q === q).length >= 2)) break;
      }
    } catch (e) {
      log("commons search failed", q, e.message);
    }
  }
  if (!picked.length) return null;
  const shots = [];
  for (const [i, v] of picked.entries()) {
    try {
      const src = path.join(dir, `broll${i}.src`);
      await download(v.url, src);
      const { stdout } = await run("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", src]);
      const dur = Number(stdout) || 0;
      if (dur < 3) continue;
      const len = Math.min(6, dur);
      const out = path.join(dir, `shot${i}.mp4`);
      await run("ffmpeg", ["-v", "error", "-ss", String(Math.max(0, dur / 2 - len / 2)), "-i", src, "-t", String(len), "-an", "-vf", "scale=1080:1080:force_original_aspect_ratio=increase,crop=1080:1080,fps=30,setsar=1", "-c:v", "libx264", "-preset", "veryfast", "-crf", "21", "-pix_fmt", "yuv420p", out, "-y"]);
      shots.push({ file: out, len, ...v });
    } catch (e) {
      log("broll clip failed", v.title, e.message);
    }
  }
  if (!shots.length) return null;
  // Loop the shots until the clip is covered.
  const list = [];
  let total = 0;
  while (total < seconds + 1) for (const sh of shots) {
    list.push(`file '${sh.file}'`);
    total += sh.len;
    if (total >= seconds + 1) break;
  }
  await fs.writeFile(path.join(dir, "shots.txt"), list.join("\n"));
  await run("ffmpeg", ["-v", "error", "-f", "concat", "-safe", "0", "-i", path.join(dir, "shots.txt"), "-c", "copy", path.join(dir, "source.mp4"), "-y"]);
  const credit = `Footage: Wikimedia Commons — ${[...new Set(shots.map((s) => `${s.artist || "unknown"} (${s.lic})`))].join(", ")}`;
  log(`broll: ${shots.map((s) => s.title).join(" | ")}`);
  return { videoSrc: `jobs/${fileKey(job.particle_clip_id)}/source.mp4`, credit };
}

async function realVideo(job, dir, clipAudio, seconds) {
  const cfg = VIDEO_FEEDS[job.particle_podcast_id];
  if (!cfg || process.env.REAL_VIDEO === "0") return null;
  try {
    const xml = await (await fetch(cfg.feed, { headers: { "User-Agent": "TheNile-ClipRobot/1.0" } })).text();
    const items = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].map((m) => {
      const t = m[1].match(/<title>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/title>/);
      const e = m[1].match(/<enclosure[^>]*type="video\/[^"]*"[^>]*>/) ?? null;
      const u = e && e[0].match(/url="([^"]+)"/);
      return { title: t ? t[1].trim() : "", url: u ? u[1].replace(/&amp;/g, "&") : null };
    }).filter((x) => x.url);
    const best = items.map((x) => ({ ...x, score: titleScore(x.title, job.episode_title) })).sort((a, b) => b.score - a.score)[0];
    if (!best || best.score < 0.6) throw new Error(`no video episode matches "${job.episode_title}"`);
    const episode = path.join(dir, "episode.mp4");
    await download(best.url, episode);
    const pcm = async (src, out) => run("ffmpeg", ["-v", "error", "-i", src, "-vn", "-ac", "1", "-ar", "8000", "-f", "s16le", out, "-y"], { maxBuffer: 1 << 26 });
    await pcm(episode, path.join(dir, "episode.raw"));
    await pcm(clipAudio, path.join(dir, "clip.raw"));
    const { stdout } = await run("python3", ["-I", path.join(ROOT, "scripts", "align.py"), path.join(dir, "episode.raw"), path.join(dir, "clip.raw")]);
    const { offset, score } = JSON.parse(stdout);
    if (offset == null || score < 0.35) throw new Error(`sound match too weak (score ${score})`);
    // Muted footage only: the sound stays the Particle clip, so captions keep their timing.
    await run("ffmpeg", ["-v", "error", "-ss", String(offset), "-i", episode, "-t", String(seconds + 0.5), "-an", "-vf", "scale=-2:1080:flags=lanczos,fps=30", "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-pix_fmt", "yuv420p", path.join(dir, "source.mp4"), "-y"]);
    log(`real video: "${best.title}" at ${offset.toFixed(2)} s (match ${score})`);
    return `jobs/${fileKey(job.particle_clip_id)}/source.mp4`;
  } catch (e) {
    log(`real video failed, normal format instead: ${job.title}`, e.message);
    return null;
  }
}

/** Sentences of 2.5–9 s that start after the first 3 s: cold-open candidates for format E. */
function hookCandidates(words) {
  const out = [];
  let cur = [];
  for (const w of words) {
    cur.push(w);
    if (/[.?!]["”']?$/.test(w.text)) {
      out.push(cur);
      cur = [];
    }
  }
  if (cur.length) out.push(cur);
  return out
    .map((ws) => ({ text: ws.map((w) => w.text).join(" "), start: ws[0].start, end: ws[ws.length - 1].end }))
    .filter((x) => x.start >= 3 && x.end - x.start >= 2.5 && x.end - x.start <= 9)
    .map((x, i) => ({ ...x, i: i + 1, seconds: x.end - x.start }));
}

/** No-AI fallback for format E: the most striking candidate by simple rules. */
const STRONG = /\b(never|always|every|everyone|nobody|nothing|most|biggest|worst|best|secret|truth|lie|lied|million|billion|changed|wrong|mistake|crazy|insane|love|hate|afraid|scared|shocked|impossible|only|first|last|real|actually|literally)\b/gi;
function pickHook(cands) {
  let best = null;
  for (const c of cands) {
    let score = (c.text.match(STRONG) ?? []).length;
    if (/[0-9$%]/.test(c.text)) score += 2;
    if (c.seconds >= 3.5 && c.seconds <= 7) score += 1;
    if (/^(and|but|so|um|uh|yeah|like|you know|i mean)\b/i.test(c.text)) score -= 1.5;
    if (/\?\s*$/.test(c.text)) score -= 3; // a question to the host makes a weak cold open
    if (!best || score > best.score) best = { ...c, score };
  }
  return best;
}
function variantFor(job) {
  if (VARIANTS.includes(process.env.VARIANT)) return process.env.VARIANT;
  if (VARIANTS.includes(job.variant)) return job.variant;
  let h = 0;
  for (const c of String(job.particle_clip_id)) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return LIVE_VARIANTS[h % LIVE_VARIANTS.length];
}

async function prepare(job) {
  const dir = path.join(JOBS_DIR, fileKey(job.particle_clip_id));
  await fs.mkdir(dir, { recursive: true });
  const audio = path.join(dir, "clip.mp3");
  // job.audio_file: a local file prepared by another script (e.g. the speech demo).
  if (job.audio_file) await run("ffmpeg", ["-v", "error", "-i", job.audio_file, "-c:a", "libmp3lame", "-b:a", "160k", audio, "-y"]);
  else await download(job.audio_url, audio);
  // Real-video clips (Nov 24, 2026): reach was weak and most viewers left within
  // seconds. job.trim = [start, end] (seconds into the clip, picked by hand) cuts
  // audio, footage and words; without it, long clips end at the last sentence
  // break before V_MAX_SECONDS.
  let trimStart = 0;
  if (job.video_file && Array.isArray(job.words) && job.words.length) {
    const maxS = Number(process.env.V_MAX_SECONDS || 35);
    const last = job.words[job.words.length - 1][2];
    let range = Array.isArray(job.trim) ? job.trim.map(Number) : null;
    if (!range && last > maxS + 3) {
      const ends = job.words.map((w, i) => ({ i, end: w[2], text: w[0], next: job.words[i + 1]?.[1] ?? Infinity }));
      const pick =
        ends.filter((e) => e.end >= 18 && e.end <= maxS && /[.!?]["”']?$/.test(e.text)).pop() ??
        ends.filter((e) => e.end >= 18 && e.end <= maxS && (/[,;:]$/.test(e.text) || e.next - e.end > 0.35)).pop();
      if (pick) range = [0, Math.min(pick.end + 0.3, Math.max(pick.end + 0.05, pick.next - 0.05))];
    }
    if (range) {
      const [st, en] = range;
      const len = en - st;
      const trimmed = path.join(dir, "clip-trim.mp3");
      await run("ffmpeg", ["-v", "error", "-ss", st.toFixed(2), "-i", audio, "-t", len.toFixed(2), "-af", `afade=t=in:d=0.05,afade=t=out:st=${Math.max(0, len - 0.25).toFixed(2)}:d=0.25`, "-c:a", "libmp3lame", "-b:a", "192k", trimmed, "-y"]);
      await fs.rename(trimmed, audio);
      const words = job.words.filter((w) => w[1] >= st - 0.05 && w[2] <= en + 0.05).map(([t, a0, b0, ...r]) => [t, Math.max(0, a0 - st), Math.min(len, b0 - st), ...r]);
      job = { ...job, words, duration_seconds: len };
      trimStart = st;
      log(`trimmed ${job.title}: ${last.toFixed(1)}s -> ${st.toFixed(1)}–${en.toFixed(1)} (${len.toFixed(1)}s)`);
    }
  }

  // Speaker headshot for the avatar, the show's own cover art for the card.
  const grab = async (url, name, filter) => {
    if (!url) return null;
    try {
      const raw = path.join(dir, `${name}-src`);
      await download(url, raw);
      await run("ffmpeg", ["-v", "error", "-i", raw, "-vf", filter, "-frames:v", "1", path.join(dir, `${name}.png`), "-y"]);
      return `jobs/${fileKey(job.particle_clip_id)}/${name}.png`;
    } catch (e) {
      log(`${name} failed`, url, e.message);
      return null;
    }
  };
  // Avatar: the show's picture as the app shows it; Particle's speaker headshot only for shows not in the app.
  const useShow = Boolean(job.show_avatar_url);
  const avatar = await grab(useShow ? job.show_avatar_url : job.headshot_url, "avatar", "crop='min(iw,ih)':'min(iw,ih)',scale=300:300:flags=lanczos");
  // Big picture: the episode image or the show's art, whichever is sharper
  // (episode images are often small thumbnails that blur when enlarged).
  // job.art_file: a local still (campaign footage) used for the show colour and covers.
  let art;
  if (job.art_file) {
    await fs.copyFile(job.art_file, path.join(dir, "art.png"));
    art = `jobs/${fileKey(job.particle_clip_id)}/art.png`;
  } else art = await bestArt([job.artwork_url, job.show_avatar_url], dir, job.particle_clip_id);
  const artFile = art ?? avatar;
  const gradient = artFile ? await paletteFor(path.join(VIDEO, "public", artFile)).catch(() => null) : null;

  // Cover background: an illustration of the clip's topic, generated by Gemini in the
  // edge function (the key never reaches this job). Optional: covers fall back
  // to the sound-fingerprint design without it.
  let variant = variantFor(job);
  let credit = job.credit ?? null;
  let videoSrc = null;
  if (job.video_file) {
    // Footage already cut to the clip (e.g. a public-domain speech).
    // video_layout "full": footage already cropped to 9:16, kept at 1080x1920 and near-lossless.
    const full = job.video_layout === "full";
    const vf = job.style === "wide" ? "scale=1080:-2:flags=lanczos,fps=30,setsar=1" : full ? "scale=1080:1920:force_original_aspect_ratio=increase:flags=lanczos,crop=1080:1920,fps=30,setsar=1" : "scale=-2:1080:flags=lanczos,fps=30";
    await run("ffmpeg", ["-v", "error", ...(trimStart ? ["-ss", trimStart.toFixed(2)] : []), "-i", job.video_file, "-an", "-vf", vf, "-c:v", "libx264", "-preset", full ? "medium" : "veryfast", "-crf", full ? "11" : "20", "-pix_fmt", "yuv420p", path.join(dir, "source.mp4"), "-y"]);
    videoSrc = `jobs/${fileKey(job.particle_clip_id)}/source.mp4`;
  } else {
    videoSrc = await realVideo(job, dir, audio, Number(job.duration_seconds) || 120);
    if (!videoSrc && process.env.BROLL === "1") {
      const b = await brollVideo(job, dir, Number(job.duration_seconds) || 60);
      if (b) ({ videoSrc, credit } = b);
    }
  }
  if (videoSrc) variant = "V";
  let coverArt = null;
  let coverFade = null;
  if (!DRY_RUN && !videoSrc && job.title && process.env.COVER_ART !== "0") {
    try {
      const r = await callFunction({
        action: "cover_art",
        clip_id: job.particle_clip_id,
        title: job.title,
        quote: job.quote ?? null,
        category: job.category ?? null,
        path: `${slug(job.show_title)}/${job.particle_clip_id}-art${variant === "B" ? "-cinematic" : ""}`,
        style: variant === "B" ? "cinematic" : "illustration",
        force: process.env.COVER_ART === "force",
      });
      coverArt = await grab(`${r.url}?v=${Date.now()}`, "coverart", "scale=1080:1920:force_original_aspect_ratio=increase:flags=lanczos,crop=1080:1920");
      if (coverArt) coverFade = await fadeFor(path.join(VIDEO, "public", coverArt)).catch(() => null);
      log(`cover art (${variant}): ${job.title} → ${r.model ?? "cached"} ${coverArt ? "ok" : "download failed"}`);
    } catch (e) {
      log(`cover art failed: ${job.title}`, e.message);
    }
  }

  const { env, seconds } = await envelope(audio);
  const words = job.words.map(([text, start, end, speaker]) => ({ text, start, end, speaker: useShow ? job.show_title : speaker || job.speaker_name || job.show_title }));
  words.forEach((w, i) => {
    if (i + 1 < words.length) w.end = Math.max(w.end, Math.min(words[i + 1].start, w.start + 0.6));
  });
  // Format E: ask the edge function (Gemini) for the cold-open sentence and a headline.
  // Without them the clip is rendered and recorded as plain format C.
  let hook;
  if (variant === "E") {
    const cands = hookCandidates(words);
    try {
      if (DRY_RUN || !cands.length) throw new Error(cands.length ? "dry run" : "no sentence of 2.5–9 s after the first 3 s");
      let r = null;
      try {
        r = await callFunction({ action: "hook", title: job.title ?? job.episode_title ?? "", quote: job.quote ?? null, sentences: cands.map(({ i, text, seconds }) => ({ i, text, seconds })) });
      } catch (e) {
        log(`AI hook unavailable, using the rule-based pick: ${e.message.slice(0, 160)}`);
      }
      const pick = (r && cands.find((c) => c.i === r.sentence)) || pickHook(cands);
      const text = (r && r.hook) || job.title || job.episode_title;
      if (!pick || !text) throw new Error("no usable hook");
      hook = { text, start: Math.max(0, pick.start - 0.08), end: Math.min(seconds, pick.end + 0.12) };
      log(`hook (${r?.model ?? "rules"}): "${text}" ← "${pick.text}"`);
    } catch (e) {
      log(`hook failed, rendering as C: ${job.title}`, e.message);
      variant = "C";
    }
  }
  const speaker = useShow ? job.show_title : job.speaker_name || words[0]?.speaker || job.show_title;
  const avatars = {};
  if (avatar) for (const s of new Set(words.map((w) => w.speaker))) avatars[s] = avatar;

  return {
    job,
    variant,
    props: {
      scene: job.scene,
      data: {
        speaker,
        source: job.show_title,
        title: job.title ?? job.episode_title ?? "",
        audioSrc: `jobs/${fileKey(job.particle_clip_id)}/clip.mp3`,
        avatars,
        art: art ?? avatar ?? undefined,
        coverArt: coverArt ?? undefined,
        coverFade: coverFade ?? undefined,
        gradient: gradient ?? undefined,
        episodeNumber: episodeNumber(job),
        category: job.category ?? undefined,
        subcategory: job.subcategory ?? undefined,
        words,
        phrases: phrasesFor(words),
        env,
        audioSeconds: seconds,
        hook,
        videoSrc: videoSrc ?? undefined,
        videoLayout: job.video_layout === "full" ? "full" : undefined,
        headerRow: job.header_row ? true : undefined,
        style: ["headline", "split", "cinema", "wide", "lower"].includes(job.style) ? job.style : undefined,
        question: job.question ?? undefined,
        hideCaps: job.hide_captions ? true : undefined,
        // Cover frame: job.cover_at (seconds into the clip) if set, else 40% in, where the guest
        // is usually the one on screen (1.5 s in often showed the host asking the question).
        coverFrame: Math.max(0, Math.round(30 * (Number.isFinite(job.cover_at) ? job.cover_at : (job.trim ? (job.trim[1] - job.trim[0]) * 0.4 : 1.5)))),
        credit: credit ?? undefined,
      },
    },
  };
}

async function upload(file, objectPath, contentType = "video/mp4") {
  const res = await fetch(`${SUPABASE_URL}/storage/v1/object/${BUCKET}/${objectPath}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${SERVICE_KEY}`, apikey: SERVICE_KEY, "Content-Type": contentType, "x-upsert": "true" },
    body: await fs.readFile(file),
  });
  if (!res.ok) throw new Error(`upload ${objectPath} → ${res.status}: ${(await res.text()).slice(0, 300)}`);
  return `${SUPABASE_URL}/storage/v1/object/public/${BUCKET}/${objectPath}`;
}

async function main() {
  if (!DRY_RUN && (!SUPABASE_URL || !SERVICE_KEY)) throw new Error("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required");

  const { jobs = [], skipped = [] } = process.env.JOBS_FILE
    ? JSON.parse(await fs.readFile(process.env.JOBS_FILE, "utf8"))
    : process.env.CLIP_IDS
      ? await callFunction({ action: "rerender", clip_ids: process.env.CLIP_IDS.split(",").map((s) => s.trim()).filter(Boolean) })
      : await callFunction({ action: "jobs", ...(process.env.SOURCE ? { source: process.env.SOURCE } : {}) });
  for (const s of skipped) log(`skipped: ${s.show} — ${s.title} (${s.reason})`);
  // SHOW_ID: only this show's clips (Particle podcast id), e.g. to test one show.
  const pool = process.env.SHOW_ID ? jobs.filter((j) => j.particle_podcast_id === process.env.SHOW_ID) : jobs;
  const todo = pool.slice(0, MAX_JOBS);
  log(`${jobs.length} job(s), rendering ${todo.length}`);
  if (!todo.length) return [];

  await fs.rm(JOBS_DIR, { recursive: true, force: true });
  await fs.mkdir(OUT_DIR, { recursive: true });

  // Assets must exist before bundling: Remotion copies public/ at bundle time.
  const prepared = [];
  for (const job of todo) {
    try {
      prepared.push(await prepare(job));
    } catch (e) {
      log(`prepare failed: ${job.title}`, e.message);
      if (!DRY_RUN) await callFunction({ action: "record", clip: { particle_clip_id: job.particle_clip_id, status: "failed", error: `prepare: ${e.message}`, title: job.title, show_title: job.show_title } });
    }
  }

  const serveUrl = await bundle({ entryPoint: path.join(VIDEO, "src", "index.ts") });
  const browserExecutable = process.env.REMOTION_BROWSER || null;
  const results = [];

  for (const { job, props, variant } of prepared) {
    const ids = COMPOSITIONS[variant] ?? COMPOSITIONS.A;
    const name = `${slug(job.show_title)}--${slug(job.title ?? job.particle_clip_id)}`;
    const outFile = path.join(OUT_DIR, `${name}.mp4`);
    if (process.env.STILLS_AT) {
      // Preview frames of the clip itself (seconds, comma-separated), no video render.
      const composition = await selectComposition({ serveUrl, id: ids.clip, inputProps: props, browserExecutable });
      for (const sec of process.env.STILLS_AT.split(",").map(Number)) {
        await renderStill({ composition, serveUrl, frame: Math.min(composition.durationInFrames - 1, Math.round(sec * 30)), output: path.join(OUT_DIR, `${props.data.style ?? "default"}--${name}-${sec}.jpg`), inputProps: props, imageFormat: "jpeg", jpegQuality: 90, browserExecutable });
      }
      log(`stills: ${job.title}`);
      continue;
    }
    if (COVERS_ONLY) {
      try {
        const coverComp = await selectComposition({ serveUrl, id: ids.cover, inputProps: props, browserExecutable });
        await renderStill({ composition: coverComp, serveUrl, output: path.join(OUT_DIR, `${variant}--${name}-cover.jpg`), inputProps: props, imageFormat: "jpeg", jpegQuality: 92, browserExecutable });
        log(`cover preview (${variant}): ${job.show_title} — ${job.title}`);
      } catch (e) {
        log(`cover failed: ${job.title}`, e.message);
      }
      continue;
    }
    try {
      const composition = await selectComposition({ serveUrl, id: ids.clip, inputProps: props, browserExecutable });
      await renderMedia({ composition, serveUrl, codec: "h264", crf: 14, x264Preset: "slow", encodingMaxRate: "20M", encodingBufferSize: "40M", audioBitrate: "192k", imageFormat: "png", pixelFormat: "yuv420p", colorSpace: "bt709", outputLocation: outFile, inputProps: props, browserExecutable });
      // Custom cover image for this clip (TikTok, Reels, Shorts).
      const coverFile = path.join(OUT_DIR, `${name}-cover.jpg`);
      let coverOk = false;
      try {
        const coverComp = await selectComposition({ serveUrl, id: ids.cover, inputProps: props, browserExecutable });
        await renderStill({ composition: coverComp, serveUrl, output: coverFile, inputProps: props, imageFormat: "jpeg", jpegQuality: 92, browserExecutable });
        coverOk = true;
      } catch (e) {
        log(`cover failed: ${job.title}`, e.message);
      }
      // Brian (2026-12-02): TikTok ignores custom covers on a personal account and uses the
      // first frame, so real-video clips open on the cover image for their first 0.1 s.
      if (coverOk && variant === "V" && process.env.COVER_FIRST_FRAME !== "0") {
        try {
          const withCover = outFile.replace(/\.mp4$/, "-cover0.mp4");
          await run("ffmpeg", ["-v", "error", "-i", outFile, "-loop", "1", "-i", coverFile, "-filter_complex",
            "[1:v]scale=1080:1920,format=yuv420p[c];[0:v][c]overlay=0:0:enable='lt(t,0.1)':shortest=1[v]",
            "-map", "[v]", "-map", "0:a?", "-c:v", "libx264", "-preset", "slow", "-crf", "14", "-maxrate", "20M", "-bufsize", "40M", "-pix_fmt", "yuv420p", "-c:a", "copy", "-movflags", "+faststart", withCover, "-y"]);
          await fs.rename(withCover, outFile);
          log(`cover on first frame: ${job.title}`);
        } catch (e) {
          log(`cover first frame failed: ${job.title}`, e.message);
        }
      }
      // The social-clips bucket rejects objects over 200 MB (413), which full-screen
      // 1080x1920 real-video renders can exceed: re-encode to a bitrate that fits.
      {
        const MAX = 190 * 1024 * 1024; // bucket limit raised to 200 MB (Dec 7, 2026)
        const size = (await fs.stat(outFile)).size;
        if (size > MAX) {
          const secs = Number(props.data.audioSeconds) + 6;
          const kbps = Math.floor((MAX * 8) / 1024 / secs) - 200;
          const fitted = outFile.replace(/\.mp4$/, "-fit.mp4");
          await run("ffmpeg", ["-v", "error", "-i", outFile, "-c:v", "libx264", "-preset", "slow", "-b:v", `${kbps}k`, "-maxrate", `${kbps}k`, "-bufsize", `${kbps * 2}k`, "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart", fitted, "-y"]);
          await fs.rename(fitted, outFile);
          log(`fitted ${job.title}: ${(size / 1048576).toFixed(0)} MB -> ${((await fs.stat(outFile)).size / 1048576).toFixed(0)} MB`);
        }
      }
      // Clipping campaigns dictate the caption word for word.
      const caption = job.caption_override ?? captionFor(job);
      const row = {
        particle_clip_id: job.particle_clip_id,
        particle_podcast_id: job.particle_podcast_id,
        particle_episode_id: job.particle_episode_id,
        show_title: job.show_title,
        episode_title: job.episode_title,
        title: job.title,
        quote: job.quote,
        engagement_score: job.engagement_score,
        scene: job.scene,
        duration_seconds: props.data.audioSeconds,
        caption,
        // Brian (2026-11-23): our own clips post without approval too. RECORD_STATUS overrides (e.g. "drafted").
        status: process.env.RECORD_STATUS || "rendered",
        error: null,
        variant,
      };
      // Re-renders keep their posted/drafted status and existing caption.
      if (job.keep_status) {
        delete row.status;
        delete row.caption;
      }
      if (!DRY_RUN && !PREVIEW) {
        const objectPath = `${slug(job.show_title)}/${fileKey(job.particle_clip_id)}.mp4`;
        row.video_path = objectPath;
        row.video_url = await upload(outFile, objectPath);
        if (coverOk) row.cover_url = await upload(coverFile, objectPath.replace(/\.mp4$/, "-cover.jpg"), "image/jpeg");
        await callFunction({ action: "record", clip: row });
      }
      log(`rendered: ${job.show_title} — ${job.title}`, row.video_url ?? outFile);
      results.push({ ...row, file: outFile });
    } catch (e) {
      log(`render failed: ${job.title}`, e.message);
      if (!DRY_RUN) await callFunction({ action: "record", clip: { particle_clip_id: job.particle_clip_id, status: "failed", error: `render: ${e.message}`, title: job.title, show_title: job.show_title } });
    }
  }

  if (process.env.RESULTS_FILE) await fs.writeFile(process.env.RESULTS_FILE, JSON.stringify(results, null, 1));
  if (process.env.GITHUB_STEP_SUMMARY) {
    const lines = ["## Clip robot", "", `Rendered ${results.length} of ${todo.length}.`, ""];
    for (const r of results) lines.push(`- **${r.show_title}** — ${r.title}${r.video_url ? ` ([video](${r.video_url}))` : ""}`);
    for (const s of skipped) lines.push(`- skipped: ${s.show} — ${s.title} (${s.reason})`);
    await fs.appendFile(process.env.GITHUB_STEP_SUMMARY, lines.join("\n") + "\n");
  }
  return results;
}

main().catch((e) => {
  console.error("[clip-robot] fatal:", e);
  process.exit(1);
});
