import React from "react";
import {
  AbsoluteFill,
  Audio,
  Img,
  Sequence,
  interpolate,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { staticFile } from "remotion";
import { EndCard } from "./EndCard";
import { LEAD_SECONDS, asset, type SpeechData } from "./types";

/**
 * The card template (Oct 2026), v2. Layout follows Brian's safe-zone sketch on
 * a 1080×1920 frame, with no card: everything sits directly on a gradient taken
 * from the episode artwork's own colours (computed by scripts/clip-robot.mjs).
 * Top: speaker avatar, name, clip title, then a "Podcast · #146" pill and the
 * show's category. Middle: the cover art. Below: word-synced subtitles and a
 * live waveform. No generated imagery.
 */

const NILE = { blue: "#1963E2", orange: "#FE6E1E", green: "#43AC4F", purple: "#854DBC", ink: "#111111" };
const ACCENT: Record<string, string> = { reel: NILE.green, mic: NILE.blue, turntable: NILE.orange, car: NILE.purple };

// Positions from the template, in frame pixels.
const AVATAR = { cx: 102, cy: 291, r: 50 };
const TEXT_X = 178;
const RIGHT = 964; // right edge of the template's content column
const CHIPS_Y = 364;
const ART = { x: 233, y: 446, size: 614 };
const SUBS = { x: 117, y: 1091, w: 846, h: 226 };
const WAVE = { x: 240, y: 1330, w: 600, h: 112 };
// Clip progress: a smaller, narrower waveform of the whole clip under the live one.
const PROG = { x: 192, y: 1458, w: 696, h: 38 };

// The app's own category colours (src/lib/sections.ts).
const CATEGORY_COLOR: Record<string, string> = {
  news: "rgb(30,90,220)",
  issues: "rgb(20,140,60)",
  lifestyle: "rgb(110,50,180)",
  entertainment: "rgb(200,70,30)",
  philosophy: "rgb(80,40,200)",
  history: "rgb(100,60,10)",
};
const pill: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: 10,
  height: 44,
  padding: "0 18px",
  borderRadius: 22,
  backgroundColor: "rgba(255,255,255,0.95)",
  boxShadow: "0 4px 14px rgba(0,0,0,0.18)",
  fontSize: 22,
};

