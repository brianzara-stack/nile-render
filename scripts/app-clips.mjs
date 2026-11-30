#!/usr/bin/env node
/**
 * app-clips.mjs — Clips-tab-only clips from the top-ranked podcasts.
 *
 * The social pipeline (clip-robot.mjs) renders 3 videos a day for TikTok /
 * Instagram, so only 3 new clips a day reached the app. Shows marked
 * social_watchlist.app_only get their clips straight into the Clips tab
 * instead: no video, no social_clips row, so they are never rendered or posted.
 *
 * Each run:
 *   1. Syncs the app-only shows with the top 100 of platform_chart_ranks:
 *      top-100 shows not on the watchlist are added (clip-robot add_shows,
 *      app_only), app-only shows that fell out of the top 100 are paused, and
 *      ones that came back are resumed. Social shows are never touched.
 *   2. Asks clip-robot for app-only jobs (best clips of each show's newest
 *      episode that the app does not have yet).
 *   3. For each: downloads Particle's clip audio, re-encodes it to 128 kbps mp3,
 *      uploads it to clip-audio and inserts a published excerpt clip
 *      (guid 'social:<particle_clip_id>', the same key the social import uses,
 *      so nothing is ever imported twice).
 *
 * Env: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY
 * Args: --limit N (max clips this run, default 150) --top N (default 100)
 *       --dry-run
 */
import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);
const URL_BASE = (process.env.SUPABASE_URL ?? "").replace(/\/$/, "");
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
const BUCKET = "clip-audio";

const args = process.argv.slice(2);
const flag = (n, d) => {
  const i = args.indexOf(`--${n}`);
  return i === -1 ? d : args[i + 1];
};
const LIMIT = Math.min(Math.max(Number(flag("limit", 150)), 1), 500);
const TOP = Math.min(Math.max(Number(flag("top", 100)), 1), 250);
const DRY = args.includes("--dry-run");

if (!URL_BASE || !KEY) {
  console.error("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set");
  process.exit(1);
}

const headers = { apikey: KEY, Authorization: `Bearer ${KEY}`, "Content-Type": "application/json" };

const rest = async (path, init = {}) => {
  const res = await fetch(`${URL_BASE}/rest/v1/${path}`, { ...init, headers: { ...headers, ...(init.headers ?? {}) } });
  const text = await res.text();
  if (!res.ok) throw new Error(`${path} ${res.status}: ${text.slice(0, 300)}`);
  return text ? JSON.parse(text) : null;
};

const robot = async (body) => {
  const res = await fetch(`${URL_BASE}/functions/v1/clip-robot`, { method: "POST", headers, body: JSON.stringify(body) });
  const text = await res.text();
  if (!res.ok) throw new Error(`clip-robot ${body.action} ${res.status}: ${text.slice(0, 300)}`);
  return JSON.parse(text);
};

const slug = (s) =>
  (s ?? "")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60) || "show";

async function syncShows() {
  // platform_chart_ranks is a view (no foreign key to embed through), so the
  // profiles come in a second query. Over-fetch to cover excluded shows.
  const ranks = await rest(`platform_chart_ranks?select=user_id,platform_chart_rank&order=platform_chart_rank.asc&limit=${TOP + 50}`);
  const profiles = await rest(
    `profiles?select=id,username&excluded_from_feeds=eq.false&id=in.(${ranks.map((r) => r.user_id).join(",")})`,
  );
  const username = new Map(profiles.map((p) => [p.id, p.username]));
  const top = new Map(
    ranks.filter((r) => username.has(r.user_id)).slice(0, TOP).map((r) => [r.user_id, username.get(r.user_id)]),
  );
  const watch = await rest("social_watchlist?select=particle_podcast_id,profile_id,app_only,active");
  const onWatch = new Set(watch.map((w) => w.profile_id).filter(Boolean));

  const missing = [...top].filter(([id]) => !onWatch.has(id)).map(([, u]) => u).filter(Boolean);
  const pause = watch.filter((w) => w.app_only && w.active && !top.has(w.profile_id));
  const resume = watch.filter((w) => w.app_only && !w.active && top.has(w.profile_id));
  console.log(`top ${TOP}: ${missing.length} to add · ${pause.length} to pause · ${resume.length} to resume`);
  if (DRY) return;

  for (let i = 0; i < missing.length; i += 50) {
    const out = await robot({ action: "add_shows", usernames: missing.slice(i, i + 50), app_only: true });
    console.log(`  added ${out.added.length}${out.failed.length ? ` · not added: ${out.failed.map((f) => `${f.username} (${f.reason})`).join(", ")}` : ""}`);
  }
  for (const [list, active] of [[pause, false], [resume, true]]) {
    if (!list.length) continue;
    const ids = list.map((w) => `"${w.particle_podcast_id}"`).join(",");
    await rest(`social_watchlist?app_only=eq.true&particle_podcast_id=in.(${ids})`, {
      method: "PATCH",
      headers: { Prefer: "return=minimal" },
      body: JSON.stringify({ active }),
    });
  }
}

