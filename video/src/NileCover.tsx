import React from "react";
import { AbsoluteFill, Img, staticFile } from "remotion";
import { asset } from "./types";
import type { CardData } from "./NileCard";

/**
 * Cover image for a clip video (a single 1080×1920 still).
 * With `coverArt` (an illustration generated for this clip's topic) the art
 * fills the frame under a dark fade, with the title, the show and The Nile on
 * top. Without it, the clip's own "sound fingerprint" — its whole-clip
 * loudness drawn as a ring around the show art — makes the cover unique. Everything important sits inside the middle 3:4 area
 * (y ≈ 240–1680), which is what TikTok shows in the profile grid.
 */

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
  height: 52,
  padding: "0 22px",
  borderRadius: 26,
  backgroundColor: "rgba(255,255,255,0.96)",
  boxShadow: "0 6px 18px rgba(0,0,0,0.2)",
  fontSize: 26,
};

/** Small deterministic hash so each clip gets its own rotation and ring style. */
function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0) / 4294967295;
}

const Fingerprint: React.FC<{ env: number[]; seed: number; glow: string; cx: number; cy: number }> = ({ env, seed, glow, cx, cy }) => {
  const n = 120 + Math.round(seed * 40);
  const rot = seed * 360;
  const style = Math.floor(seed * 1000) % 3; // 0 spokes, 1 dotted rays, 2 double ring
  const vals: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = Math.floor((i / n) * env.length);
    const b = Math.max(a + 1, Math.floor(((i + 1) / n) * env.length));
    const sl = env.slice(a, b);
    vals.push(sl.reduce((x, y) => x + y, 0) / Math.max(1, sl.length));
  }
  const top = Math.max(...vals, 0.01);
  const v = vals.map((x) => Math.sqrt(x / top));
  const R0 = 300;
  const L = 180;
  const els: React.ReactNode[] = [];
  v.forEach((x, i) => {
    const ang = ((i / n) * 360 + rot) * (Math.PI / 180);
    const len = 14 + x * L;
    const cos = Math.cos(ang), sin = Math.sin(ang);
    if (style === 1) {
      const dots = Math.max(1, Math.round(len / 22));
      for (let d = 0; d < dots; d++) {
        const r = R0 + d * 22;
        els.push(<circle key={`${i}-${d}`} cx={cx + cos * r} cy={cy + sin * r} r={5.5 - d * 0.35} fill="#fff" opacity={0.95 - d * 0.08} />);
      }
    } else {
      els.push(<line key={i} x1={cx + cos * R0} y1={cy + sin * R0} x2={cx + cos * (R0 + len)} y2={cy + sin * (R0 + len)} stroke="#fff" strokeWidth={style === 2 ? 5 : 8} strokeLinecap="round" opacity={0.92} />);
      if (style === 2) {
        const r1 = R0 - 18, r2 = R0 - 18 - x * 60;
        els.push(<line key={`in${i}`} x1={cx + cos * r1} y1={cy + sin * r1} x2={cx + cos * r2} y2={cy + sin * r2} stroke={glow} strokeWidth={4} strokeLinecap="round" opacity={0.9} />);
      }
    }
  });
  return (
    <svg width={1080} height={1920} style={{ position: "absolute", left: 0, top: 0 }}>
      <circle cx={cx} cy={cy} r={R0 + L * 0.55} fill={glow} opacity={0.18} />
      {els}
    </svg>
  );
};

