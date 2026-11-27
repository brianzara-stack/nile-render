import React from "react";
import { AbsoluteFill, Img, staticFile } from "remotion";

/**
 * Category scenes. Each is a still 1080×1920 plate (generated once in Gemini)
 * plus the parts we animate from the voice. All coordinates are plate pixels.
 */
export type SceneId = "reel" | "mic" | "turntable" | "car";

type Live = {
  t: number; // seconds into the speech
  live: boolean;
  lv: (i: number) => number; // loudness at envelope index
  idx: number; // envelope index for this frame
  smooth: number; // ~150 ms average loudness
};

export const SCENES: Record<
  SceneId,
  { plate: string; origin: [number, number]; captionTop: number; grade: string; accent: string; label: string; titleSize?: number; titleWidth?: number }
> = {
  reel: {
    plate: "scenes/reel.jpg",
    origin: [540, 900],
    captionTop: 1336,
    grade:
      "linear-gradient(rgba(0,0,0,0.88) 0%, rgba(0,0,0,0.5) 17%, rgba(0,0,0,0) 28%, rgba(0,0,0,0) 62%, rgba(0,0,0,0.82) 72%, rgba(0,0,0,0.96) 100%)",
    accent: "#43AC4F",
    label: "Issues",
  },
  mic: {
    plate: "scenes/mic.jpg",
    origin: [540, 1000],
    captionTop: 1060,
    grade:
      "linear-gradient(rgba(0,0,0,0.88) 0%, rgba(0,0,0,0.5) 17%, rgba(0,0,0,0) 28%, rgba(0,0,0,0) 48%, rgba(0,0,0,0.8) 56%, rgba(0,0,0,0.78) 72%, rgba(0,0,0,0.15) 76%, rgba(0,0,0,0.15) 85%, rgba(0,0,0,0.95) 90%)",
    accent: "#1963E2",
    label: "News",
    titleSize: 50,
    titleWidth: 560,
  },
  turntable: {
    plate: "scenes/turntable.jpg",
    origin: [520, 1100],
    captionTop: 1390,
    grade:
      "linear-gradient(rgba(0,0,0,0.88) 0%, rgba(0,0,0,0.5) 17%, rgba(0,0,0,0) 28%, rgba(0,0,0,0) 66%, rgba(0,0,0,0.82) 74%, rgba(0,0,0,0.96) 100%)",
    accent: "#FE6E1E",
    label: "Lifestyle",
  },
  car: {
    plate: "scenes/car.jpg",
    origin: [540, 1000],
    captionTop: 1336,
    grade:
      "linear-gradient(rgba(0,0,0,0.88) 0%, rgba(0,0,0,0.5) 17%, rgba(0,0,0,0) 28%, rgba(0,0,0,0) 60%, rgba(0,0,0,0.8) 70%, rgba(0,0,0,0.96) 100%)",
    accent: "#854DBC",
    label: "Entertainment",
  },
};

const rad = (d: number) => (d * Math.PI) / 180;

/** VU-style ballistics: ~300 ms integration with a little overshoot room. */
function vu(lv: (i: number) => number, idx: number, shift = 0) {
  let s = 0;
  for (let k = 0; k < 8; k++) s += lv(idx - shift - k) * (1 - k / 10);
  return Math.min(1.08, (s / 5.2) * 1.15);
}

const Needle: React.FC<{
  px: number; py: number; len: number; rest: number; max: number; level: number;
  clip: { x: number; y: number; w: number; h: number; r: number }; id: string; width?: number;
}> = ({ px, py, len, rest, max, level, clip, id, width = 3 }) => {
  const a = rad(rest + (max - rest) * Math.min(1, level));
  const x2 = px + Math.cos(a) * len;
  const y2 = py + Math.sin(a) * len;
  return (
    <svg width="1080" height="1920" style={{ position: "absolute", inset: 0 }}>
      <defs>
        <clipPath id={id}>
          <rect x={clip.x} y={clip.y} width={clip.w} height={clip.h} rx={clip.r} />
        </clipPath>
      </defs>
      <g clipPath={`url(#${id})`}>
        <line x1={px + 3} y1={py + 4} x2={x2 + 3} y2={y2 + 4} stroke="rgba(0,0,0,0.25)" strokeWidth={width + 1.5} strokeLinecap="round" />
        <line x1={px} y1={py} x2={x2} y2={y2} stroke="#1A1612" strokeWidth={width} strokeLinecap="round" />
      </g>
    </svg>
  );
};

/** A circular patch of the plate, rotated in place — spins the reels. */
const Spin: React.FC<{ src: string; cx: number; cy: number; r: number; deg: number }> = ({ src, cx, cy, r, deg }) => (
  <div style={{ position: "absolute", left: cx - r, top: cy - r, width: r * 2, height: r * 2, borderRadius: r, overflow: "hidden" }}>
    <div style={{ position: "absolute", left: -(cx - r), top: -(cy - r), width: 1080, height: 1920, transformOrigin: `${cx}px ${cy}px`, transform: `rotate(${deg}deg)` }}>
      <Img src={staticFile(src)} style={{ width: 1080, height: 1920 }} />
    </div>
  </div>
);