async function main() {
  await syncShows();

  const { jobs, skipped, checked, unchecked } = await robot({ action: "jobs", app_only: true });
  console.log(`${checked} shows checked (${unchecked} left for next run) · ${jobs.length} new clips · ${skipped.length} skipped`);
  const todo = jobs.slice(0, LIMIT);
  if (DRY) {
    for (const j of todo.slice(0, 20)) console.log(`  would add [${j.show_title}] ${j.title} — ${j.episode_title}`);
    return;
  }
  if (!todo.length) return;

  const watch = await rest("social_watchlist?select=particle_podcast_id,profile_id&app_only=eq.true");
  const profileFor = new Map(watch.map((w) => [w.particle_podcast_id, w.profile_id]));

  const dir = await mkdtemp(join(tmpdir(), "app-clips-"));
  let ok = 0;
  let failed = 0;
  for (const j of todo) {
    const pid = profileFor.get(j.particle_podcast_id);
    const src = join(dir, "in.audio");
    const mp3 = join(dir, "out.mp3");
    try {
      if (!pid) throw new Error("show has no catalogue profile");
      if (!j.title) throw new Error("no title");
      const res = await fetch(j.audio_url);
      if (!res.ok) throw new Error(`download ${res.status}`);
      await writeFile(src, Buffer.from(await res.arrayBuffer()));
      await run("ffmpeg", ["-v", "error", "-y", "-i", src, "-vn", "-ac", "2", "-c:a", "libmp3lame", "-b:a", "128k", mp3]);
      const { stdout } = await run("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", mp3]);
      const seconds = Math.round(Number(stdout.trim()) || Number(j.duration_seconds) || 0);
      if (seconds < 5) throw new Error(`audio too short (${seconds}s)`);
      const audio = await readFile(mp3);

      const path = `podcast-clips/${slug(j.show_title)}/${j.particle_clip_id}.mp3`;
      const up = await fetch(`${URL_BASE}/storage/v1/object/${BUCKET}/${path}`, {
        method: "POST",
        headers: { ...headers, "Content-Type": "audio/mpeg", "x-upsert": "true" },
        body: audio,
      });
      if (!up.ok) throw new Error(`upload ${up.status}: ${(await up.text()).slice(0, 160)}`);

      await rest("clips", {
        method: "POST",
        headers: { Prefer: "return=minimal" },
        body: JSON.stringify({
          user_id: pid,
          title: j.title,
          description: j.quote ?? null,
          audio_url: `${URL_BASE}/storage/v1/object/public/${BUCKET}/${path}`,
          duration_seconds: seconds,
          clip_kind: "excerpt",
          media_type: "podcast",
          status: "published",
          category: j.category ?? null,
          subcategory: j.subcategory ?? null,
          cover_url: j.show_avatar_url ?? j.artwork_url ?? null,
          source_title: j.show_title ?? null,
          source_detail: j.episode_title ?? null,
          guid: `social:${j.particle_clip_id}`,
          published_at: new Date().toISOString(),
        }),
      });
      ok++;
      console.log(`  ok   [${j.show_title}] ${j.title} (${seconds}s)`);
    } catch (e) {
      failed++;
      console.log(`  FAIL [${j.show_title}] ${j.title}: ${e.message ?? e}`);
    } finally {
      await rm(src, { force: true });
      await rm(mp3, { force: true });
    }
  }
  await rm(dir, { recursive: true, force: true });
  console.log(`\n${ok}/${todo.length} clips added to the Clips tab${failed ? ` · ${failed} failed` : ""}.`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
