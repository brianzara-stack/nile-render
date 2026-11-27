import React from "react";
import { AbsoluteFill, Audio, Img, Sequence, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { LEAD_SECONDS, asset } from "./types";
import type { CardData } from "./NileCard";
import { EndCard } from "./EndCard";
import { ArtworkHero } from "./ArtworkHero";

/**
 * Format B for A/B testing (Oct 2026): the "movie poster" look that faceless
 * podcast-clip pages use. A cinematic AI background (data.coverArt, generated
 * per clip) fills the frame with a slow push-in; the clip title is set in huge
 * condensed type, white over gold. The poster is the first 3 seconds of the
 * video and the cover still, so the grid and the first frame match. After the
 * hook, word-synced captions run over the art with the show at the top.
 *
 * No real person is ever generated: the show's own avatar is the only face.
 */

const GOLD = "linear-gradient(180deg, #FFE7A3 0%, #F2C04E 45%, #C8892A 100%)";
const GOLD_SOLID = "#F2C04E";
const INK = "#050505";
const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

/** Split a title into a white lead-in and a gold punchline (the last third, at least one word). */
export function splitTitle(title: string): [string, string] {
  const w = title.toUpperCase().split(/\s+/).filter(Boolean);
  if (w.length <= 2) return ["", w.join(" ")];
  const k = Math.max(1, Math.round(w.length * 0.4));
  return [w.slice(0, w.length - k).join(" "), w.slice(w.length - k).join(" ")];
}

/** Bebas Neue is ~0.4em per character; fit a line of `chars` into `width`. */
const fit = (chars: number, width: number, max: number) => Math.min(max, Math.floor(width / (Math.max(chars, 4) * 0.41)));

/** Longest line if the text is wrapped at roughly `perLine` characters. */
function longestLine(text: string, perLine: number) {
  let line = 0;
  let best = 0;
  for (const word of text.split(" ")) {
    const next = line ? line + 1 + word.length : word.length;
    if (next > perLine && line) {
      best = Math.max(best, line);
      line = word.length;
    } else line = next;
  }
  return Math.max(best, line);
}

const PosterTitle: React.FC<{ title: string; bottom: number }> = ({ title, bottom }) => {
  const [lead, punch] = splitTitle(title);
  const leadSize = fit(longestLine(lead, 16), 940, 150);
  const punchSize = fit(longestLine(punch, 11), 960, 250);
  const shadow = "0 6px 30px rgba(0,0,0,0.7)";
  return (
    <div style={{ position: "absolute", left: 50, right: 50, bottom, display: "flex", flexDirection: "column", alignItems: "center", textAlign: "center" }}>
      {lead ? (
        <div style={{ fontFamily: "Bebas Neue", color: "#fff", fontSize: leadSize, lineHeight: 0.92, letterSpacing: 1, textShadow: shadow }}>{lead}</div>
      ) : null}
      <div
        style={{
          fontFamily: "Bebas Neue",
          fontSize: punchSize,
          lineHeight: 0.9,
          letterSpacing: 1,
          marginTop: lead ? 6 : 0,
          backgroundImage: GOLD,
          WebkitBackgroundClip: "text",
          backgroundClip: "text",
          color: "transparent",
          filter: "drop-shadow(0 6px 22px rgba(0,0,0,0.75))",
        }}
      >
        {punch}
      </div>
    </div>
  );
};

/** "FROM  [avatar]  SHOW NAME" with gold rules either side. */
const Byline: React.FC<{ avatar?: string; name: string; top: number }> = ({ avatar, name, top }) => (
  <div style={{ position: "absolute", top, left: 0, right: 0, display: "flex", alignItems: "center", justifyContent: "center", gap: 18 }}>
    <div style={{ width: 90, height: 3, background: `linear-gradient(90deg, transparent, ${GOLD_SOLID})` }} />
    {avatar ? (
      <div style={{ width: 64, height: 64, borderRadius: 32, overflow: "hidden", boxShadow: `0 0 0 3px ${GOLD_SOLID}` }}>
        <Img src={asset(avatar)} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
      </div>
    ) : null}
    <div style={{ fontFamily: "Oswald", fontWeight: 600, fontSize: 34, letterSpacing: 4, color: "#fff", textTransform: "uppercase", maxWidth: 640, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", textShadow: "0 3px 14px rgba(0,0,0,0.7)" }}>
      {name}
    </div>
    <div style={{ width: 90, height: 3, background: `linear-gradient(270deg, transparent, ${GOLD_SOLID})` }} />
  </div>
);

const NilePill: React.FC<{ top: number; category?: string; subcategory?: string }> = ({ top, category, subcategory }) => (
  <div style={{ position: "absolute", top, left: 0, right: 0, display: "flex", justifyContent: "center", gap: 14 }}>
    <div style={{ display: "flex", alignItems: "center", gap: 10, height: 50, padding: "0 22px 0 10px", borderRadius: 25, backgroundColor: "rgba(0,0,0,0.55)", border: `2px solid ${GOLD_SOLID}`, color: "#fff", fontFamily: "Inter", fontWeight: 800, fontSize: 26 }}>
      <div style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: "#fff", display: "flex", alignItems: "center", justifyContent: "center" }}>
        <Img src={staticFile("nile-logo.png")} style={{ width: 28, height: 28 }} />
      </div>
      The Nile
    </div>
    {category ? (
      <div style={{ display: "flex", alignItems: "center", height: 50, padding: "0 22px", borderRadius: 25, backgroundColor: "rgba(0,0,0,0.55)", color: GOLD_SOLID, fontFamily: "Oswald", fontWeight: 600, fontSize: 26, letterSpacing: 2, textTransform: "uppercase" }}>
        {category}
        {subcategory ? <span style={{ color: "rgba(255,255,255,0.8)", marginLeft: 12 }}>· {subcategory}</span> : null}
      </div>
    ) : null}
  </div>
);

const Backdrop: React.FC<{ data: CardData; scale?: number; dim?: number }> = ({ data, scale = 1, dim = 0 }) => {
  const g = data.gradient ?? { top: "#3a2a12", bottom: INK, glow: "#F2C04E" };
  const bg = data.coverArt ?? data.art;
  return (
    <>
      <AbsoluteFill style={{ background: data.coverArt ? `linear-gradient(180deg, ${g.top} 0%, ${INK} 85%)` : g.solid ?? g.bottom }} />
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
            filter: undefined,
          }}
        />
      ) : null}
      {data.coverArt ? (
        <>
          <AbsoluteFill style={{ backgroundColor: `rgba(0,0,0,${dim})` }} />
          <AbsoluteFill style={{ background: "linear-gradient(180deg, rgba(0,0,0,0.55) 0%, rgba(0,0,0,0) 20%)" }} />
          <AbsoluteFill style={{ background: `linear-gradient(180deg, rgba(5,5,5,0) 42%, rgba(5,5,5,0.85) 62%, ${INK} 82%)` }} />
        </>
      ) : dim ? (
        <AbsoluteFill style={{ backgroundColor: `rgba(0,0,0,${dim})` }} />
      ) : null}
    </>
  );
};

