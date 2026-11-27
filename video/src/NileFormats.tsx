import React, { useMemo } from "react";
import { AbsoluteFill, Audio, Easing, Img, Sequence, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { LEAD_SECONDS, asset, type Word } from "./types";
import type { CardData } from "./NileCard";
import { EndCard } from "./EndCard";
import { ArtworkHero } from "./ArtworkHero";
import { EMOJI_FONT, emojiMoments, titleEmoji } from "./emoji";

/**
 * Formats C and D for the A/B(/C/D) test (Oct 30, 2026).
 *
 * C "Script": Particle-style read-along. Most of the transcript is on screen at
 * once in a card; spoken words turn white, the current word is highlighted, and
 * the text scrolls so the current line stays near the top. Keyword emojis pop
 * in after their word.
 *
 * D "Emoji pop": short 1–3 word captions in heavy type, a big emoji popping on
 * keywords, and the show art bouncing to the voice.
 *
 * Both use the clip's illustrated cover art (same generated image as format A),
 * so no extra image generation is needed. No realistic people anywhere.
 */

const FONT = `Inter, ${EMOJI_FONT}`;
const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
const YELLOW = "#FFD43B";
const NILE_ORANGE = "#FE6E1E";

const showAvatar = (data: CardData) => data.avatars?.[data.speaker] ?? Object.values(data.avatars ?? {})[0];

/** Loudness 0–1 at time t (seconds of audio). */
const loud = (env: number[], t: number) => env[Math.max(0, Math.min(env.length - 1, Math.floor(t * 30)))] ?? 0;

const Background: React.FC<{ data: CardData; dim: number; scale?: number; blur?: number }> = ({ data, dim, scale = 1, blur = 0 }) => {
  const g = data.gradient ?? { top: "#1963E2", bottom: "#0B0B10", glow: "#1963E2" };
  const bg = data.coverArt ?? data.art;
  return (
    <>
      <AbsoluteFill style={{ background: data.coverArt ? `linear-gradient(180deg, ${g.top} 0%, ${g.bottom} 100%)` : g.solid ?? g.bottom }} />
      {/* without AI art: one solid colour from the show artwork, no blurred image */}
      {bg && data.coverArt ? (
        <Img
          src={asset(bg)}
          style={{
            position: "absolute",
            inset: 0,
            width: "100%",
            height: "100%",
            objectFit: "cover",
            transform: `scale(${scale})`,
            filter: blur ? `blur(${blur}px)` : undefined,
          }}
        />
      ) : null}
      {data.coverArt ? <AbsoluteFill style={{ backgroundColor: `rgba(0,0,0,${dim})` }} /> : null}
    </>
  );
};

const NileBadge: React.FC<{ top: number }> = ({ top }) => (
  <div style={{ position: "absolute", top, left: 0, right: 0, display: "flex", justifyContent: "center" }}>
    <div style={{ display: "flex", alignItems: "center", gap: 10, height: 50, padding: "0 22px 0 8px", borderRadius: 25, backgroundColor: "rgba(255,255,255,0.95)", color: "#111", fontFamily: FONT, fontWeight: 800, fontSize: 26, boxShadow: "0 4px 18px rgba(0,0,0,0.25)" }}>
      <Img src={staticFile("nile-logo.png")} style={{ width: 36, height: 36 }} />
      The Nile
    </div>
  </div>
);

const ShowLine: React.FC<{ data: CardData; top: number; size?: number }> = ({ data, top, size = 72 }) => {
  const avatar = showAvatar(data);
  return (
    <div style={{ position: "absolute", top, left: 70, right: 130, display: "flex", alignItems: "center", gap: 20 }}>
      {avatar ? (
        <div style={{ width: size, height: size, borderRadius: size / 2, overflow: "hidden", flexShrink: 0, boxShadow: "0 0 0 3px rgba(255,255,255,0.9)" }}>
          <Img src={asset(avatar)} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
        </div>
      ) : null}
      <div style={{ fontFamily: FONT, fontWeight: 800, fontSize: 34, color: "#fff", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", textShadow: "0 2px 10px rgba(0,0,0,0.5)" }}>
        {data.source ?? data.speaker}
      </div>
    </div>
  );
};

const ProgressBar: React.FC<{ progress: number; top: number; color: string; opacity: number }> = ({ progress, top, color, opacity }) => (
  <div style={{ position: "absolute", left: 140, right: 140, top, height: 10, borderRadius: 5, backgroundColor: "rgba(255,255,255,0.25)", opacity }}>
    <div style={{ width: `${progress * 100}%`, height: "100%", borderRadius: 5, backgroundColor: color }} />
  </div>
);

/* ------------------------------------------------------------------ */
/* C: Script                                                           */
/* ------------------------------------------------------------------ */

const SCRIPT = { x: 56, top: 560, w: 968, h: 900, pad: 48, size: 60, lh: 84, chars: 27, anchor: 2 };

type Line = { words: number[]; start: number };

/** Wrap the transcript into lines by an estimated character budget. */
function wrap(words: Word[], emojis: Map<number, string>, budget: number): Line[] {
  const lines: Line[] = [];
  let cur: number[] = [];
  let len = 0;
  words.forEach((w, i) => {
    const add = w.text.length + (emojis.has(i) ? 3 : 0);
    if (cur.length && len + 1 + add > budget) {
      lines.push({ words: cur, start: words[cur[0]].start });
      cur = [];
      len = 0;
    }
    cur.push(i);
    len += (len ? 1 : 0) + add;
  });
  if (cur.length) lines.push({ words: cur, start: words[cur[0]].start });
  return lines;
}

/**
 * Format E cold open: the hook headline, then the clip's strongest sentence
 * played on its own with its words lighting up, then a quick rewind into the
 * full clip from the top.
 */
const HookIntro: React.FC<{ data: CardData; hook: NonNullable<CardData["hook"]>; introEnd: number }> = ({ data, hook, introEnd }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const start = Math.round(LEAD_SECONDS * fps);
  const th = (frame - start) / fps + hook.start;
  const line = data.words.filter((w) => w.start >= hook.start - 0.05 && w.start < hook.end - 0.12);
  let current = -1;
  line.forEach((w, i) => {
    if (th >= w.start - 0.04) current = i;
  });
  const rewindAt = introEnd - Math.round(REWIND * fps);
  const head = spring({ frame, fps, config: { damping: 14, stiffness: 160 } });
  const out = interpolate(frame, [rewindAt, introEnd], [1, 0], clamp);
  const rew = interpolate(frame, [rewindAt, rewindAt + 5, introEnd - 3, introEnd + 4], [0, 1, 1, 0], clamp);
  const words = hook.text.split(/\s+/);
  const k = Math.max(1, Math.round(words.length * 0.4));
  const size = hook.text.length > 46 ? 76 : hook.text.length > 30 ? 88 : 100;
  return (
    <AbsoluteFill>
      <AbsoluteFill style={{ opacity: out, filter: `blur(${(1 - out) * 14}px)` }}>
        <NileBadge top={226} />
        <div style={{ position: "absolute", top: 330, left: 70, right: 90, fontFamily: FONT, fontWeight: 900, fontSize: size, lineHeight: 1.04, letterSpacing: -2, color: "#fff", textShadow: "0 4px 24px rgba(0,0,0,0.6)", opacity: head, transform: `translateY(${(1 - head) * 30}px)` }}>
          {words.slice(0, words.length - k).join(" ")} <span style={{ color: YELLOW }}>{words.slice(words.length - k).join(" ")}</span>
        </div>
        <div style={{ position: "absolute", top: 780, left: 70, right: 90, fontFamily: FONT }}>
          <div style={{ color: "rgba(255,255,255,0.6)", fontWeight: 700, fontSize: 30, letterSpacing: 3, textTransform: "uppercase", marginBottom: 22 }}>{data.source ?? data.speaker}</div>
          <div style={{ fontWeight: 800, fontSize: 70, lineHeight: 1.2, color: "rgba(255,255,255,0.38)" }}>
            <span style={{ color: YELLOW }}>“</span>
            {line.map((w, i) => (
              <span key={i} style={{ color: i <= current ? "#fff" : undefined }}>
                {w.text}{i < line.length - 1 ? " " : ""}
              </span>
            ))}
            <span style={{ color: YELLOW }}>”</span>
          </div>
        </div>
      </AbsoluteFill>
      {/* rewind into the full clip */}
      <div style={{ position: "absolute", top: 820, left: 0, right: 0, display: "flex", justifyContent: "center", opacity: rew }}>
        <div style={{ display: "flex", alignItems: "center", gap: 18, padding: "18px 36px", borderRadius: 999, backgroundColor: "rgba(255,255,255,0.95)", color: "#111", fontFamily: FONT, fontWeight: 900, fontSize: 44 }}>
          <span style={{ fontFamily: EMOJI_FONT }}>⏪</span> From the top
        </div>
      </div>
    </AbsoluteFill>
  );
};

/** Seconds of cold open (the hook sentence) plus the rewind, before the clip proper. */
export const introSeconds = (data: CardData) => (data.hook ? Math.max(0, data.hook.end - data.hook.start) + REWIND : 0);
const REWIND = 0.8;

export const ScriptClip: React.FC<{ data: CardData }> = ({ data }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const intro = introSeconds(data);
  const lead = Math.round((LEAD_SECONDS + intro) * fps);
  const t = (frame - lead) / fps;
  const { words } = data;
  const accent = YELLOW;

  const emojis = useMemo(() => emojiMoments(words, 1.4), [words]);
  const lines = useMemo(() => wrap(words, emojis, SCRIPT.chars), [words, emojis]);

  let current = -1;
  words.forEach((w, i) => {
    if (t >= w.start - 0.04) current = i;
  });
  let line = 0;
  lines.forEach((l, i) => {
    if (t >= l.start - 0.1) line = i;
  });
  const off = (i: number) => Math.max(0, i - SCRIPT.anchor) * SCRIPT.lh;
  const ls = lines[line]?.start ?? 0;
  const scroll = interpolate(t, [ls - 0.1, ls + 0.25], [off(line - 1), off(line)], { ...clamp, easing: Easing.out(Easing.cubic) });

  const outroStart = Math.round((LEAD_SECONDS + intro + data.audioSeconds + 0.3) * fps);
  const introEnd = lead;
  const body = interpolate(frame, [outroStart, outroStart + 8], [1, 0], clamp) * (data.hook ? interpolate(frame, [introEnd - 4, introEnd + 4], [0, 1], clamp) : 1);
  const progress = interpolate(t, [0, data.audioSeconds], [0, 1], clamp);
  const hook = data.hook;

  return (
    <AbsoluteFill style={{ backgroundColor: "#0B0B10" }}>
      {hook ? (
        <Sequence from={Math.round(LEAD_SECONDS * fps)} durationInFrames={Math.max(1, Math.round((hook.end - hook.start) * fps))}>
          <Audio src={asset(data.audioSrc ?? "speech.wav")} trimBefore={Math.round(hook.start * fps)} />
        </Sequence>
      ) : null}
      <Sequence from={lead}>
        <Audio src={asset(data.audioSrc ?? "speech.wav")} />
      </Sequence>
      <Background data={data} dim={0.55} blur={6} scale={1.08} />

      {hook && frame < introEnd + 6 ? <HookIntro data={data} hook={hook} introEnd={introEnd} /> : null}

      <AbsoluteFill style={{ opacity: body }}>
        <NileBadge top={226} />
        <ShowLine data={data} top={300} />
        <div style={{ position: "absolute", top: 392, left: 70, right: 110, fontFamily: FONT, fontWeight: 900, fontSize: 52, lineHeight: 1.1, color: "#fff", textShadow: "0 3px 16px rgba(0,0,0,0.6)", display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}>
          {hook?.text ?? data.title} {titleEmoji(hook?.text ?? data.title ?? "", data.category)}
        </div>

        {/* the script card */}
        <div style={{ position: "absolute", left: SCRIPT.x, top: SCRIPT.top, width: SCRIPT.w, height: SCRIPT.h, borderRadius: 44, backgroundColor: "rgba(10,10,14,0.62)", border: "2px solid rgba(255,255,255,0.12)", overflow: "hidden" }}>
          <div
            style={{
              position: "absolute",
              inset: 0,
              padding: SCRIPT.pad,
              WebkitMaskImage: "linear-gradient(180deg, transparent 0, #000 70px, #000 calc(100% - 120px), transparent 100%)",
              maskImage: "linear-gradient(180deg, transparent 0, #000 70px, #000 calc(100% - 120px), transparent 100%)",
            }}
          >
            <div style={{ transform: `translateY(${-scroll}px)` }}>
              {lines.map((l, li) => (
                <div key={li} style={{ height: SCRIPT.lh, display: "flex", alignItems: "center", whiteSpace: "nowrap", fontFamily: FONT, fontWeight: 800, fontSize: SCRIPT.size }}>
                  {l.words.map((i) => {
                    const w = words[i];
                    const said = i <= current;
                    const on = i === current;
                    const e = emojis.get(i);
                    const popAt = Math.round(w.start * fps) + lead;
                    const pop = spring({ frame: frame - popAt, fps, config: { damping: 9, stiffness: 180 }, durationInFrames: 14 });
                    return (
                      <span key={i} style={{ marginRight: "0.26em", display: "inline-flex", alignItems: "center" }}>
                        <span
                          style={{
                            color: on ? "#111" : said ? "#fff" : "rgba(255,255,255,0.36)",
                            backgroundColor: on ? accent : "transparent",
                            borderRadius: 8,
                            boxShadow: on ? `0 0 0 6px ${accent}` : undefined,
                          }}
                        >
                          {w.text}
                        </span>
                        {e ? (
                          <span style={{ marginLeft: "0.3em", display: "inline-block", transform: `scale(${said ? 0.75 + 0.25 * pop : 0.75})`, opacity: said ? 1 : 0.3, fontFamily: EMOJI_FONT }}>{e}</span>
                        ) : null}
                      </span>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        </div>
        <ProgressBar progress={progress} top={1500} color={accent} opacity={1} />
      </AbsoluteFill>

      <EndCard start={outroStart + 4} accent={NILE_ORANGE} />
    </AbsoluteFill>
  );
};

export const ScriptCover: React.FC<{ data: CardData }> = ({ data }) => {
  const quote = (data.words ?? []).slice(0, 60).map((w) => w.text).join(" ");
  return (
    <AbsoluteFill style={{ backgroundColor: "#0B0B10" }}>
      <Background data={data} dim={0.2} />
      {data.coverArt ? <AbsoluteFill style={{ background: "linear-gradient(180deg, rgba(0,0,0,0.45) 0%, rgba(0,0,0,0) 22%, rgba(0,0,0,0) 40%, rgba(0,0,0,0.75) 62%)" }} /> : null}
      <NileBadge top={250} />
      {!data.coverArt && data.art ? <ArtworkHero src={data.art} top={340} size={520} /> : null}
      <div style={{ position: "absolute", left: 56, right: 56, top: 900, borderRadius: 44, backgroundColor: "rgba(10,10,14,0.78)", border: "2px solid rgba(255,255,255,0.14)", padding: "44px 48px", fontFamily: FONT }}>
        <div style={{ fontWeight: 900, fontSize: 66, lineHeight: 1.06, color: "#fff" }}>
          {data.hook?.text ?? data.title} {titleEmoji(data.hook?.text ?? data.title ?? "", data.category)}
        </div>
        <div style={{ marginTop: 26, fontWeight: 700, fontSize: 40, lineHeight: 1.35, color: "rgba(255,255,255,0.7)", display: "-webkit-box", WebkitLineClamp: 4, WebkitBoxOrient: "vertical", overflow: "hidden" }}>
          <span style={{ backgroundColor: YELLOW, color: "#111", borderRadius: 8, padding: "0 8px" }}>“{quote.split(" ").slice(0, 3).join(" ")}</span> {quote.split(" ").slice(3).join(" ")}
        </div>
        <div style={{ marginTop: 30, display: "flex", alignItems: "center", gap: 16 }}>
          {showAvatar(data) ? (
            <div style={{ width: 60, height: 60, borderRadius: 30, overflow: "hidden" }}>
              <Img src={asset(showAvatar(data)!)} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
            </div>
          ) : null}
          <div style={{ fontWeight: 800, fontSize: 32, color: "#fff", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{data.source ?? data.speaker}</div>
        </div>
      </div>
    </AbsoluteFill>
  );
};

/* ------------------------------------------------------------------ */
/* D: Emoji pop                                                        */
/* ------------------------------------------------------------------ */

/** Short caption chunks: up to 3 words, breaking at punctuation or pauses. */
function chunks(words: Word[]): number[][] {
  const out: number[][] = [];
  let cur: number[] = [];
  words.forEach((w, i) => {
    cur.push(i);
    const next = words[i + 1];
    const pause = next ? next.start - w.end > 0.3 : true;
    if (cur.length >= 3 || /[.,!?;:]$/.test(w.text) || pause) {
      out.push(cur);
      cur = [];
    }
  });
  if (cur.length) out.push(cur);
  return out;
}

const HOOK_SECONDS = 2.6;

export const EmojiClip: React.FC<{ data: CardData }> = ({ data }) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const lead = Math.round(LEAD_SECONDS * fps);
  const t = (frame - lead) / fps;
  const { words } = data;

  const emojis = useMemo(() => emojiMoments(words, 1.8), [words]);
  const groups = useMemo(() => chunks(words), [words]);

  const hook = interpolate(frame, [0, Math.round(HOOK_SECONDS * fps), Math.round((HOOK_SECONDS + 0.3) * fps)], [1, 1, 0], clamp);
  const outroStart = Math.round((LEAD_SECONDS + data.audioSeconds + 0.3) * fps);
  const body = interpolate(frame, [outroStart, outroStart + 8], [1, 0], clamp);
  const outro = interpolate(frame, [outroStart + 4, outroStart + 16], [0, 1], clamp);
  const progress = interpolate(t, [0, data.audioSeconds], [0, 1], clamp);
  const level = loud(data.env, t);

  // current caption chunk and word
  let gi = 0;
  groups.forEach((g, i) => {
    if (t >= words[g[0]].start - 0.08) gi = i;
  });
  const group = groups[gi] ?? [];
  let current = -1;
  for (const i of group) if (t >= words[i].start - 0.04) current = i;
  const enterAt = Math.round(((words[group[0]]?.start ?? 0) - 0.08 + LEAD_SECONDS) * fps);
  const enter = spring({ frame: frame - enterAt, fps, config: { damping: 12, stiffness: 260 }, durationInFrames: 8 });
  const chars = group.reduce((n, i) => n + words[i].text.length + 1, 0);
  const capSize = chars > 20 ? 104 : chars > 13 ? 124 : 146;

  // latest emoji moment, shown for 1.4 s
  let pop: { e: string; at: number } | null = null;
  emojis.forEach((e, i) => {
    if (t >= words[i].start && t - words[i].start < 1.4) pop = { e, at: words[i].start };
  });
  const popFrames = pop ? frame - Math.round(((pop as { at: number }).at + LEAD_SECONDS) * fps) : 0;
  const popScale = pop ? spring({ frame: popFrames, fps, config: { damping: 7, stiffness: 200 }, durationInFrames: 16 }) : 0;
  const popFade = pop ? interpolate(popFrames, [Math.round(1.1 * fps), Math.round(1.4 * fps)], [1, 0], clamp) : 0;

  const art = data.art ?? showAvatar(data);
  const tEmoji = titleEmoji(data.title ?? "", data.category);

  return (
    <AbsoluteFill style={{ backgroundColor: "#0B0B10" }}>
      <Sequence from={lead}>
        <Audio src={asset(data.audioSrc ?? "speech.wav")} />
      </Sequence>
      <Background data={data} dim={0.42} scale={interpolate(frame, [0, durationInFrames], [1.05, 1.18], clamp)} />

      <AbsoluteFill style={{ opacity: body }}>
        <NileBadge top={226} />
        <ShowLine data={data} top={300} size={64} />

        {/* show art, bouncing to the voice */}
        {art ? (
          <div style={{ position: "absolute", left: 540 - 190, top: 470, width: 380, height: 380, borderRadius: 40, overflow: "hidden", boxShadow: `0 0 ${40 + level * 80}px rgba(255,212,59,${0.25 + level * 0.5})`, transform: `scale(${1 + level * 0.07}) rotate(${Math.sin(frame / 18) * 1.5}deg)`, opacity: 1 - hook * 0.0 }}>
            <Img src={asset(art)} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
          </div>
        ) : null}

        {/* emoji pop */}
        {pop ? (
          <div style={{ position: "absolute", left: 0, right: 0, top: 760, display: "flex", justifyContent: "center", opacity: popFade * (1 - hook) }}>
            <div style={{ fontFamily: EMOJI_FONT, fontSize: 190, transform: `scale(${popScale}) rotate(${(1 - popScale) * -25}deg)`, filter: "drop-shadow(0 10px 24px rgba(0,0,0,0.45))" }}>{(pop as { e: string }).e}</div>
          </div>
        ) : null}

        {/* hook: the title with an emoji */}
        <div style={{ position: "absolute", left: 60, right: 60, top: 940, display: "flex", flexDirection: "column", alignItems: "center", opacity: hook }}>
          <div style={{ fontFamily: FONT, fontWeight: 900, fontSize: 96, lineHeight: 1.02, textAlign: "center", color: "#fff", textTransform: "uppercase", textShadow: "0 6px 0 rgba(0,0,0,0.55), 0 8px 30px rgba(0,0,0,0.6)" }}>
            {data.title} <span style={{ fontFamily: EMOJI_FONT }}>{tEmoji}</span>
          </div>
        </div>

        {/* captions */}
        <div style={{ position: "absolute", left: 50, right: 50, top: 1000, height: 380, display: "flex", alignItems: "center", justifyContent: "center", opacity: 1 - hook, transform: `scale(${0.85 + enter * 0.15})` }}>
          <div style={{ textAlign: "center", fontFamily: FONT, fontWeight: 900, fontSize: capSize, lineHeight: 1.02, textTransform: "uppercase", WebkitTextStroke: "3px rgba(0,0,0,0.85)", paintOrder: "stroke fill", textShadow: "0 8px 0 rgba(0,0,0,0.55)" }}>
            {group.map((i) => {
              const on = i === current;
              const key = emojis.has(i);
              return (
                <span key={i} style={{ color: on ? YELLOW : key ? "#7CFF6B" : "#fff", margin: "0 0.16em", display: "inline-block", transform: on ? "scale(1.06) translateY(-4px)" : undefined }}>
                  {words[i].text}
                </span>
              );
            })}
          </div>
        </div>

        <ProgressBar progress={progress} top={1500} color={YELLOW} opacity={1} />
      </AbsoluteFill>

      <EndCard start={outroStart + 4} accent={NILE_ORANGE} />
    </AbsoluteFill>
  );
};

export const EmojiCover: React.FC<{ data: CardData }> = ({ data }) => {
  const words = (data.title ?? "").toUpperCase().split(/\s+/).filter(Boolean);
  const k = Math.max(1, Math.round(words.length * 0.35));
  const len = (data.title ?? "").length;
  const size = len > 48 ? 104 : len > 32 ? 122 : 140;
  return (
    <AbsoluteFill style={{ backgroundColor: "#0B0B10" }}>
      <Background data={data} dim={0.35} scale={1.05} />
      <NileBadge top={250} />
      <div style={{ position: "absolute", left: 0, right: 0, top: 420, display: "flex", justifyContent: "center" }}>
        <div style={{ fontFamily: EMOJI_FONT, fontSize: 250, filter: "drop-shadow(0 12px 30px rgba(0,0,0,0.5))" }}>{titleEmoji(data.title ?? "", data.category)}</div>
      </div>
      <div style={{ position: "absolute", left: 60, right: 60, top: 780, height: 640, display: "flex", alignItems: "center", justifyContent: "center", textAlign: "center", fontFamily: FONT, fontWeight: 900, fontSize: size, lineHeight: 1.0, WebkitTextStroke: "4px rgba(0,0,0,0.85)", paintOrder: "stroke fill", textShadow: "0 10px 0 rgba(0,0,0,0.55)" }}>
        <div>
          <span style={{ color: "#fff" }}>{words.slice(0, words.length - k).join(" ")} </span>
          <span style={{ color: YELLOW }}>{words.slice(words.length - k).join(" ")}</span>
        </div>
      </div>
      <ShowLine data={data} top={1450} size={64} />
    </AbsoluteFill>
  );
};

export { NILE_ORANGE };