export const NileCover: React.FC<{ data: CardData }> = ({ data }) => {
  const g = data.gradient ?? { top: "#1963E2", bottom: "#0B0B10", glow: "#1963E2" };
  const speaker = data.speaker;
  const avatar = data.avatars?.[speaker] ?? Object.values(data.avatars ?? {})[0];
  const art = data.art ?? avatar;
  const title = data.title ?? "";
  const titleSize = title.length <= 20 ? 92 : title.length <= 34 ? 80 : title.length <= 52 ? 68 : 60;
  const catColor = CATEGORY_COLOR[(data.category ?? "").toLowerCase()] ?? "rgb(82,82,82)";
  const shadow = "0 4px 22px rgba(0,0,0,0.45)";

  const pills = (
    <div style={{ position: "absolute", top: 250, left: 0, right: 0, display: "flex", justifyContent: "center", gap: 18 }}>
      <div style={{ ...pill, color: "#111", fontWeight: 800, padding: "0 24px 0 12px" }}>
        <Img src={staticFile("nile-logo.png")} style={{ width: 40, height: 40 }} />
        The Nile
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
  );
  const titleBlock = (top: number) => (
    <div style={{ position: "absolute", left: 70, right: 70, top, height: 300, display: "flex", alignItems: "center", justifyContent: "center" }}>
      <div style={{ textAlign: "center", color: "#fff", fontWeight: 900, fontSize: titleSize, lineHeight: 1.05, letterSpacing: -2.5, textShadow: shadow, display: "-webkit-box", WebkitLineClamp: 3, WebkitBoxOrient: "vertical", overflow: "hidden" }}>
        {title}
      </div>
    </div>
  );
  const speakerPill = (bg: string) => (
    <div style={{ position: "absolute", top: 1580, left: 0, right: 0, display: "flex", justifyContent: "center" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 18, padding: "10px 30px 10px 10px", borderRadius: 60, backgroundColor: bg }}>
        <div style={{ width: 84, height: 84, borderRadius: 42, overflow: "hidden", boxShadow: "0 0 0 4px rgba(255,255,255,0.95)", backgroundColor: g.top }}>
          {avatar ? <Img src={asset(avatar)} style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : null}
        </div>
        <div style={{ color: "#fff", fontWeight: 800, fontSize: 38, letterSpacing: -0.5, maxWidth: 700, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{speaker}</div>
      </div>
    </div>
  );

  if (data.coverArt) {
    const fade = data.coverFade ?? "#0B0B10";
    return (
      <AbsoluteFill style={{ backgroundColor: g.bottom, fontFamily: "Inter" }}>
        <Img src={asset(data.coverArt)} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }} />
        {/* soft shade behind the top pills, deep fade behind the title */}
        <AbsoluteFill style={{ background: "linear-gradient(180deg, rgba(0,0,0,0.35) 0%, rgba(0,0,0,0) 22%)" }} />
        <AbsoluteFill style={{ background: `linear-gradient(180deg, rgba(0,0,0,0) 46%, ${fade}cc 62%, ${fade}f2 76%, ${fade} 100%)` }} />
        {pills}
        {titleBlock(1250)}
        {speakerPill("rgba(0,0,0,0.35)")}
      </AbsoluteFill>
    );
  }

  return (
    <AbsoluteFill style={{ backgroundColor: g.bottom, fontFamily: "Inter" }}>
      <AbsoluteFill style={{ background: `linear-gradient(180deg, ${g.top} 0%, ${g.top} 10%, ${g.bottom} 95%)` }} />
      <AbsoluteFill style={{ background: `radial-gradient(ellipse 75% 34% at 50% 36%, ${g.glow}88 0%, transparent 70%)` }} />

      {/* top row: The Nile + category */}
      <div style={{ position: "absolute", top: 250, left: 0, right: 0, display: "flex", justifyContent: "center", gap: 18 }}>
        <div style={{ ...pill, color: "#111", fontWeight: 800, padding: "0 24px 0 12px" }}>
          <Img src={staticFile("nile-logo.png")} style={{ width: 40, height: 40 }} />
          The Nile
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

      {/* the clip's sound fingerprint around circular show art */}
      <Fingerprint env={data.env ?? []} seed={hash((data.title ?? "") + (data.audioSrc ?? ""))} glow={g.glow} cx={540} cy={780} />
      <div style={{ position: "absolute", left: 540 - 260, top: 780 - 260, width: 520, height: 520, borderRadius: 260, overflow: "hidden", boxShadow: "0 0 0 8px rgba(255,255,255,0.95), 0 30px 80px rgba(0,0,0,0.45)", backgroundColor: g.bottom }}>
        {art ? <Img src={asset(art)} style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : null}
      </div>

      {/* clip title */}
      <div style={{ position: "absolute", left: 70, right: 70, top: 1270, height: 300, display: "flex", alignItems: "center", justifyContent: "center" }}>
        <div style={{ textAlign: "center", color: "#fff", fontWeight: 900, fontSize: titleSize, lineHeight: 1.05, letterSpacing: -2.5, textShadow: shadow, display: "-webkit-box", WebkitLineClamp: 3, WebkitBoxOrient: "vertical", overflow: "hidden" }}>
          {title}
        </div>
      </div>

      {/* speaker */}
      <div style={{ position: "absolute", top: 1580, left: 0, right: 0, display: "flex", justifyContent: "center" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 18, padding: "10px 30px 10px 10px", borderRadius: 60, backgroundColor: "rgba(0,0,0,0.28)" }}>
          <div style={{ width: 84, height: 84, borderRadius: 42, overflow: "hidden", boxShadow: "0 0 0 4px rgba(255,255,255,0.95)", backgroundColor: g.top }}>
            {avatar ? <Img src={asset(avatar)} style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : null}
          </div>
          <div style={{ color: "#fff", fontWeight: 800, fontSize: 38, letterSpacing: -0.5, maxWidth: 700, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{speaker}</div>
        </div>
      </div>
    </AbsoluteFill>
  );
};
