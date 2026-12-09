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

/** Where a YouTube link starts, in seconds: ?t=90, ?t=1m30s, &start=90 or #t=90 (any of them, in any order); 0 when it has none. */
export function youTubeStart(url: string): number {
  const m = url.match(/[?&#](?:t|start)=((?:\d+h)?(?:\d+m)?(?:\d+s?)?)(?![\dA-Za-z])/i);
  if (!m || !m[1]) return 0;
  const p = m[1].match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/i);
  if (!p) return 0;
  return Number(p[1] ?? 0) * 3600 + Number(p[2] ?? 0) * 60 + Number(p[3] ?? 0);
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

/** Sent when a visitor accepts YouTube's cookies: every YouTube embed on the page then plays without asking again. */
export const YT_CONSENT_EVENT = "exomusica:yt-consent";

export function grantYouTubeConsent(): void {
  try {
    localStorage.setItem(CONSENT_KEY, "1");
  } catch {
    // storage refused: the video still plays for this visit, the dialog asks again next time
  }
  window.dispatchEvent(new Event(YT_CONSENT_EVENT));
}

// Players that are running (expand-mode embeds). Two at most, oldest first: a video that is started while two are
// running takes the oldest one's place, and that one goes back to its still (its factory state). Closing the full
// screen view does not stop a player: it keeps playing where it sits, so the embed still works behind a newer one.
// One embed at a time can fill the screen.
export interface VideoState { live: number[]; full: number | null }
let state: VideoState = { live: [], full: null };
let seq = 0;
const listeners = new Set<() => void>();
const set = (next: VideoState) => {
  state = next;
  listeners.forEach((f) => f());
};
const subscribe = (f: () => void) => {
  listeners.add(f);
  return () => {
    listeners.delete(f);
  };
};
const getState = () => state;

const MAX_LIVE = 2;

function startedIn(s: VideoState, id: number): VideoState {
  if (s.live.includes(id)) return s;
  const live = [...s.live, id];
  const dropped = live.length > MAX_LIVE ? live[0] : null;
  const kept = live.slice(-MAX_LIVE);
  return { live: kept, full: s.full === dropped ? null : s.full };
}

/** A new id for an embed (one per embed on the page). */
export const newVideoId = (): number => ++seq;

/** The embed starts playing. */
export function startVideo(id: number): void {
  const next = startedIn(state, id);
  if (next !== state) set(next);
}

/** The embed starts playing and fills the screen (any other full-screen view goes back to its place). */
export function showFullScreen(id: number): void {
  set({ ...startedIn(state, id), full: id });
}

/** Leaves the full-screen view. The player stays where it is. */
export function leaveFullScreen(): void {
  if (state.full !== null) set({ ...state, full: null });
}

export function useVideoStack(): VideoState {
  return useSyncExternalStore(subscribe, getState, getState);
}