const showAvatar = (data: CardData) => data.avatars?.[data.speaker] ?? Object.values(data.avatars ?? {})[0];

/** Cover still for format B. */
export const PosterCover: React.FC<{ data: CardData }> = ({ data }) => (
  <AbsoluteFill style={{ backgroundColor: INK }}>
    <Backdrop data={data} scale={1.04} />
    {!data.coverArt && data.art ? <ArtworkHero src={data.art} top={330} size={440} /> : null}
    <NilePill top={250} category={data.category} subcategory={data.subcategory} />
    <Byline avatar={showAvatar(data)} name={data.source ?? data.speaker} top={1560} />
    <PosterTitle title={data.title ?? ""} bottom={400} />
  </AbsoluteFill>
);

/** Video for format B. */
export const PosterClip: React.FC<{ data: CardData }> = ({ data }) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const lead = Math.round(LEAD_SECONDS * fps);
  const t = (frame - lead) / fps;
  const scale = interpolate(frame, [0, durationInFrames], [1.04, 1.16], clamp);

  const hook = interpolate(frame, [0, Math.round(3 * fps), Math.round(3.4 * fps)], [1, 1, 0], clamp);
  const after = 1 - hook;
  const outroStart = Math.round((LEAD_SECONDS + data.audioSeconds + 0.3) * fps);
  const subs = interpolate(frame, [outroStart, outroStart + 8], [1, 0], clamp) * after;
  const outro = interpolate(frame, [outroStart + 4, outroStart + 16], [0, 1], clamp);
  const progress = interpolate(t, [0, data.audioSeconds], [0, 1], clamp);

  const { words, phrases } = data;
  let pi = 0;
  phrases.forEach((p, i) => {
    if (t >= words[p[0]].start - 0.15) pi = i;
  });
  const phrase = phrases[pi] ?? [];
  const enterAt = Math.round(((words[phrase[0]]?.start ?? 0) - 0.15 + LEAD_SECONDS) * fps);
  const enter = spring({ frame: frame - enterAt, fps, config: { damping: 18, stiffness: 220 }, durationInFrames: 8 });
  let current = -1;
  for (const i of phrase) if (t >= words[i].start - 0.04) current = i;
  const chars = phrase.reduce((n, i) => n + words[i].text.length + 1, 0);
  const subSize = chars > 40 ? 76 : chars > 28 ? 86 : 98;

  return (
    <AbsoluteFill style={{ backgroundColor: INK }}>
      <Sequence from={lead}>
        <Audio src={asset(data.audioSrc ?? "speech.wav")} />
      </Sequence>
      <Backdrop data={data} scale={scale} dim={0.15 * after} />
      {/* no AI art: the show artwork sits in the open space above the captions */}
      {!data.coverArt && data.art ? <div style={{ opacity: subs }}><ArtworkHero src={data.art} top={470} size={460} /></div> : null}

      {/* hook = the cover poster */}
      <AbsoluteFill style={{ opacity: hook }}>
        <NilePill top={250} category={data.category} subcategory={data.subcategory} />
        <Byline avatar={showAvatar(data)} name={data.source ?? data.speaker} top={1560} />
        <PosterTitle title={data.title ?? ""} bottom={400} />
      </AbsoluteFill>

      {/* playing: show at the top, big captions, gold progress */}
      <AbsoluteFill style={{ opacity: after }}>
        <NilePill top={230} />
        <Byline avatar={showAvatar(data)} name={data.source ?? data.speaker} top={310} />
        <div style={{ position: "absolute", left: 90, right: 90, top: 1300, height: 160, display: "flex", alignItems: "center", justifyContent: "center", gap: 4 }}>
          <div style={{ fontFamily: "Oswald", fontWeight: 600, fontSize: 30, letterSpacing: 5, color: GOLD_SOLID, textTransform: "uppercase", textAlign: "center", opacity: 0.95, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
            {data.title}
          </div>
        </div>
      </AbsoluteFill>

      <div style={{ position: "absolute", left: 70, right: 70, top: 1000, height: 300, display: "flex", alignItems: "center", justifyContent: "center", opacity: subs, transform: `translateY(${(1 - enter) * 24}px)` }}>
        <div style={{ textAlign: "center", fontFamily: "Bebas Neue", fontSize: subSize, lineHeight: 1.0, letterSpacing: 1.5, textShadow: "0 5px 24px rgba(0,0,0,0.85)" }}>
          {phrase.map((i) => {
            const w = words[i];
            // Exactly one lit word: the latest one that has started.
            const on = i === current;
            const done = i < current;
            return (
              <span key={i} style={{ color: on ? GOLD_SOLID : done ? "#fff" : "rgba(255,255,255,0.72)", marginRight: "0.22em", display: "inline-block", transform: on ? "scale(1.08)" : undefined }}>
                {w.text.toUpperCase()}
              </span>
            );
          })}
        </div>
      </div>

      {/* end card: get the app / visit the website */}
      <EndCard start={outroStart + 4} accent={GOLD_SOLID} titleFont="Bebas Neue" />

      {/* progress */}
      <div style={{ position: "absolute", left: 160, right: 160, top: 1500, height: 8, borderRadius: 4, backgroundColor: "rgba(255,255,255,0.25)", opacity: after * (1 - outro) }}>
        <div style={{ width: `${progress * 100}%`, height: "100%", borderRadius: 4, background: GOLD }} />
      </div>
    </AbsoluteFill>
  );
};
