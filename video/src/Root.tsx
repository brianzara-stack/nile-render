import React from "react";
import { Composition, staticFile } from "remotion";
import { loadFont } from "@remotion/fonts";
import { NileCard } from "./NileCard";
import { NileCover } from "./NileCover";
import { PosterClip, PosterCover } from "./NilePoster";
import { RealClip, RealCover } from "./NileReal";
import { EmojiClip, EmojiCover, ScriptClip, ScriptCover, introSeconds } from "./NileFormats";
import type { SceneId } from "./Scenes";
import { FPS, LEAD_SECONDS, OUTRO_SECONDS, type SpeechData } from "./types";
import sample from "./sample-props.json";

for (const w of ["500", "700", "800", "900"]) {
  loadFont({ family: "Inter", url: staticFile(`fonts/inter-latin-${w}-normal.woff2`), weight: w });
}

loadFont({ family: "Bebas Neue", url: staticFile("fonts/bebas-neue-latin-400-normal.woff2"), weight: "400" });
for (const w of ["600", "700"]) {
  loadFont({ family: "Oswald", url: staticFile(`fonts/oswald-latin-${w}-normal.woff2`), weight: w });
}

loadFont({ family: "Fraunces", url: staticFile("fonts/fraunces-700.ttf"), weight: "700" });

type Props = { data: SpeechData; scene: SceneId };

/**
 * One composition, driven entirely by props. The robot renders it with
 * `--props=<job>.json`; duration follows the clip's audio length.
 */
export const RemotionRoot: React.FC = () => (
  <>
  <Composition
    id="NileClip"
    component={NileCard as unknown as React.FC<Props>}
    fps={FPS}
    width={1080}
    height={1920}
    durationInFrames={300}
    defaultProps={sample as unknown as Props}
    calculateMetadata={({ props }) => ({
      durationInFrames: Math.round((LEAD_SECONDS + props.data.audioSeconds + OUTRO_SECONDS) * FPS),
    })}
  />
  {/* TikTok cover image for the same clip: one still frame. */}
  <Composition
    id="NileCover"
    component={NileCover as unknown as React.FC<Props>}
    fps={FPS}
    width={1080}
    height={1920}
    durationInFrames={1}
    defaultProps={sample as unknown as Props}
  />
  {/* Format B (A/B test): cinematic poster video and its cover. */}
  <Composition
    id="PosterClip"
    component={PosterClip as unknown as React.FC<Props>}
    fps={FPS}
    width={1080}
    height={1920}
    durationInFrames={300}
    defaultProps={sample as unknown as Props}
    calculateMetadata={({ props }) => ({
      durationInFrames: Math.round((LEAD_SECONDS + props.data.audioSeconds + OUTRO_SECONDS) * FPS),
    })}
  />
  <Composition
    id="PosterCover"
    component={PosterCover as unknown as React.FC<Props>}
    fps={FPS}
    width={1080}
    height={1920}
    durationInFrames={1}
    defaultProps={sample as unknown as Props}
  />
  {/* Format C: Particle-style read-along script. */}
  <Composition
    id="ScriptClip"
    component={ScriptClip as unknown as React.FC<Props>}
    fps={FPS}
    width={1080}
    height={1920}
    durationInFrames={300}
    defaultProps={sample as unknown as Props}
    calculateMetadata={({ props }) => ({
      durationInFrames: Math.round((LEAD_SECONDS + introSeconds(props.data as never) + props.data.audioSeconds + OUTRO_SECONDS) * FPS),
    })}
  />
  <Composition
    id="ScriptCover"
    component={ScriptCover as unknown as React.FC<Props>}
    fps={FPS}
    width={1080}
    height={1920}
    durationInFrames={1}
    defaultProps={sample as unknown as Props}
  />
  {/* Format D: short captions with emoji pops. */}
  <Composition
    id="EmojiClip"
    component={EmojiClip as unknown as React.FC<Props>}
    fps={FPS}
    width={1080}
    height={1920}
    durationInFrames={300}
    defaultProps={sample as unknown as Props}
    calculateMetadata={({ props }) => ({
      durationInFrames: Math.round((LEAD_SECONDS + props.data.audioSeconds + OUTRO_SECONDS) * FPS),
    })}
  />
  <Composition
    id="EmojiCover"
    component={EmojiCover as unknown as React.FC<Props>}
    fps={FPS}
    width={1080}
    height={1920}
    durationInFrames={1}
    defaultProps={sample as unknown as Props}
  />
  {/* Format V: the show's real footage. */}
  <Composition
    id="RealClip"
    component={RealClip as unknown as React.FC<Props>}
    fps={FPS}
    width={1080}
    height={1920}
    durationInFrames={300}
    defaultProps={sample as unknown as Props}
    calculateMetadata={({ props }) => ({
      durationInFrames: Math.round((LEAD_SECONDS + props.data.audioSeconds + OUTRO_SECONDS) * FPS),
    })}
  />
  <Composition
    id="RealCover"
    component={RealCover as unknown as React.FC<Props>}
    fps={FPS}
    width={1080}
    height={1920}
    durationInFrames={1}
    defaultProps={sample as unknown as Props}
  />
  </>
);
