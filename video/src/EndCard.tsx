import React from "react";
import { AbsoluteFill, Img, getStaticFiles, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from "remotion";

/**
 * Closing screen shared by every format (Nov 5, 2026): the app icon, the name,
 * one line of copy, Apple's official "Download on the App Store" badge (fetched
 * unaltered from developer.apple.com by the render workflow) and the website.
 * Apple's rules: the badge is never animated or altered, keeps clear space of a
 * quarter of its height, and the Apple credit line follows it. If the badge file
 * is missing the card shows plain text instead, so a render never fails on it.
 * `start` is the frame the clip's audio has finished.
 */
const FONT = "Inter";
const ease = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

export const EndCard: React.FC<{ start: number; accent?: string; titleFont?: string }> = ({ start }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const f = frame - start;
  if (f < 0) return null;
  const hasBadge = getStaticFiles().some((x) => x.name === "app-store-badge.svg");

  const fade = interpolate(f, [0, 9], [0, 1], ease);
  const icon = spring({ frame: f, fps, config: { damping: 14, stiffness: 140 } });
  const rise = (delay: number) => {
    const p = spring({ frame: f - delay, fps, config: { damping: 18, stiffness: 120 } });
    return { opacity: p, transform: `translateY(${(1 - p) * 24}px)` };
  };

  return (
    <AbsoluteFill style={{ opacity: fade }}>
      {/* scrim with a soft glow in the app's colours */}
      <AbsoluteFill style={{ backgroundColor: "#0A0A0F", opacity: 0.94 }} />
      <AbsoluteFill
        style={{
          background:
            "radial-gradient(60% 32% at 30% 30%, rgba(76,175,80,0.20), transparent 70%), radial-gradient(55% 30% at 72% 34%, rgba(254,110,30,0.18), transparent 70%), radial-gradient(70% 34% at 50% 62%, rgba(126,87,194,0.16), transparent 70%)",
        }}
      />

      <div style={{ position: "absolute", top: 440, left: 0, right: 0, display: "flex", flexDirection: "column", alignItems: "center", fontFamily: FONT }}>
        <div
          style={{
            width: 248,
            height: 248,
            borderRadius: 56,
            overflow: "hidden",
            backgroundColor: "#fff",
            boxShadow: "0 30px 80px rgba(0,0,0,0.55), 0 0 0 1px rgba(255,255,255,0.08)",
            transform: `scale(${0.7 + 0.3 * icon})`,
            opacity: icon,
          }}
        >
          <Img src={staticFile("app-icon.png")} style={{ width: "100%", height: "100%" }} />
        </div>

        <div style={{ marginTop: 48, color: "#fff", fontWeight: 800, fontSize: 96, letterSpacing: -3, lineHeight: 1, ...rise(5) }}>The Nile</div>
        <div style={{ marginTop: 22, color: "rgba(255,255,255,0.72)", fontWeight: 500, fontSize: 42, letterSpacing: -0.5, ...rise(8) }}>
          Hear the full episode, free.
        </div>

        {/* the badge itself is static (no motion of its own), with clear space around it */}
        <div style={{ marginTop: 76, padding: 38, opacity: interpolate(f, [10, 16], [0, 1], ease) }}>
          {hasBadge ? (
            <Img src={staticFile("app-store-badge.svg")} style={{ height: 150, width: "auto", display: "block" }} />
          ) : (
            <div style={{ color: "#fff", fontWeight: 700, fontSize: 44 }}>Free on the App Store</div>
          )}
        </div>

        <div style={{ marginTop: 6, display: "flex", alignItems: "center", gap: 22, ...rise(16) }}>
          <div style={{ width: 70, height: 2, backgroundColor: "rgba(255,255,255,0.25)" }} />
          <div style={{ color: "rgba(255,255,255,0.88)", fontWeight: 600, fontSize: 38, letterSpacing: 1 }}>thenileapp.com</div>
          <div style={{ width: 70, height: 2, backgroundColor: "rgba(255,255,255,0.25)" }} />
        </div>
      </div>

      {hasBadge ? (
        <div style={{ position: "absolute", left: 120, right: 120, bottom: 300, textAlign: "center", fontFamily: FONT, fontSize: 20, lineHeight: 1.4, color: "rgba(255,255,255,0.45)" }}>
          Apple and the Apple logo are trademarks of Apple Inc., registered in the U.S. and other countries. App Store is a service mark of Apple Inc.
        </div>
      ) : null}
    </AbsoluteFill>
  );
};
