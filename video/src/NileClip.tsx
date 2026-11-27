import React from "react";
import {
  AbsoluteFill,
  Audio,
  Img,
  Sequence,
  interpolate,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { LEAD_SECONDS, asset, type SpeechData } from "./types";
import { EndCard } from "./EndCard";
import { SCENES, SceneLayer, type SceneId } from "./Scenes";

/** The Nile brand system (investor deck): Inter, black/white chrome, four accents. */
export const NILE = {
  blue: "#1963E2",
  orange: "#FE6E1E",
  green: "#43AC4F",
  purple: "#854DBC",
  black: "#0A0A0A",
  white: "#FFFFFF",
  font: "Inter",
};

/** Dial window inside room-full.png (1080×1920 plate). */
const DIAL = { x: 387, y: 990, w: 304, h: 70 };
const DIAL_CX = DIAL.x + DIAL.w / 2;
const DIAL_CY = DIAL.y + DIAL.h / 2;

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

type Props = { data: SpeechData & { accent?: string }; scene?: SceneId };

export const NileClip: React.FC<Props> = ({ data, scene }) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const accent = (scene ? SCENES[scene].accent : undefined) ?? data.accent ?? NILE.blue;
  const lead = Math.round(LEAD_SECONDS * fps);
  const t = (frame - lead) / fps;
  const live = t >= 0 && t <= data.audioSeconds;
  const idx = Math.round(t * 30);
  const lv = (i: number) => (live && i >= 0 && i < data.env.length ? data.env[i] : 0);
  const smooth = [0, 1, 2, 3, 4].reduce((s, k) => s + lv(idx - k), 0) / 5;

  const outroStart = Math.round((LEAD_SECONDS + data.audioSeconds + 0.3) * fps);
  const fadeIn = interpolate(frame, [0, 12], [0, 1], clamp);
  const push = interpolate(frame, [0, durationInFrames], [1, 1.07], clamp);
  const chrome = interpolate(frame, [outroStart, outroStart + 10], [1, 0], clamp);
  const outro = interpolate(frame, [outroStart + 4, outroStart + 18], [0, 1], clamp);
  const progress = interpolate(t, [0, data.audioSeconds], [0, 1], clamp);

  // Current phrase and its speaker.
  const { words, phrases } = data;
  let pi = 0;
  phrases.forEach((p, i) => {
    if (t >= words[p[0]].start - 0.15) pi = i;
  });
  const phrase = phrases[pi];
  const speaker = words[phrase[0]].speaker ?? data.speaker;
  const avatar = data.avatars?.[speaker];
  const phraseFrame = Math.round((words[phrase[0]].start - 0.15 + LEAD_SECONDS) * fps);
  const enter = pi === 0 && t < words[phrase[0]].start - 0.15 ? 1 : spring({ frame: frame - phraseFrame, fps, config: { damping: 18, stiffness: 220 }, durationInFrames: 10 });
  const chars = phrase.reduce((n, i) => n + words[i].text.length + 1, 0);
  const size = chars > 40 ? 62 : chars > 26 ? 70 : 80;

  const BARS = 30;
  const step = DIAL.w / (BARS + 1);

  return (
    <AbsoluteFill style={{ backgroundColor: NILE.black, fontFamily: NILE.font, opacity: fadeIn }}>
      <Sequence from={lead}>
        <Audio src={asset(data.audioSrc ?? "speech.wav")} />
      </Sequence>

      {scene ? (
        <AbsoluteFill style={{ transform: `scale(${push})`, transformOrigin: `${SCENES[scene].origin[0]}px ${SCENES[scene].origin[1]}px` }}>
          <SceneLayer id={scene} t={t} live={live} lv={lv} idx={idx} smooth={smooth} />
        </AbsoluteFill>
      ) : (
        <>
      {/* ---------- the set: full-bleed room, slow push toward the dial ---------- */}
      <AbsoluteFill style={{ transform: `scale(${push})`, transformOrigin: `${DIAL_CX}px ${DIAL_CY}px` }}>
        <Img src={staticFile("scenes/room.jpg")} style={{ width: 1080, height: 1920 }} />
        {/* warm spill from the dial */}
        <div
          style={{
            position: "absolute", left: DIAL_CX - 420, top: DIAL_CY - 300, width: 840, height: 600,
            background: `radial-gradient(ellipse at center, rgba(254,110,30,${0.05 + smooth * 0.22}) 0%, rgba(254,110,30,0) 60%)`,
            mixBlendMode: "screen",
          }}
        />
        <svg width="1080" height="1920" style={{ position: "absolute", inset: 0 }}>
          <defs>
            <filter id="g" x="-30%" y="-150%" width="160%" height="400%">
              <feGaussianBlur stdDeviation="3" result="b" />
              <feMerge><feMergeNode in="b" /><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge>
            </filter>
          </defs>
          <rect x={DIAL.x} y={DIAL.y} width={DIAL.w} height={DIAL.h} rx="4" fill="#070403" opacity="0.78" />
          <g filter="url(#g)">
            {Array.from({ length: BARS }, (_, i) => {
              const d = Math.abs(i - (BARS - 1) / 2);
              const v = lv(idx - Math.round(d * 0.7)) * (1 - (d / ((BARS - 1) / 2)) * 0.4);
              const h = Math.max(2.5, v * (DIAL.h - 12));
              return <rect key={i} x={DIAL.x + step * (i + 1) - 2.6} y={DIAL_CY - h / 2} width="5.2" height={h} rx="2.6" fill={h > 36 ? "#FFB07A" : NILE.orange} />;
            })}
          </g>
        </svg>
      </AbsoluteFill>
        </>
      )}

      {/* grade: darken top and bottom for type, vignette edges */}
      <AbsoluteFill style={{ background: scene ? SCENES[scene].grade : "linear-gradient(rgba(0,0,0,0.88) 0%, rgba(0,0,0,0.55) 17%, rgba(0,0,0,0) 30%, rgba(0,0,0,0) 62%, rgba(0,0,0,0.82) 74%, rgba(0,0,0,0.96) 100%)" }} />
      <AbsoluteFill style={{ background: "radial-gradient(ellipse 85% 60% at 50% 52%, rgba(0,0,0,0) 60%, rgba(0,0,0,0.45) 100%)" }} />

      {/* ---------- header ---------- */}
      <div style={{ position: "absolute", top: 90, left: 72, right: 72, display: "flex", justifyContent: "space-between", alignItems: "center", opacity: chrome }}>
        <div style={{ color: NILE.white, fontWeight: 900, fontSize: 52, letterSpacing: -2 }}>The Nile</div>
        <div style={{ backgroundColor: accent, color: NILE.white, fontWeight: 800, fontSize: 24, letterSpacing: 2, padding: "12px 22px", borderRadius: 999 }}>
          {(scene ? SCENES[scene].label : data.kicker ?? "PODCASTS").toUpperCase()}
        </div>
      </div>
      <div style={{ position: "absolute", top: 196, left: 72, right: 72, opacity: chrome }}>
        <div style={{ color: "rgba(255,255,255,0.7)", fontWeight: 700, fontSize: 26, letterSpacing: 0.5 }}>{data.source}</div>
        <div style={{ color: NILE.white, fontWeight: 900, fontSize: (scene && SCENES[scene].titleSize) || 64, lineHeight: 1.0, letterSpacing: -2, marginTop: 12, maxWidth: (scene && SCENES[scene].titleWidth) || undefined }}>{data.title}</div>
      </div>

      {/* ---------- captions: centred on screen ---------- */}
      <div style={{ position: "absolute", top: 0, bottom: 0, left: 56, right: 56, display: "flex", alignItems: "center", justifyContent: "center", opacity: chrome }}>
        <div style={{ position: "absolute", left: -56, right: -56, top: "36%", bottom: "36%", background: "radial-gradient(ellipse 70% 60% at 50% 50%, rgba(0,0,0,0.55) 0%, rgba(0,0,0,0) 100%)" }} />
        <div
          style={{
            fontWeight: 800, fontSize: size, lineHeight: 1.16, letterSpacing: -1.5, color: NILE.white,
            textAlign: "center", maxWidth: 940,
            textShadow: "0 4px 18px rgba(0,0,0,0.85), 0 2px 4px rgba(0,0,0,0.9)",
            transform: `translateY(${(1 - enter) * 24}px)`, opacity: enter,
          }}
        >
          {phrase.map((wi) => {
            const w = words[wi];
            const active = t >= w.start && t < w.end + 0.08;
            const spoken = t >= w.start;
            return (
              <React.Fragment key={wi}>
                <span
                  style={{
                    whiteSpace: "nowrap",
                    color: spoken ? NILE.white : "rgba(255,255,255,0.55)",
                    backgroundColor: active ? accent : "transparent",
                    textShadow: active ? "none" : undefined,
                    borderRadius: 12, padding: "0 8px", margin: "0 -8px",
                    boxDecorationBreak: "clone",
                  }}
                >
                  {w.text}
                </span>{" "}
              </React.Fragment>
            );
          })}
        </div>
      </div>

      {/* ---------- speaker chip ---------- */}
      <div style={{ position: "absolute", top: 1560, left: 72, right: 72, opacity: chrome }}>
        <div style={{ display: "flex", alignItems: "center", gap: 18, marginBottom: 0 }}>
          {avatar ? (
            <Img src={asset(avatar)} style={{ width: 84, height: 84, borderRadius: 42, objectFit: "cover", border: `4px solid ${accent}` }} />
          ) : (
            <div style={{ width: 84, height: 84, borderRadius: 42, backgroundColor: accent, color: NILE.white, display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 900, fontSize: 36 }}>
              {speaker.split(" ").map((s) => s[0]).join("").slice(0, 2)}
            </div>
          )}
          <div>
            <div style={{ color: NILE.white, fontWeight: 800, fontSize: 34, letterSpacing: -0.5 }}>{speaker}</div>
            <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 4 }}>
              <div style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: live ? "#FF3B30" : "#555" }} />
              <div style={{ color: "rgba(255,255,255,0.65)", fontWeight: 700, fontSize: 22, letterSpacing: 2 }}>ON AIR</div>
            </div>
          </div>
        </div>
      </div>

      {/* ---------- footer ---------- */}
      <div style={{ position: "absolute", top: 1716, left: 72, right: 72, height: 6, borderRadius: 3, backgroundColor: "rgba(255,255,255,0.18)", opacity: chrome }}>
        <div style={{ width: `${progress * 100}%`, height: "100%", borderRadius: 3, backgroundColor: accent }} />
      </div>
      <div style={{ position: "absolute", top: 1758, left: 72, right: 72, display: "flex", justifyContent: "space-between", alignItems: "center", opacity: chrome }}>
        <div style={{ backgroundColor: NILE.white, color: NILE.black, fontWeight: 800, fontSize: 28, padding: "14px 26px", borderRadius: 999 }}>
          ▶&nbsp; Full episode on The Nile
        </div>
        <div style={{ color: NILE.white, fontWeight: 700, fontSize: 28 }}>thenileapp.com</div>
      </div>

      {/* ---------- end card: get the app / visit the website ---------- */}
      <EndCard start={outroStart + 4} accent={accent} />

      {/* film grain */}
      <svg width="1080" height="1920" style={{ position: "absolute", inset: 0, opacity: 0.08, mixBlendMode: "overlay", pointerEvents: "none" }}>
        <filter id="grain">
          <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" seed={frame % 50} />
          <feColorMatrix type="saturate" values="0" />
        </filter>
        <rect width="1080" height="1920" filter="url(#grain)" />
      </svg>
    </AbsoluteFill>
  );
};
