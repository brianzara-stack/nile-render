import React from "react";
import { Img } from "remotion";
import { asset } from "./types";

/**
 * The show's own artwork, big and sharp, for covers that have no AI art
 * (Nov 10, 2026: Gemini out of credit; Brian chose artwork covers over ElevenLabs).
 * Sits on top of the blurred-artwork backdrop the covers already draw.
 */
export const ArtworkHero: React.FC<{ src: string; top: number; size: number }> = ({ src, top, size }) => (
  <div style={{ position: "absolute", top, left: 0, right: 0, display: "flex", justifyContent: "center" }}>
    <div
      style={{
        width: size,
        height: size,
        borderRadius: Math.round(size * 0.06),
        overflow: "hidden",
        boxShadow: "0 40px 100px rgba(0,0,0,0.6), 0 0 0 2px rgba(255,255,255,0.18)",
      }}
    >
      <Img src={asset(src)} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
    </div>
  </div>
);
