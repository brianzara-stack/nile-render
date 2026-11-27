import { staticFile } from "remotion";

export type Word = { text: string; start: number; end: number; speaker?: string };

/** Everything one clip video needs. Built by scripts/clip-robot.mjs. */
export type SpeechData = {
  speaker: string;
  /** Small line above the title, e.g. "Gedale Fenster · Podcast". */
  source: string;
  kicker?: string;
  title?: string;
  /** Audio: a file in public/ or an absolute URL. */
  audioSrc?: string;
  footer?: string;
  accent?: string;
  /** Speaker name -> headshot (file in public/ or URL). */
  avatars?: Record<string, string>;
  words: Word[];
  /** Caption lines: each is a list of indexes into `words`. */
  phrases: number[][];
  /** Loudness per 1/30 s of audio, 0–1. Drives meters, reels and glows. */
  env: number[];
  audioSeconds: number;
};

export const LEAD_SECONDS = 0.1; // voice starts almost immediately: viewers decide in the first second
export const OUTRO_SECONDS = 3.6; // time on the get-the-app end card
export const FPS = 30;

/** Resolve a public/ path or pass an absolute URL through untouched. */
export const asset = (src: string) => (/^(https?:|file:|data:)/.test(src) ? src : staticFile(src));
