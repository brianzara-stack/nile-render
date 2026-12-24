import React, { useMemo } from "react";
import { AbsoluteFill, Audio, Img, OffthreadVideo, Sequence, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { LEAD_SECONDS, asset, type Word } from "./types";
import type { CardData } from "./NileCard";
import { EndCard } from "./EndCard";

/**
 * Format V (Nov 11, 2026): the show's real footage, cut to the clip by the robot
 * (data.videoSrc, muted; the sound is the clip audio so captions stay in time).
 * Solid colour from the show artwork, show name and title on top, the footage in
 * a big square, short captions over its lower part, then the shared end card.
 */
const FONT = 'Inter, "Noto Color Emoji"';
const YELLOW = "#FFD43B";
const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
const VIDEO = { top: 420, size: 1080 }; // centred: (1920 - 1080) / 2

const avatarOf = (d: CardData) => d.avatars?.[d.speaker] ?? Object.values(d.avatars ?? {})[0];

const Header: React.FC<{ data: CardData; titleSize?: number }> = ({ data, titleSize = 46 }) => {
  const avatar = avatarOf(data);
  return (
    <>
      <div style={{ position: "absolute", top: 44, left: 0, right: 0, display: "flex", justifyContent: "center" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, height: 40, padding: "0 18px 0 6px", borderRadius: 20, backgroundColor: "rgba(255,255,255,0.95)", color: "#111", fontFamily: FONT, fontWeight: 800, fontSize: 22 }}>
          <Img src={staticFile("nile-logo.png")} style={{ width: 30, height: 30 }} />
          The Nile
        </div>
      </div>
      <div style={{ position: "absolute", top: 100, left: 60, right: 60, display: "flex", flexDirection: "column", alignItems: "center", textAlign: "center" }}>
        {data.headerRow ? (
          // Brian (Nov 24, 2026): avatar and show name on the same row.
          <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 14, maxWidth: "100%" }}>
            {avatar ? (
              <div style={{ flex: "0 0 auto", width: 64, height: 64, borderRadius: 32, overflow: "hidden", boxShadow: "0 0 0 3px rgba(255,255,255,0.95), 0 6px 18px rgba(0,0,0,0.35)" }}>
                <Img src={asset(avatar)} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
              </div>
            ) : null}
            <div style={{ fontFamily: FONT, fontWeight: 800, fontSize: 32, color: "#fff", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", minWidth: 0, textShadow: "0 2px 8px rgba(0,0,0,0.45)" }}>{data.source ?? data.speaker}</div>
          </div>
        ) : (
          <>
            {avatar ? (
              <div style={{ width: 112, height: 112, borderRadius: 56, overflow: "hidden", boxShadow: "0 0 0 4px rgba(255,255,255,0.95), 0 10px 30px rgba(0,0,0,0.35)" }}>
                <Img src={asset(avatar)} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
              </div>
            ) : null}
            <div style={{ marginTop: avatar ? 12 : 0, fontFamily: FONT, fontWeight: 800, fontSize: 30, color: "#fff", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", maxWidth: "100%", textShadow: "0 2px 8px rgba(0,0,0,0.45)" }}>{data.source ?? data.speaker}</div>
          </>
        )}
        <div style={{ marginTop: 6, fontFamily: FONT, fontWeight: 900, fontSize: titleSize, lineHeight: 1.06, color: "#fff", display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden", textShadow: "0 3px 12px rgba(0,0,0,0.5)" }}>
          {data.title}
        </div>
      </div>
    </>
  );
};

/** Background: the show's avatar, blurred and darkened; solid show colour when there is none. */
const AvatarBackdrop: React.FC<{ data: CardData; fallback: string }> = ({ data, fallback }) => {
  const avatar = avatarOf(data);
  return (
    <AbsoluteFill style={{ backgroundColor: fallback, overflow: "hidden" }}>
      {avatar ? (
        <>
          <Img src={asset(avatar)} style={{ position: "absolute", inset: -120, width: "calc(100% + 240px)", height: "calc(100% + 240px)", objectFit: "cover", filter: "blur(60px) saturate(1.25)" }} />
          <AbsoluteFill style={{ background: "linear-gradient(180deg, rgba(0,0,0,0.82) 0%, rgba(0,0,0,0.45) 22%, rgba(0,0,0,0.05) 50%, rgba(0,0,0,0.45) 78%, rgba(0,0,0,0.82) 100%)" }} />
        </>
      ) : null}
    </AbsoluteFill>
  );
};

/** Caption chunks of up to 3 words, breaking at punctuation or pauses. */
function chunks(words: Word[], max = 3): number[][] {
  const out: number[][] = [];
  let cur: number[] = [];
  words.forEach((w, i) => {
    cur.push(i);
    const next = words[i + 1];
    if (cur.length >= max || /[.,!?;:]$/.test(w.text) || !next || next.start - w.end > 0.3) {
      out.push(cur);
      cur = [];
    }
  });
  if (cur.length) out.push(cur);
  return out;
}

export const RealClip: React.FC<{ data: CardData }> = ({ data }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const lead = Math.round(LEAD_SECONDS * fps);
  const t = (frame - lead) / fps;
  const g = data.gradient ?? { top: "#1963E2", bottom: "#0B0B10", glow: "#1963E2" };
  const groups = useMemo(() => chunks(data.words, data.style === "cinema" ? 5 : data.style ? 4 : 3), [data.words, data.style]);
  const outroStart = Math.round((LEAD_SECONDS + data.audioSeconds + 0.3) * fps);
  const progress = interpolate(t, [0, data.audioSeconds], [0, 1], clamp);

  let gi = 0;
  groups.forEach((gr, i) => {
    if (t >= data.words[gr[0]].start - 0.08) gi = i;
  });
  const group = groups[gi] ?? [];
  let current = -1;
  for (const i of group) if (t >= data.words[i].start - 0.04) current = i;
  const enterAt = Math.round(((data.words[group[0]]?.start ?? 0) - 0.08 + LEAD_SECONDS) * fps);
  const enter = spring({ frame: frame - enterAt, fps, config: { damping: 12, stiffness: 260 }, durationInFrames: 8 });
  const chars = group.reduce((n, i) => n + data.words[i].text.length + 1, 0);
  const capSize = chars > 20 ? 84 : chars > 13 ? 100 : 116;
  const showCaps = t >= (data.words[0]?.start ?? 0) - 0.1 && frame < outroStart;

  const captions = (top: number) =>
    showCaps ? (
      <div style={{ position: "absolute", left: 50, right: 50, top, height: 260, display: "flex", alignItems: "center", justifyContent: "center", transform: `scale(${0.88 + enter * 0.12})` }}>
        <div style={{ textAlign: "center", fontFamily: FONT, fontWeight: 900, fontSize: capSize, lineHeight: 1.02, textTransform: "uppercase", WebkitTextStroke: "3px rgba(0,0,0,0.85)", paintOrder: "stroke fill", textShadow: "0 6px 0 rgba(0,0,0,0.5)" }}>
          {group.map((i) => (
            <span key={i} style={{ color: i === current ? YELLOW : "#fff", margin: "0 0.14em", display: "inline-block" }}>
              {data.words[i].text}
            </span>
          ))}
        </div>
      </div>
    ) : null;

  if (data.videoLayout === "full" && data.style === "wide") {
    // "wide" (Brian, Dec 11, 2026): like Rabbi Manis Friedman's own reels. No zoom/crop: the 16:9
    // footage sits full-width in the middle with rounded corners on black, a question hook in
    // italic on top, show row above it, and sentence-case captions under the video.
    const avatar = avatarOf(data);
    const show = data.source ?? data.speaker;
    const q = data.question ?? data.title ?? "";
    const words = group.map((i) => data.words[i].text).join(" ");
    const VW = 1080, VH = 608, VT = 700;
    return (
      <AbsoluteFill style={{ backgroundColor: "#000" }}>
        <Sequence from={lead}>
          <Audio src={asset(data.audioSrc ?? "speech.wav")} />
        </Sequence>
        <div style={{ position: "absolute", top: 230, left: 60, right: 60, display: "flex", alignItems: "center", justifyContent: "center", gap: 16 }}>
          {avatar ? (
            <div style={{ flex: "0 0 auto", width: 64, height: 64, borderRadius: 32, overflow: "hidden", boxShadow: "0 0 0 2px rgba(255,255,255,0.9)" }}>
              <Img src={asset(avatar)} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
            </div>
          ) : null}
          <div style={{ fontFamily: FONT, fontWeight: 700, fontSize: 34, color: "rgba(255,255,255,0.85)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", minWidth: 0 }}>{show}</div>
        </div>
        <div style={{ position: "absolute", top: 340, left: 70, right: 70, height: 330, display: "flex", alignItems: "center", justifyContent: "center" }}>
          <div style={{ textAlign: "center", fontFamily: FONT, fontStyle: "italic", fontWeight: 600, fontSize: q.length > 90 ? 52 : q.length > 60 ? 58 : 66, lineHeight: 1.2, color: "#fff" }}>{q}</div>
        </div>
        <div style={{ position: "absolute", top: VT, left: 0, width: VW, height: VH, borderRadius: 36, overflow: "hidden", backgroundColor: "#111" }}>
          {data.videoSrc ? (
            <Sequence from={lead}>
              <OffthreadVideo src={asset(data.videoSrc)} muted style={{ width: "100%", height: "100%", objectFit: "cover" }} />
            </Sequence>
          ) : null}
        </div>
        {showCaps && !data.hideCaps ? (
          <div style={{ position: "absolute", left: 80, right: 80, top: VT + VH + 50, height: 230, display: "flex", alignItems: "flex-start", justifyContent: "center", opacity: interpolate(enter, [0, 1], [0.5, 1]) }}>
            <div style={{ textAlign: "center", fontFamily: FONT, fontWeight: 800, fontSize: chars > 26 ? 58 : 66, lineHeight: 1.15, color: "#fff" }}>{words}</div>
          </div>
        ) : null}
        {data.credit ? (
          <div style={{ position: "absolute", left: 90, right: 90, top: VT + VH + (data.hideCaps ? 60 : 300), textAlign: "center", fontFamily: FONT, fontSize: 30, lineHeight: 1.35, color: "rgba(255,255,255,0.7)" }}>{data.credit}</div>
        ) : null}
        <EndCard start={outroStart + 4} />
      </AbsoluteFill>
    );
  }

  if (data.videoLayout === "full" && data.style) {
    // A/B styles (Brian, Dec 7, 2026): plain white captions (no yellow), avatar and show name on one
    // row, no Nile pill. "headline" = white title box on top; "split" = captions on the seam of the
    // stacked two-shot; "cinema" = big serif captions, the title only as an opening hook.
    const st = data.style;
    const avatar = avatarOf(data);
    const show = data.source ?? data.speaker;
    const words = group.map((i) => data.words[i].text).join(" ");
    const titleLen = (data.title ?? "").length;
    const hookOut = interpolate(frame, [Math.round(2.6 * fps), Math.round(3.1 * fps)], [1, 0], clamp);
    const capStyle: React.CSSProperties =
      st === "cinema"
        ? { fontFamily: '"Fraunces", Georgia, serif', fontWeight: 700, fontSize: chars > 26 ? 84 : chars > 16 ? 96 : 108, lineHeight: 1.08, color: "#fff", textShadow: "0 4px 24px rgba(0,0,0,0.65), 0 2px 4px rgba(0,0,0,0.5)" }
        : { fontFamily: FONT, fontWeight: 800, fontSize: st === "split" ? (chars > 20 ? 66 : 76) : chars > 20 ? 78 : 92, lineHeight: 1.08, color: "#fff", WebkitTextStroke: "2px rgba(0,0,0,0.9)", paintOrder: "stroke fill", textShadow: "0 4px 14px rgba(0,0,0,0.6)" };
    const capTop = st === "split" ? 960 - 110 : st === "cinema" ? 1180 : st === "lower" ? 890 : 1300;
    return (
      <AbsoluteFill style={{ backgroundColor: "#000" }}>
        <Sequence from={lead}>
          <Audio src={asset(data.audioSrc ?? "speech.wav")} />
        </Sequence>
        {data.videoSrc ? (
          <Sequence from={lead}>
            <OffthreadVideo src={asset(data.videoSrc)} muted style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }} />
          </Sequence>
        ) : null}
        {/* avatar + show name, one row */}
        <div style={{ position: "absolute", top: 70, left: 60, right: 60, display: "flex", alignItems: "center", justifyContent: "center", gap: 16 }}>
          {avatar ? (
            <div style={{ flex: "0 0 auto", width: 76, height: 76, borderRadius: 38, overflow: "hidden", boxShadow: "0 0 0 3px rgba(255,255,255,0.95), 0 6px 18px rgba(0,0,0,0.4)" }}>
              <Img src={asset(avatar)} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
            </div>
          ) : null}
          <div style={{ fontFamily: FONT, fontWeight: 800, fontSize: (show ?? "").length > 26 ? 34 : 40, color: "#fff", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", minWidth: 0, textShadow: "0 2px 4px rgba(0,0,0,0.7), 0 2px 16px rgba(0,0,0,0.6)" }}>{show}</div>
        </div>
        {st === "lower" ? (
          // "lower" (Brian, Dec 24, 2026): option 4b. Nile logo top-left, title as a lower-third with a
          // bar in the logo's colours, soft top and bottom fades.
          <>
            <AbsoluteFill style={{ background: "linear-gradient(180deg, rgba(0,0,0,0.35) 0%, rgba(0,0,0,0) 16%, rgba(0,0,0,0) 40%, rgba(0,0,0,0.7) 100%)" }} />
            <Img src={staticFile("nile-logo.png")} style={{ position: "absolute", top: 70, left: 50, width: 70, height: 70 }} />
            <div style={{ position: "absolute", left: 58, top: 1320, width: 12, height: 190, borderRadius: 6, background: "linear-gradient(180deg, #34A853 0%, #1963E2 33%, #8A46C8 66%, #F07832 100%)" }} />
            <div style={{ position: "absolute", left: 95, right: 60, top: 1320, height: 190, display: "flex", alignItems: "center", fontFamily: FONT, fontWeight: 900, fontSize: titleLen > 40 ? 56 : 64, lineHeight: 1.06, color: "#fff", textTransform: "uppercase", textShadow: "0 3px 14px rgba(0,0,0,0.6)" }}>
              <span style={{ display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}>{data.title}</span>
            </div>
            <div style={{ position: "absolute", left: 95, right: 60, top: 1515, fontFamily: FONT, fontWeight: 700, fontSize: 34, color: "rgba(255,255,255,0.8)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", textShadow: "0 2px 8px rgba(0,0,0,0.6)" }}>{show}  ·  on The Nile</div>
          </>
        ) : st === "headline" ? (
          <div style={{ position: "absolute", top: 190, left: 50, right: 50, display: "flex", justifyContent: "center" }}>
            <div style={{ backgroundColor: "#fff", color: "#0b0b0b", borderRadius: 18, padding: "18px 28px", textAlign: "center", fontFamily: FONT, fontWeight: 900, fontSize: titleLen > 48 ? 54 : titleLen > 32 ? 62 : 70, lineHeight: 1.05, textTransform: "uppercase", letterSpacing: -0.5, boxShadow: "0 10px 30px rgba(0,0,0,0.35)", display: "-webkit-box", WebkitLineClamp: 3, WebkitBoxOrient: "vertical", overflow: "hidden" }}>{data.title}</div>
          </div>
        ) : st === "split" ? (
          <div style={{ position: "absolute", top: 170, left: 60, right: 60, textAlign: "center", fontFamily: FONT, fontWeight: 900, fontSize: titleLen > 40 ? 50 : 58, lineHeight: 1.06, color: "#fff", WebkitTextStroke: "1.5px rgba(0,0,0,0.85)", paintOrder: "stroke fill", textShadow: "0 3px 14px rgba(0,0,0,0.75)", display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}>{data.title}</div>
        ) : (
          <div style={{ position: "absolute", top: 300, left: 60, right: 60, textAlign: "center", fontFamily: '"Fraunces", Georgia, serif', fontWeight: 700, fontSize: titleLen > 40 ? 76 : 90, lineHeight: 1.05, color: "#fff", opacity: hookOut, textShadow: "0 4px 24px rgba(0,0,0,0.75)" }}>{data.title}</div>
        )}
        {showCaps ? (
          <div style={{ position: "absolute", left: 60, right: 60, top: capTop, height: 220, display: "flex", alignItems: "center", justifyContent: "center", opacity: interpolate(enter, [0, 1], [0.4, 1]), transform: `translateY(${(1 - enter) * 10}px)` }}>
            <div style={{ textAlign: "center", ...capStyle }}>{words}</div>
          </div>
        ) : null}
        <EndCard start={outroStart + 4} />
      </AbsoluteFill>
    );
  }

  if (data.videoLayout === "full") {
    // Full screen (Nov 23, 2026): 9:16 footage fills the frame; header and captions sit on dark fades.
    return (
      <AbsoluteFill style={{ backgroundColor: "#000" }}>
        <Sequence from={lead}>
          <Audio src={asset(data.audioSrc ?? "speech.wav")} />
        </Sequence>
        {data.videoSrc ? (
          <Sequence from={lead}>
            <OffthreadVideo src={asset(data.videoSrc)} muted style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }} />
          </Sequence>
        ) : null}
        {/* Hook (Nov 24, 2026): the title opens big for ~2 s, then settles into the header. */}
        <Header data={data} titleSize={Math.round(interpolate(frame, [Math.round(2.0 * fps), Math.round(2.5 * fps)], [(data.title ?? "").length > 34 ? 70 : 84, 46], clamp) * interpolate(spring({ frame, fps, config: { damping: 14, stiffness: 220 }, durationInFrames: 10 }), [0, 1], [0.85, 1]))} />
        {captions(1270)}
        {data.credit ? (
          <div style={{ position: "absolute", left: 90, right: 90, top: 1670, textAlign: "center", fontFamily: FONT, fontSize: 20, lineHeight: 1.35, color: "rgba(255,255,255,0.7)" }}>{data.credit}</div>
        ) : null}
        <EndCard start={outroStart + 4} />
      </AbsoluteFill>
    );
  }

  return (
    <AbsoluteFill>
      <AvatarBackdrop data={data} fallback={g.solid ?? g.bottom} />
      <Sequence from={lead}>
        <Audio src={asset(data.audioSrc ?? "speech.wav")} />
      </Sequence>
      <Header data={data} />

      {/* the real footage, square, filling the width */}
      <div style={{ position: "absolute", top: VIDEO.top, left: 0, width: VIDEO.size, height: VIDEO.size, overflow: "hidden", backgroundColor: "#000" }}>
        {data.videoSrc ? (
          <Sequence from={lead}>
            <OffthreadVideo src={asset(data.videoSrc)} muted style={{ width: "100%", height: "100%", objectFit: "cover" }} />
          </Sequence>
        ) : null}
        <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 420, background: "linear-gradient(180deg, rgba(0,0,0,0) 0%, rgba(0,0,0,0.65) 100%)" }} />
      </div>

      {/* captions over the lower part of the footage */}
      {captions(VIDEO.top + VIDEO.size - 330)}

      {data.credit ? (
        <div style={{ position: "absolute", left: 90, right: 90, top: VIDEO.top + VIDEO.size + 80, textAlign: "center", fontFamily: FONT, fontSize: 20, lineHeight: 1.35, color: "rgba(255,255,255,0.6)" }}>{data.credit}</div>
      ) : null}

      <EndCard start={outroStart + 4} />
    </AbsoluteFill>
  );
};

/** Cover: a still from the footage under the title, on the show's colour. */
export const RealCover: React.FC<{ data: CardData }> = ({ data }) => {
  const g = data.gradient ?? { top: "#1963E2", bottom: "#0B0B10", glow: "#1963E2" };
  const len = (data.title ?? "").length;
  if (data.videoLayout === "full") {
    // Brian (2026-12-02): bigger title, no Nile badge, show avatar + bigger show name.
    // Everything sits between y=240 and y=1680 so the 3:4 profile-grid crop keeps it all.
    const avatar = avatarOf(data);
    const titleSize = len > 48 ? 92 : len > 32 ? 106 : 120;
    if (data.style === "lower") {
      // Option 4b cover: Nile logo top-left, title lower-left with the rainbow bar, show row under it.
      // All inside y=240..1680 so the 3:4 grid crop keeps it.
      const ts = len > 40 ? 100 : 116;
      return (
        <AbsoluteFill style={{ backgroundColor: "#000" }}>
          {data.videoSrc ? <OffthreadVideo src={asset(data.videoSrc)} muted startFrom={(data as any).coverFrame ?? 45} style={{ position: "absolute", left: 0, top: 0, width: "100%", height: "100%", objectFit: "cover" }} /> : null}
          <AbsoluteFill style={{ background: "linear-gradient(180deg, rgba(0,0,0,0.45) 0%, rgba(0,0,0,0) 20%, rgba(0,0,0,0) 40%, rgba(0,0,0,0.78) 100%)" }} />
          <Img src={staticFile("nile-logo.png")} style={{ position: "absolute", top: 270, left: 70, width: 120, height: 120 }} />
          <div style={{ position: "absolute", left: 70, top: 1060, width: 18, height: 430, borderRadius: 9, background: "linear-gradient(180deg, #34A853 0%, #1963E2 33%, #8A46C8 66%, #F07832 100%)" }} />
          <div style={{ position: "absolute", left: 125, right: 60, top: 1060, height: 430, display: "flex", alignItems: "center", fontFamily: FONT, fontWeight: 900, fontSize: ts, lineHeight: 1.04, color: "#fff", textTransform: "uppercase", textShadow: "0 4px 18px rgba(0,0,0,0.7)" }}>
            <span style={{ display: "-webkit-box", WebkitLineClamp: 4, WebkitBoxOrient: "vertical", overflow: "hidden" }}>{data.title}</span>
          </div>
          <div style={{ position: "absolute", left: 125, right: 60, top: 1530, display: "flex", alignItems: "center", gap: 22 }}>
            {avatar ? (
              <div style={{ flex: "0 0 auto", width: 110, height: 110, borderRadius: 55, overflow: "hidden", boxShadow: "0 0 0 5px rgba(255,255,255,0.95)" }}>
                <Img src={asset(avatar)} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
              </div>
            ) : null}
            <div style={{ fontFamily: FONT, fontWeight: 800, fontSize: 52, color: "rgba(255,255,255,0.92)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", minWidth: 0, textShadow: "0 3px 12px rgba(0,0,0,0.8)" }}>{data.source ?? data.speaker}</div>
          </div>
        </AbsoluteFill>
      );
    }
    return (
      <AbsoluteFill style={{ backgroundColor: "#000" }}>
        {data.videoSrc ? <OffthreadVideo src={asset(data.videoSrc)} muted startFrom={(data as any).coverFrame ?? 45} style={{ position: "absolute", left: 0, top: 170, width: "100%", height: "100%", objectFit: "cover" }} /> : null}
        <div style={{ position: "absolute", left: 0, right: 0, top: 0, height: 1050, background: "linear-gradient(180deg, rgba(0,0,0,1) 0%, rgba(0,0,0,0.85) 30%, rgba(0,0,0,0.55) 62%, rgba(0,0,0,0) 100%)" }} />
        <div style={{ position: "absolute", left: 0, right: 0, top: 1240, bottom: 0, background: "linear-gradient(180deg, rgba(0,0,0,0) 0%, rgba(0,0,0,0.6) 35%, rgba(0,0,0,0.85) 100%)" }} />
        <div style={{ position: "absolute", top: 270, left: 56, right: 56, textAlign: "center", fontFamily: FONT, fontWeight: 900, fontSize: titleSize, lineHeight: 1.02, letterSpacing: -1, color: "#fff", textShadow: "0 4px 18px rgba(0,0,0,0.7)", display: "-webkit-box", WebkitLineClamp: 4, WebkitBoxOrient: "vertical", overflow: "hidden" }}>{data.title}</div>
        <div style={{ position: "absolute", top: 1450, left: 50, right: 50, display: "flex", alignItems: "center", justifyContent: "center", gap: 24 }}>
          {avatar ? (
            <div style={{ flex: "0 0 auto", width: 170, height: 170, borderRadius: 85, overflow: "hidden", boxShadow: "0 0 0 6px rgba(255,255,255,0.95), 0 10px 30px rgba(0,0,0,0.5)" }}>
              <Img src={asset(avatar)} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
            </div>
          ) : null}
          <div style={{ fontFamily: FONT, fontWeight: 900, fontSize: (data.source ?? data.speaker ?? "").length > 22 ? 64 : 76, lineHeight: 1.04, color: "#fff", textShadow: "0 3px 14px rgba(0,0,0,0.8)", display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden", minWidth: 0 }}>{data.source ?? data.speaker}</div>
        </div>
      </AbsoluteFill>
    );
  }
  return (
    <AbsoluteFill>
      <AvatarBackdrop data={data} fallback={g.solid ?? g.bottom} />
      <div style={{ position: "absolute", top: 250, left: 0, right: 0, display: "flex", justifyContent: "center" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, height: 50, padding: "0 22px 0 8px", borderRadius: 25, backgroundColor: "rgba(255,255,255,0.95)", color: "#111", fontFamily: FONT, fontWeight: 800, fontSize: 26 }}>
          <Img src={staticFile("nile-logo.png")} style={{ width: 36, height: 36 }} />
          The Nile
        </div>
      </div>
      <div style={{ position: "absolute", top: 340, left: 70, right: 70, textAlign: "center", fontFamily: FONT, fontWeight: 900, fontSize: len > 40 ? 70 : 84, lineHeight: 1.04, color: "#fff" }}>{data.title}</div>
      <div style={{ position: "absolute", top: 660, left: 120, width: 840, height: 840, borderRadius: 40, overflow: "hidden", boxShadow: "0 40px 100px rgba(0,0,0,0.5)", backgroundColor: "#000" }}>
        {data.videoSrc ? <OffthreadVideo src={asset(data.videoSrc)} muted startFrom={45} style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : null}
      </div>
      <div style={{ position: "absolute", top: 1540, left: 0, right: 0, textAlign: "center", fontFamily: FONT, fontWeight: 800, fontSize: 34, color: "rgba(255,255,255,0.92)" }}>{data.source ?? data.speaker}</div>
    </AbsoluteFill>
  );
};