const Glow: React.FC<{ x: number; y: number; rx: number; ry: number; color: string; a: number }> = ({ x, y, rx, ry, color, a }) => (
  <div
    style={{
      position: "absolute", left: x - rx, top: y - ry, width: rx * 2, height: ry * 2,
      background: `radial-gradient(ellipse at center, ${color.replace("A", String(a))} 0%, ${color.replace("A", "0")} 65%)`,
      mixBlendMode: "screen",
    }}
  />
);

export const SceneLayer: React.FC<{ id: SceneId } & Live> = ({ id, t, live, lv, idx, smooth }) => {
  const s = SCENES[id];
  const running = live ? t : 0;

  return (
    <AbsoluteFill>
      <Img src={staticFile(s.plate)} style={{ width: 1080, height: 1920 }} />

      {id === "reel" && (
        <>
          <Spin src={s.plate} cx={362.5} cy={715} r={128} deg={running * 115} />
          <Spin src={s.plate} cx={715} cy={717.5} r={128} deg={running * 150} />
          <Glow x={500} y={1102} rx={260} ry={110} color="rgba(255,170,90,A)" a={0.05 + smooth * 0.22} />
          <Needle id="vuL" px={432.5} py={1137} len={64} rest={-141.8} max={-32.5} level={vu(lv, idx)} clip={{ x: 371, y: 1067, w: 131, h: 70, r: 3 }} width={2} />
          <Needle id="vuR" px={602.5} py={1137} len={64} rest={-141.8} max={-32.5} level={vu(lv, idx, 1) * 0.94} clip={{ x: 541, y: 1067, w: 131, h: 70, r: 3 }} width={2} />
        </>
      )}

      {id === "mic" && (
        <>
          {/* ON AIR sign: dark until he speaks, then lit */}
          <div style={{ position: "absolute", left: 722, top: 228, width: 330, height: 184, backgroundColor: "#000", opacity: live ? 0 : 0.6, mixBlendMode: "multiply", borderRadius: 6 }} />
          {live && (
            <>
              <div style={{ position: "absolute", left: 730, top: 282, width: 310, height: 120, backgroundColor: `rgba(255,90,70,${0.42 + smooth * 0.15})`, mixBlendMode: "screen", borderRadius: 4, filter: "blur(2px)" }} />
              <div style={{ position: "absolute", left: 600, top: 160, width: 560, height: 360, background: "radial-gradient(ellipse at center, rgba(255,40,20,0.6) 0%, rgba(255,40,20,0) 60%)", mixBlendMode: "screen" }} />
            </>
          )}
          <Glow x={540} y={1546} rx={260} ry={150} color="rgba(255,190,120,A)" a={0.04 + smooth * 0.14} />
          <Needle id="vuM" px={540} py={1673} len={190} rest={-136.5} max={-43.5} level={vu(lv, idx)} clip={{ x: 352, y: 1455, w: 376, h: 182, r: 22 }} width={4} />
        </>
      )}

      {id === "turntable" && (
        <>
          <Glow x={544} y={640} rx={360} ry={240} color="rgba(255,190,120,A)" a={0.05 + smooth * 0.2} />
          <svg width="1080" height="1920" style={{ position: "absolute", inset: 0, mixBlendMode: "screen" }}>
            <defs>
              <mask id="vinyl">
                <ellipse cx={518} cy={1186} rx={326} ry={68} fill="white" />
                <ellipse cx={518} cy={1176} rx={118} ry={27} fill="black" />
                <polygon points="715,1150 860,1100 860,1240 715,1225" fill="black" />
              </mask>
              <filter id="soft"><feGaussianBlur stdDeviation="6" /></filter>
            </defs>
            <g mask="url(#vinyl)">
              <g transform={`translate(518 1186) scale(1 ${68 / 326}) rotate(${running * 200})`} filter="url(#soft)">
                {[0, 180].map((o) => (
                  <path key={o} d={`M0 0 L${Math.cos(rad(o - 7)) * 340} ${Math.sin(rad(o - 7)) * 340} A340 340 0 0 1 ${Math.cos(rad(o + 7)) * 340} ${Math.sin(rad(o + 7)) * 340} Z`} fill="rgba(255,235,210,0.22)" />
                ))}
              </g>
            </g>
          </svg>
        </>
      )}

      {id === "car" && (
        <>
          <Glow x={540} y={941} rx={130} ry={50} color="rgba(255,170,70,A)" a={0.1 + smooth * 0.35} />
          <svg width="1080" height="1920" style={{ position: "absolute", inset: 0 }}>
            <defs>
              <filter id="amber" x="-20%" y="-200%" width="140%" height="500%">
                <feGaussianBlur stdDeviation="3" result="b" />
                <feMerge><feMergeNode in="b" /><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge>
              </filter>
            </defs>
            <rect x={414} y={1025} width={256} height={40} rx={3} fill="#120802" opacity={0.93} />
            <g filter="url(#amber)">
              {Array.from({ length: 34 }, (_, i) => {
                const d = Math.abs(i - 16.5);
                const v = lv(idx - Math.round(d * 0.7)) * (1 - (d / 16.5) * 0.4);
                const h = Math.max(2, v * 30);
                return <rect key={i} x={420 + i * 7.3} y={1045 - h / 2} width={4.2} height={h} rx={2} fill={h > 18 ? "#FFD08A" : "#FFA032"} />;
              })}
            </g>
          </svg>
          <Glow x={540} y={1045} rx={300} ry={120} color="rgba(255,150,50,A)" a={0.04 + smooth * 0.2} />
        </>
      )}
    </AbsoluteFill>
  );
};
