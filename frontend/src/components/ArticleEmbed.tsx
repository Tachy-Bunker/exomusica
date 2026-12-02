import { useState } from "react";
import { useEmbedPlayer, type EmbedProvider } from "../lib/embedPlayers";
import { parseVideoAttrs, youTubeId } from "../lib/videoEmbed";
import { VideoEmbed } from "./VideoEmbed";
import "./article-blocks.css";

const isAddress = (u: string): boolean => /^(https:\/\/\S+|\/uploads\/\S+)$/i.test(u);
const hostOf = (u: string): string => {
  try { return new URL(u, "https://exomusica.com").hostname.replace(/^www\./, ""); } catch { return ""; }
};

/** The player address for a link from one of the providers we play in place, or null for any other link. */
export function providerPlayer(url: string): { provider: EmbedProvider; name: string; src: string; height: number } | null {
  const vimeo = url.match(/^https:\/\/(?:www\.|player\.)?vimeo\.com\/(?:video\/)?(\d+)(?:[/?#]|$)/i);
  if (vimeo) return { provider: "vimeo", name: "Vimeo", src: `https://player.vimeo.com/video/${vimeo[1]}?api=1&dnt=1`, height: 360 };
  try {
    const u = new URL(url);
    if (/(^|\.)soundcloud\.com$/i.test(u.hostname) && u.pathname.split("/").filter(Boolean).length >= 2) {
      return { provider: "soundcloud", name: "SoundCloud", src: `https://w.soundcloud.com/player/?url=${encodeURIComponent(url)}&visual=false&enable_api=true`, height: 166 };
    }
  } catch { /* not a URL */ }
  return null;
}

/**
 * A player from another site (Vimeo, SoundCloud). Nothing is loaded from them until the reader presses the button: their player is
 * then shown in place, and it takes part in the one-at-a-time rule (starting it pauses the other players, and vice versa).
 */
function ProviderFrame({ provider, name, src, height, title }: { provider: EmbedProvider; name: string; src: string; height: number; title: string }) {
  const [open, setOpen] = useState(false);
  const [frame, setFrame] = useState<HTMLIFrameElement | null>(null);
  useEmbedPlayer(open ? frame : null, provider);
  if (!open) {
    return (
      <div className="md-embed-consent" data-provider={provider}>
        <p>This plays from {name}. Loading it sends your address to {name}, which may set cookies on this device.</p>
        <button type="button" className="btn" onClick={() => setOpen(true)}>Load the {name} player</button>
      </div>
    );
  }
  return <iframe ref={setFrame} className="md-embed-frame" src={src} title={title} width="100%" height={height} allow="autoplay; encrypted-media; picture-in-picture; fullscreen" loading="lazy" referrerPolicy="strict-origin-when-cross-origin" />;
}

/**
 * @embed(url) in an article. A YouTube video plays in place (through the site's usual video embed, so the two-live-videos rule holds).
 * Vimeo and SoundCloud links play in place behind a button (see ProviderFrame). A picture, video or audio file (on this site or a direct
 * link) plays in place too. Any other web address is a card that opens it in a new tab, so nothing from another site loads until someone
 * chooses to open it. The {hide=mobile} or {hide=desktop} part is handled by the article.
 */
export function ArticleEmbed({ url }: { url: string }) {
  if (!isAddress(url)) return <p className="home-dim">@embed needs a web address (https://...) or a file on this site.</p>;
  if (youTubeId(url)) return <VideoEmbed src={url} attrs={parseVideoAttrs(undefined)} />;
  const player = providerPlayer(url);
  if (player) return <ProviderFrame provider={player.provider} name={player.name} src={player.src} height={player.height} title={`${player.name} player`} />;
  const bare = url.split(/[?#]/)[0];
  if (/\.(png|jpe?g|gif|webp|avif)$/i.test(bare)) return <img className="md-embed-picture" src={url} alt="" loading="lazy" decoding="async" />;
  if (/\.(mp4|m4v|webm|mov|ogv)$/i.test(bare)) return <video className="md-embed-media" src={url} controls preload="none" />;
  if (/\.(mp3|m4a|ogg|oga|wav|flac|opus)$/i.test(bare)) return <audio className="md-embed-audio" src={url} controls preload="none" />;
  return (
    <a className="md-link-card" href={url} target="_blank" rel="noopener noreferrer">
      <b>{hostOf(url) || url}</b>
      <span>{decodeURIComponent(bare.split("/").pop() || "") || url}</span>
      <small>Opens in a new tab</small>
    </a>
  );
}
