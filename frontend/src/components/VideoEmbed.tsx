import { useEffect, useState, type ReactNode } from "react";
import { useEmbedPlayer } from "../lib/embedPlayers";
import { youTubeId, youTubeStart, isGifUrl, hasYouTubeConsent, grantYouTubeConsent, YT_CONSENT_EVENT, newVideoId, startVideo, showFullScreen, leaveFullScreen, useVideoStack, type VideoAttrs } from "../lib/videoEmbed";

const YT_ALLOW = "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen";
/** The player's address: from the link's own start time (?t=, &start= or #t=) when it has one. */
const yt = (id: string, autoplay: boolean, start: number) => `https://www.youtube-nocookie.com/embed/${id}?rel=0&enablejsapi=1${autoplay ? "&autoplay=1" : ""}${start > 0 ? `&start=${start}` : ""}`; // enablejsapi: lets the one-at-a-time rule pause it

/**
 * A video in an article or a chat: a YouTube link (behind a cookie consent), an uploaded video file, or a GIF.
 * Inline, it sits at the chosen width of the column and plays there. With `expand`, it shows a still until it is
 * played; then it fills the screen over a dimmed backdrop. Closing the full screen (a click outside, Escape or ×)
 * leaves the player running in its place. Two players run at once: a third one returns the oldest to its still.
 */
export function VideoEmbed({ src, attrs }: { src: string; attrs: VideoAttrs }) {
  const ytId = youTubeId(src);
  const ytStart = ytId ? youTubeStart(src) : 0;
  const gif = !ytId && isGifUrl(src);
  const [consented, setConsented] = useState<boolean>(hasYouTubeConsent);
  // another embed on the page was accepted: this one stops asking too
  useEffect(() => {
    const on = () => setConsented(true);
    window.addEventListener(YT_CONSENT_EVENT, on);
    return () => window.removeEventListener(YT_CONSENT_EVENT, on);
  }, []);
  const [asking, setAsking] = useState(false);
  const [id] = useState(newVideoId);
  const [frame, setFrame] = useState<HTMLIFrameElement | null>(null);
  useEmbedPlayer(ytId ? frame : null, "youtube");
  const { live, full } = useVideoStack();
  const running = attrs.expand && live.includes(id);
  const isFull = attrs.expand && full === id;

  useEffect(() => {
    if (!isFull) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") leaveFullScreen();
    };
    document.addEventListener("keydown", onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [isFull]);

  const accept = () => {
    grantYouTubeConsent();
    setConsented(true);
    setAsking(false);
    if (attrs.expand) showFullScreen(id);
  };
  // In expand mode the first press takes the still to a full screen; a player that is already running is only shown in its place.
  const requestPlay = () => {
    if (ytId && !consented) return setAsking(true);
    showFullScreen(id);
  };

  const consentCard = (
    <div className="vx-consent" role="dialog" aria-label="YouTube cookies">
      <p>
        This video is hosted by YouTube. Playing it loads YouTube's player, which may set cookies on this device.{" "}
        <a href="https://policies.google.com/privacy" target="_blank" rel="noreferrer">
          YouTube's privacy policy
        </a>
      </p>
      <div className="vx-consent-actions">
        <button type="button" className="btn" onClick={accept}>
          Accept cookies and play
        </button>
        <button type="button" className="btn" onClick={() => setAsking(false)}>
          Not now
        </button>
      </div>
    </div>
  );

  // The player itself. Its element is the same in the article and on the full screen, so it keeps playing when the view changes.
  const player = ytId ? (
    <iframe ref={setFrame} className={isFull ? "vx-yt-big" : "vx-yt"} src={yt(ytId, attrs.expand, ytStart)} title="YouTube video" allow={YT_ALLOW} allowFullScreen loading={attrs.expand ? undefined : "lazy"} />
  ) : gif ? (
    <img className={isFull ? "vx-media vx-media-big" : "vx-media"} src={src} alt="" loading="lazy" />
  ) : (
    <video className={isFull ? "vx-media vx-media-big" : "vx-media"} controls preload={attrs.expand ? "auto" : "metadata"} playsInline autoPlay={attrs.expand} src={src} />
  );

  let body: ReactNode;
  if (!attrs.expand) {
    if (ytId) {
      body = consented ? (
        player
      ) : (
        <>
          <img className="vx-media" src={`https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`} alt="" loading="lazy" />
          {consentCard}
        </>
      );
    } else {
      body = gif ? <img className="vx-media" src={src} alt="" loading="lazy" /> : <video className="vx-media" controls preload="metadata" playsInline src={src} />;
    }
  } else if (running) {
    body = (
      <>
        {player}
        {isFull ? (
          <button type="button" className="vx-close" onClick={leaveFullScreen} aria-label="Close the full screen video">×</button>
        ) : (
          <button type="button" className="vx-expand" onClick={() => showFullScreen(id)} aria-label="Play full screen">⤢</button>
        )}
        {isFull && <span className="vx-hint">Click outside the video to close it. It keeps playing.</span>}
      </>
    );
  } else {
    const still = ytId ? `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg` : null;
    body = (
      <>
        <button type="button" className="vx-preview" onClick={requestPlay} aria-label="Play full screen">
          {still ? (
            <img src={still} alt="" loading="lazy" />
          ) : gif ? (
            <img src={src} alt="" loading="lazy" />
          ) : (
            <video src={src} preload="metadata" muted playsInline tabIndex={-1} />
          )}
          <span className="vx-play" aria-hidden="true">
            ▶
          </span>
        </button>
        {asking && consentCard}
      </>
    );
  }

  return (
    <div
      className={`vx-embed${isFull ? " vx-full" : ""}`}
      style={isFull ? undefined : { width: `${attrs.width}%` }}
      data-nocite=""
      onClick={isFull ? (e) => { if (e.target === e.currentTarget) leaveFullScreen(); } : undefined}
    >
      {isFull && <div className="vx-backdrop" aria-hidden="true" onClick={leaveFullScreen} />}
      {body}
    </div>
  );
}