const fmt = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, "0")}`;

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

export type CardData = SpeechData & {
  art?: string;
  /** Format E: an AI-written hook line and the clip's strongest sentence, played first as a cold open. */
  hook?: { text: string; start: number; end: number };
  /** Format V: the show's real footage for this clip, muted (path under public/). */
  videoSrc?: string;
  /** Format V layout: "full" = 9:16 footage filling the frame; default = centred square. */
  videoLayout?: "full";
  /** A/B styles for full-layout clips (Brian, Dec 7, 2026): headline box, split screen, cinematic serif. */
  style?: "headline" | "split" | "cinema" | "wide" | "lower";
  question?: string;
  hideCaps?: boolean;
  /** Header with the avatar and show name on one row (job.header_row). */
  headerRow?: boolean;
  /** Attribution for openly licensed footage, shown small under the video. */
  credit?: string;
  /** Illustrated cover background (Gemini), used only by NileCover. */
  coverArt?: string;
  /** Dark tone sampled from the cover art, for the fade behind the title. */
  coverFade?: string;
  gradient?: { top: string; bottom: string; glow: string; solid?: string };
  episodeNumber?: string;
  category?: string;
  subcategory?: string;
};

export const NileCard: React.FC<{ data: CardData; scene?: string }> = ({ data, scene }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const accent = data.accent ?? ACCENT[scene ?? ""] ?? NILE.blue;
  const g = data.gradient ?? { top: accent, bottom: "#0B0B10", glow: accent };
  const lead = Math.round(LEAD_SECONDS * fps);
  const t = (frame - lead) / fps;
  const live = t >= 0 && t <= data.audioSeconds;
  const idx = Math.round(t * 30);
  const lv = (i: number) => (live && i >= 0 && i < data.env.length ? data.env[i] : 0);
  const smooth = [0, 1, 2, 3].reduce((s, k) => s + lv(idx - k), 0) / 4;

  const outroStart = Math.round((LEAD_SECONDS + data.audioSeconds + 0.3) * fps);
  // Hook: the clip title in big type over the art for the first ~3 seconds, so
  // the very first frame (also TikTok's default cover) says why to keep watching.
  const hookOpacity = interpolate(frame, [0, Math.round(3 * fps), Math.round(3.4 * fps)], [1, 1, 0], clamp);
  const hookTitle = data.title ?? "";
  const hookSize = hookTitle.length <= 22 ? 92 : hookTitle.length <= 40 ? 78 : 64;
  const subsOpacity = interpolate(frame, [outroStart, outroStart + 8], [1, 0], clamp);
  const outro = interpolate(frame, [outroStart + 4, outroStart + 16], [0, 1], clamp);
  const progress = interpolate(t, [0, data.audioSeconds], [0, 1], clamp);

  // Current caption line and its speaker.
  const { words, phrases } = data;
  let pi = 0;
  phrases.forEach((p, i) => {
    if (t >= words[p[0]].start - 0.15) pi = i;
  });
  const phrase = phrases[pi];
  const speaker = words[phrase[0]].speaker ?? data.speaker;
  const avatar = data.avatars?.[speaker];
  const art = data.art ?? avatar;
  const enterAt = Math.round((words[phrase[0]].start - 0.15 + LEAD_SECONDS) * fps);
  const enter =
    pi === 0 && t < words[phrase[0]].start - 0.15
      ? 1
      : spring({ frame: frame - enterAt, fps, config: { damping: 20, stiffness: 240 }, durationInFrames: 8 });
  const chars = phrase.reduce((n, i) => n + words[i].text.length + 1, 0);
  const subSize = chars > 44 ? 52 : chars > 30 ? 58 : 64;

  const catColor = CATEGORY_COLOR[(data.category ?? "").toLowerCase()] ?? "rgb(82,82,82)";
  const BARS = 40;
  // Whole-clip overview: average loudness in 90 equal slices, scaled to the loudest.
  const overview = React.useMemo(() => {
    const n = 90;
    const out: number[] = [];
    for (let i = 0; i < n; i++) {
      const a = Math.floor((i / n) * data.env.length);
      const b = Math.max(a + 1, Math.floor(((i + 1) / n) * data.env.length));
      const slice = data.env.slice(a, b);
      out.push(slice.reduce((x, y) => x + y, 0) / Math.max(1, slice.length));
    }
    const top = Math.max(...out, 0.01);
    return out.map((v) => Math.max(0.22, Math.sqrt(v / top)));
  }, [data.env]);
  const step = WAVE.w / BARS;
  const shadow = "0 2px 12px rgba(0,0,0,0.35)";

  return (
    <AbsoluteFill style={{ backgroundColor: g.bottom, fontFamily: "Inter", }}>
      <Sequence from={lead}>
        <Audio src={asset(data.audioSrc ?? "speech.wav")} />
      </Sequence>

      {/* gradient from the artwork's colours, with a soft glow behind the art */}
      <AbsoluteFill style={{ background: `linear-gradient(180deg, ${g.top} 0%, ${g.top} 12%, ${g.bottom} 92%)` }} />
      <AbsoluteFill
        style={{
          background: `radial-gradient(ellipse 70% 38% at 50% 39%, ${g.glow}${Math.round(40 + smooth * 50).toString(16).padStart(2, "0")} 0%, transparent 70%)`,
        }}
      />

      {/* header: avatar, name, clip title, wordmark */}
      <div
        style={{
          position: "absolute",
          left: AVATAR.cx - AVATAR.r,
          top: AVATAR.cy - AVATAR.r,
          width: AVATAR.r * 2,
          height: AVATAR.r * 2,
          borderRadius: AVATAR.r,
          overflow: "hidden",
          boxShadow: "0 0 0 4px rgba(255,255,255,0.95), 0 8px 24px rgba(0,0,0,0.3)",
          backgroundColor: g.top,
        }}
      >
        {avatar ? (
          <Img src={asset(avatar)} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
        ) : (
          <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", color: "#fff", fontWeight: 900, fontSize: 38 }}>
            {speaker.split(" ").map((s) => s[0]).join("").slice(0, 2)}
          </div>
        )}
      </div>
      <div style={{ position: "absolute", left: TEXT_X, top: 234, width: RIGHT - TEXT_X - 200, color: "#fff", fontWeight: 800, fontSize: 40, letterSpacing: -0.5, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", textShadow: shadow }}>
        {speaker}
      </div>
      <div style={{ position: "absolute", left: TEXT_X, top: 296, width: RIGHT - TEXT_X - 20, color: "rgba(255,255,255,0.88)", fontWeight: 600, fontSize: 32, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", textShadow: shadow }}>
        {data.title}
      </div>

      <div style={{ ...pill, position: "absolute", top: 236, right: 1080 - RIGHT + 4, height: 48, padding: "0 18px 0 10px", gap: 8, color: NILE.ink, fontWeight: 800, fontSize: 26, letterSpacing: -0.5 }}>
        <Img src={staticFile("nile-logo.png")} style={{ width: 36, height: 36 }} />
        The Nile
      </div>

      {/* chips: Podcast · #146   Category · Subcategory */}
      <div style={{ position: "absolute", left: 64, top: CHIPS_Y, height: 44, display: "flex", alignItems: "center", gap: 22 }}>
        <div style={{ ...pill, color: "#333", fontWeight: 600 }}>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#555" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M3 18v-6a9 9 0 0 1 18 0v6" />
            <path d="M21 19a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3zM3 19a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2H3z" />
          </svg>
          <span>Podcast</span>
          {data.episodeNumber ? (
            <>
              <span style={{ opacity: 0.6 }}>·</span>
              <span style={{ fontWeight: 800 }}>#{data.episodeNumber}</span>
            </>
          ) : null}
        </div>
        {data.category ? (
          <div style={{ ...pill, color: catColor }}>
            <span style={{ fontWeight: 800 }}>{data.category}</span>
            {data.subcategory ? (
              <>
                <span style={{ opacity: 0.6 }}>·</span>
                <span style={{ fontWeight: 500 }}>{data.subcategory}</span>
              </>
            ) : null}
          </div>
        ) : null}
      </div>

      {/* podcast cover art, breathing slightly with the voice */}
      <div
        style={{
          position: "absolute",
          left: ART.x,
          top: ART.y,
          width: ART.size,
          height: ART.size,
          borderRadius: 22,
          overflow: "hidden",
          boxShadow: "0 30px 70px rgba(0,0,0,0.45)",
          transform: `scale(${1 + smooth * 0.012})`,
          backgroundColor: g.bottom,
        }}
      >
        {art ? <Img src={asset(art)} style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : null}
      </div>

      {/* subtitles */}
      <div style={{ position: "absolute", left: SUBS.x, top: SUBS.y, width: SUBS.w, height: SUBS.h, display: "flex", alignItems: "center", justifyContent: "center", opacity: subsOpacity }}>
        <div style={{ textAlign: "center", fontWeight: 800, fontSize: subSize, lineHeight: 1.2, letterSpacing: -1, color: "#fff", transform: `translateY(${(1 - enter) * 18}px)`, opacity: enter }}>
          {phrase.map((wi) => {
            const w = words[wi];
            const active = t >= w.start && t < w.end + 0.08;
            const spoken = t >= w.start;
            return (
              <React.Fragment key={wi}>
                <span
                  style={{
                    whiteSpace: "nowrap",
                    color: active ? g.bottom : spoken ? "#FFFFFF" : "rgba(255,255,255,0.42)",
                    backgroundColor: active ? "#FFFFFF" : "transparent",
                    borderRadius: 12,
                    padding: "0 7px",
                    margin: "0 -5px",
                    textShadow: active ? "none" : shadow,
                  }}
                >
                  {w.text}
                </span>{" "}
              </React.Fragment>
            );
          })}
        </div>
      </div>

      {/* waveform */}
      <svg width={WAVE.w} height={WAVE.h} style={{ position: "absolute", left: WAVE.x, top: WAVE.y }}>
        {Array.from({ length: BARS }, (_, i) => {
          const d = Math.abs(i - (BARS - 1) / 2);
          const v = lv(idx - Math.round(d * 0.5)) * (1 - (d / ((BARS - 1) / 2)) * 0.3);
          const h = Math.max(8, v * (WAVE.h - 12));
          const bw = step * 0.55;
          return <rect key={i} x={i * step + (step - bw) / 2} y={(WAVE.h - h) / 2} width={bw} height={h} rx={bw / 2} fill="#FFFFFF" />;
        })}
      </svg>

      {/* clip progress: the whole clip's waveform, filling as it plays */}
      <div style={{ position: "absolute", left: PROG.x - 86, top: PROG.y, width: 74, height: PROG.h, display: "flex", alignItems: "center", justifyContent: "flex-end", color: "rgba(255,255,255,0.85)", fontSize: 22, fontWeight: 700, fontVariantNumeric: "tabular-nums" }}>
        {fmt(Math.min(Math.max(t, 0), data.audioSeconds))}
      </div>
      <svg width={PROG.w} height={PROG.h} style={{ position: "absolute", left: PROG.x, top: PROG.y }}>
        {overview.map((v, i) => {
          const pstep = PROG.w / overview.length;
          const bw = pstep * 0.5;
          const h = Math.max(4, v * PROG.h);
          const played = (i + 0.5) / overview.length <= progress;
          return <rect key={i} x={i * pstep + (pstep - bw) / 2} y={(PROG.h - h) / 2} width={bw} height={h} rx={bw / 2} fill={played ? "#FFFFFF" : "rgba(255,255,255,0.3)"} />;
        })}
      </svg>
      <div style={{ position: "absolute", left: PROG.x + PROG.w + 12, top: PROG.y, width: 74, height: PROG.h, display: "flex", alignItems: "center", color: "rgba(255,255,255,0.6)", fontSize: 22, fontWeight: 700, fontVariantNumeric: "tabular-nums" }}>
        {fmt(data.audioSeconds)}
      </div>
    {hookOpacity > 0 ? (
        <div style={{ position: "absolute", left: ART.x - 70, width: ART.size + 140, top: ART.y + 40, height: ART.size - 80, display: "flex", alignItems: "center", justifyContent: "center", opacity: hookOpacity }}>
          <div style={{ backgroundColor: "rgba(0,0,0,0.62)", borderRadius: 28, padding: "34px 40px", textAlign: "center", color: "#fff", fontWeight: 900, fontSize: hookSize, lineHeight: 1.05, letterSpacing: -2, boxShadow: "0 20px 60px rgba(0,0,0,0.35)" }}>
            {hookTitle}
          </div>
        </div>
      ) : null}
      {/* end card: get the app / visit the website */}
      <EndCard start={outroStart + 4} accent="#FE6E1E" />
    </AbsoluteFill>
  );
};
