import { parseVideoAttrs, youTubeId } from "../lib/videoEmbed";
import { VideoEmbed } from "./VideoEmbed";
import "./article-blocks.css";

const isAddress = (u: string): boolean => /^(https:\/\/\S+|\/uploads\/\S+)$/i.test(u);
const hostOf = (u: string): string => {
  try { return new URL(u, "https://exomusica.com").hostname.replace(/^www\./, ""); } catch { return ""; }
};

/**
 * @embed(url) in an article. A YouTube video plays in place (through the site's usual video embed, so the two-live-videos rule still holds).
 * A picture, video or audio file (on this site or a direct link) plays in place. Any other web address is a card that opens it in a new tab,
 * so nothing from another site loads until someone chooses to open it. The {hide=mobile} or {hide=desktop} part is handled by the article.
 */
export function ArticleEmbed({ url }: { url: string }) {
  if (!isAddress(url)) return <p className="home-dim">@embed needs a web address (https://...) or a file on this site.</p>;
  if (youTubeId(url)) return <VideoEmbed src={url} attrs={parseVideoAttrs(undefined)} />;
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
