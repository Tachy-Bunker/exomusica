import { useSiteEffectsStore } from "./siteEffectsStore";

// One place that knows what is playing. Every player on the site reports when it starts: the main player, a clip, a native
// <audio> or <video> (chats, articles), and players inside frames (YouTube, Vimeo, SoundCloud). Each registered player says how
// to pause itself. With "Only one audio/video plays at a time" on in the account, starting one pauses every other.

const players = new Map<string, () => void>();

/** Registers a player that can be paused. Returns the function that unregisters it. */
export function registerPlayer(id: string, pause: () => void): () => void {
  players.set(id, pause);
  return () => { if (players.get(id) === pause) players.delete(id); };
}

/** Call the moment something starts. `except` is the element that started (a native one), so it is not paused. */
export function announcePlaying(id: string, except: Element | null = null): void {
  if (!useSiteEffectsStore.getState().exclusiveMediaPlayback) return;
  for (const [other, pause] of [...players]) {
    if (other === id) continue;
    try { pause(); } catch { /* a player that cannot be paused is left as it is */ }
  }
  document.querySelectorAll<HTMLMediaElement>("audio, video").forEach((el) => {
    if (el !== except && !el.paused) el.pause();
  });
}

const scripts = new Map<string, Promise<void>>();
/** Loads a vendor's script once (only when a reader starts that player). */
export function loadScriptOnce(src: string): Promise<void> {
  let p = scripts.get(src);
  if (!p) {
    p = new Promise<void>((resolve, reject) => {
      const s = document.createElement("script");
      s.src = src;
      s.async = true;
      s.onload = () => resolve();
      s.onerror = () => { scripts.delete(src); reject(new Error(`could not load ${src}`)); };
      document.head.appendChild(s);
    });
    scripts.set(src, p);
  }
  return p;
}
