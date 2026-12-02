import { useEffect, useId } from "react";
import { announcePlaying, loadScriptOnce, registerPlayer } from "./mediaPlayback";

// Players inside frames on other sites. Each one reports when it starts playing, and can be paused, through the vendor's own
// interface: YouTube's embed messages (the player must be loaded with enablejsapi=1), Vimeo's Player SDK and SoundCloud's Widget API.
// Nothing is loaded from a vendor until a reader starts that player (the article shows a button first).

export type EmbedProvider = "youtube" | "vimeo" | "soundcloud";

const YT_ORIGIN = /^https:\/\/(www\.)?youtube(-nocookie)?\.com$/;

function parseMessage(data: unknown): Record<string, unknown> | null {
  if (typeof data === "string") { try { const v = JSON.parse(data); return v && typeof v === "object" ? v as Record<string, unknown> : null; } catch { return null; } }
  return data && typeof data === "object" ? data as Record<string, unknown> : null;
}

/** Makes an iframe's player part of the one-at-a-time rule: it announces when it starts, and it is paused when another starts. */
export function useEmbedPlayer(frame: HTMLIFrameElement | null, provider: EmbedProvider): void {
  const id = useId();
  useEffect(() => {
    if (!frame) return;
    let alive = true;
    let unregister: (() => void) | null = null;
    let cleanupListeners = () => {};

    if (provider === "youtube") {
      const post = (msg: Record<string, unknown>) => frame.contentWindow?.postMessage(JSON.stringify(msg), "*");
      let lastState = -1;
      const onMessage = (e: MessageEvent) => {
        if (e.source !== frame.contentWindow || !YT_ORIGIN.test(e.origin)) return;
        const m = parseMessage(e.data);
        const state = (m?.info as { playerState?: number } | undefined)?.playerState;
        if (m?.event !== "infoDelivery" || typeof state !== "number") return;
        if (state === 1 && lastState !== 1) announcePlaying(id, null);
        lastState = state;
      };
      const listen = () => post({ event: "listening" });
      window.addEventListener("message", onMessage);
      frame.addEventListener("load", listen);
      listen();
      unregister = registerPlayer(id, () => post({ event: "command", func: "pauseVideo", args: "" }));
      cleanupListeners = () => { window.removeEventListener("message", onMessage); frame.removeEventListener("load", listen); };
    }

    if (provider === "vimeo") {
      type VimeoPlayer = { on: (event: string, cb: () => void) => void; pause: () => Promise<unknown> };
      type VimeoCtor = new (el: HTMLIFrameElement) => VimeoPlayer;
      loadScriptOnce("https://player.vimeo.com/api/player.js").then(() => {
        const Ctor = (window as unknown as { Vimeo?: { Player?: VimeoCtor } }).Vimeo?.Player;
        if (!alive || !Ctor) return;
        const player = new Ctor(frame);
        player.on("play", () => announcePlaying(id, null));
        unregister = registerPlayer(id, () => { void player.pause().catch(() => {}); });
      }).catch(() => {});
    }

    if (provider === "soundcloud") {
      type SCWidget = { bind: (event: string, cb: () => void) => void; pause: () => void };
      type SCApi = { Widget: ((el: HTMLIFrameElement) => SCWidget) & { Events: { PLAY: string } } };
      loadScriptOnce("https://w.soundcloud.com/player/api.js").then(() => {
        const SC = (window as unknown as { SC?: SCApi }).SC;
        if (!alive || !SC) return;
        const widget = SC.Widget(frame);
        widget.bind(SC.Widget.Events.PLAY, () => announcePlaying(id, null));
        unregister = registerPlayer(id, () => widget.pause());
      }).catch(() => {});
    }

    return () => { alive = false; cleanupListeners(); unregister?.(); };
  }, [frame, provider, id]);
}
