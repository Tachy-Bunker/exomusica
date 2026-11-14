import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { youTubeId, isGifUrl, hasYouTubeConsent, grantYouTubeConsent, openVideoStack, closeVideoStack, useVideoStack, type VideoAttrs } from "../lib/videoEmbed";

const YT_ALLOW = "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen";
const yt = (id: string, autoplay: boolean) => `https://www.youtube-nocookie.com/embed/${id}?rel=0${autoplay ? "&autoplay=1" : ""}`;

/**
 * A video in an article or a chat: a YouTube link (behind a cookie consent), an uploaded video file, or a GIF.
 * Inline, it sits at the chosen width of the column. With `expand`, it shows a still and, when clicked, fills the
 * screen over a dimmed backdrop; clicking the backdrop (or Escape) takes it away again.
 */
export function VideoEmbed({ src, attrs }: { src: string; attrs: VideoAttrs }) {
  const ytId = youTubeId(src);
  const gif = !ytId && isGifUrl(src);
  const [consented, setConsented] = useState<boolean>(hasYouTubeConsent);
  const [asking, setAsking] = useState(false);
  const [openId, setOpenId] = useState<number | null>(null);
  const stack = useVideoStack();
  const live = openId !== null && stack.includes(openId);
  const depth = live ? stack.indexOf(openId) : 0;

  useEffect(() => {
    if (!live) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && openId !== null) {
        closeVideoStack(openId);
        setOpenId(null);
      }
    };
    document.addEventListener("keydown", onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [live, openId]);

  const open = () => {
    setAsking(false);
    setOpenId(openVideoStack());
  };
  const close = () => {
    if (openId !== null) closeVideoStack(openId);
    setOpenId(null);
  };
  const accept = () => {
    grantYouTubeConsent();
    setConsented(true);
    if (attrs.expand) open();
    else setAsking(false);
  };
  const requestPlay = () => (ytId && !consented ? setAsking(true) : open());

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

  let body: ReactNode;
  if (!attrs.expand) {
    if (ytId) {
      body = consented ? (
        <iframe className="vx-yt" src={yt(ytId, false)} title="YouTube video" allow={YT_ALLOW} allowFullScreen loading="lazy" />
      ) : (
        <>
          <img className="vx-media" src={`https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`} alt="" loading="lazy" />
          {consentCard}
        </>
      );
    } else if (gif) {
      body = <img className="vx-media" src={src} alt="" loading="lazy" />;
    } else {
      body = <video className="vx-media" controls preload="metadata" playsInline src={src} />;
    }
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

  const overlay = live
    ? createPortal(
        <div className="vx-overlay" style={{ zIndex: 1000 + depth } as CSSProperties} onClick={close} role="dialog" aria-modal="true" aria-label="Video">
          <div className="vx-frame" onClick={(e) => e.stopPropagation()}>
            {ytId ? (
              <iframe className="vx-yt-big" src={yt(ytId, true)} title="YouTube video" allow={YT_ALLOW} allowFullScreen />
            ) : gif ? (
              <img src={src} alt="" />
            ) : (
              <video src={src} controls autoPlay playsInline />
            )}
          </div>
          <span className="vx-hint">Tap outside to close</span>
        </div>,
        document.body,
      )
    : null;

  return (
    <div className="vx-embed" style={{ width: `${attrs.width}%` }} data-nocite="">
      {body}
      {overlay}
    </div>
  );
}
