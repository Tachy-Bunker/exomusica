import { useSyncExternalStore } from "react";

/** Attributes written after a video line: @video(url){w=60% expand}. Width is a percentage of the article column. */
export interface VideoAttrs {
  width: number;
  expand: boolean;
}

export function parseVideoAttrs(raw: string | undefined): VideoAttrs {
  const out: VideoAttrs = { width: 100, expand: false };
  for (const part of (raw ?? "").split(/[\s,]+/)) {
    if (part.toLowerCase() === "expand") {
      out.expand = true;
      continue;
    }
    const m = part.match(/^(?:w|width)=(\d+(?:\.\d+)?)%?$/i);
    if (m) out.width = Math.max(10, Math.min(100, Math.round(Number(m[1]))));
  }
  return out;
}

/** The video id of a youtube.com or youtu.be link (watch, shorts, embed, short links); null for anything else. */
export function youTubeId(url: string): string | null {
  const m = url.match(/^https?:\/\/(?:(?:www|m)\.)?(?:youtube\.com\/(?:watch\?(?:[^#]*&)?v=|shorts\/|embed\/)|youtu\.be\/)([A-Za-z0-9_-]{6,20})(?![A-Za-z0-9_-])/);
  return m ? m[1] : null;
}

export const isGifUrl = (url: string) => /\.gif(?:[?#]|$)/i.test(url);

const CONSENT_KEY = "exomusica_youtube_consent_v1";

/** Whether this browser already accepted YouTube's cookies. A convenience only: without storage the dialog just shows again. */
export function hasYouTubeConsent(): boolean {
  try {
    return localStorage.getItem(CONSENT_KEY) === "1";
  } catch {
    return false;
  }
}

export function grantYouTubeConsent(): void {
  try {
    localStorage.setItem(CONSENT_KEY, "1");
  } catch {
    // storage refused: the video still plays for this visit, the dialog asks again next time
  }
}

// Expanded videos, newest last. Two at most: opening a third drops the oldest, and closing the top one
// reveals the one beneath it with its playback position intact.
let expanded: number[] = [];
let seq = 0;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((f) => f());
const subscribe = (f: () => void) => {
  listeners.add(f);
  return () => {
    listeners.delete(f);
  };
};
const getExpanded = () => expanded;

export function openVideoStack(): number {
  const id = ++seq;
  expanded = [...expanded, id].slice(-2);
  emit();
  return id;
}

export function closeVideoStack(id: number): void {
  if (!expanded.includes(id)) return;
  expanded = expanded.filter((x) => x !== id);
  emit();
}

export function useVideoStack(): number[] {
  return useSyncExternalStore(subscribe, getExpanded, getExpanded);
}
