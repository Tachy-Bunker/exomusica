import { MentionGlance } from "../components/MentionGlance";
import { useState, type ReactNode } from "react";
import { useEmojiStore } from "./emojiStore";
import { entityOfPath } from "./chatEntities";
import { EntityChip } from "../components/EntityChip";
import { parseBlocks, isAudioUrl, isLocalImage } from "./messageBlocks";
import { VideoEmbed } from "../components/VideoEmbed";
import { youTubeId } from "./videoEmbed";
import { isLinkable, linkAttrs } from "./linkSchemes";
import { glossNodes } from "../components/GlossRef";

function Spoiler({ children }: { children: ReactNode }) {
  const [revealed, setRevealed] = useState(false);
  return (
    <span
      onClick={() => setRevealed(true)}
      style={{
        background: revealed ? "transparent" : "var(--text-dim)",
        color: revealed ? "inherit" : "transparent",
        borderRadius: 3,
        cursor: revealed ? "text" : "pointer",
        padding: "0 2px",
      }}
    >
      {children}
    </span>
  );
}

// Order matters: bold must be tried before italic since both use `*`.
const INLINE_PATTERN =
  /\*\*(.+?)\*\*|\*(.+?)\*|__(.+?)__|~~(.+?)~~|`([^`]+?)`|\|(.+?)\||\[(.+?)\]\(([A-Za-z][A-Za-z0-9+.-]{1,30}:[^\s)]+)\)|<t:(\d+)>|<@&(\d+)>|<@(\d+)>|<#(\d+)>|:([a-z0-9_]+):|((?:(?:https?|mailto|tel|sms|fido|xmpp|geo|magnet|irc|ircs|ftp|ftps|ssh|sip|callto|webcal|matrix|bitcoin|spotify|steam):)[^\s<>()]+)|!\[([^\]]*)\]\(((?:https?:\/\/|\/)[^\s)]+)\)/g;

// NOTE: mentions/channel refs render with the raw id for now - resolving
// them to real names needs a bulk id->name lookup endpoint that doesn't
// exist yet (the current /api/users/:username route is keyed the other
// way). Small, cheap follow-up; not done here.
// Same-origin URLs get a real in-app path back (no leading domain), so the
// caller can navigate() there without a full page reload. Anything else
// returns null, meaning "let the native <a target=_blank> handle it" -
// no onClick at all, so ctrl/cmd/middle-click still work exactly as a
// normal link would.
function internalPathOf(url: string): string | null {
  if (url.startsWith("/") && !url.startsWith("//")) return url;
  try {
    const parsed = new URL(url, window.location.origin);
    if (parsed.origin === window.location.origin) return parsed.pathname + parsed.search + parsed.hash;
  } catch {
    // malformed URL - treat as external, let the browser's own error handling apply
  }
  return null;
}

function renderInline(
  text: string,
  keyPrefix: string,
  onLinkClick?: (path: string) => void,
  mentionCache?: Map<string, { username: string; avatarUrl: string | null }>,
): ReactNode[] {
  const nodes: ReactNode[] = [];
  let lastIndex = 0;
  let i = 0;

  function linkClickHandler(url: string) {
    const internalPath = internalPathOf(url);
    if (!internalPath || !onLinkClick) return undefined; // external - no handler, native new-tab behavior applies
    return (e: React.MouseEvent) => {
      e.preventDefault();
      onLinkClick(internalPath);
    };
  }

  // matchAll (not a manual exec loop) deliberately - it doesn't mutate the
  // shared regex's lastIndex, so recursive calls for nested formatting
  // (e.g. **bold *italic***) can't corrupt the outer loop's position.
  for (const match of text.matchAll(INLINE_PATTERN)) {
    if (match.index === undefined) continue;
    if (match.index > lastIndex) nodes.push(...glossNodes(text.slice(lastIndex, match.index), keyPrefix + '-t' + i));
    const key = `${keyPrefix}-${i++}`;
    const [, bold, italic, underline, strike, code, spoiler, linkText, linkUrl, timestamp, roleId, userId, channelId, emojiName, bareUrl, imgAlt, imgUrl] =
      match;

    if (bold !== undefined) nodes.push(<strong key={key}>{renderInline(bold, key, onLinkClick, mentionCache)}</strong>);
    else if (italic !== undefined) nodes.push(<em key={key}>{renderInline(italic, key, onLinkClick, mentionCache)}</em>);
    else if (underline !== undefined) nodes.push(<u key={key}>{renderInline(underline, key, onLinkClick, mentionCache)}</u>);
    else if (strike !== undefined) nodes.push(<s key={key}>{renderInline(strike, key, onLinkClick, mentionCache)}</s>);
    else if (code !== undefined) nodes.push(<code key={key}>{code}</code>);
    else if (spoiler !== undefined) nodes.push(<Spoiler key={key}>{renderInline(spoiler, key, onLinkClick, mentionCache)}</Spoiler>);
    else if (linkText !== undefined && linkUrl !== undefined && internalPathOf(linkUrl) && entityOfPath(internalPathOf(linkUrl)!))
      nodes.push(<EntityChip key={key} type={entityOfPath(internalPathOf(linkUrl)!)!.type} freq={entityOfPath(internalPathOf(linkUrl)!)!.freq} href={linkUrl} onClick={linkClickHandler(linkUrl)}>{linkText}</EntityChip>);
    else if (linkText !== undefined && linkUrl !== undefined && !isLinkable(linkUrl)) nodes.push(<span key={key}>{linkText}</span>);
    else if (linkText !== undefined && linkUrl !== undefined)
      nodes.push(
        <a key={key} href={linkUrl} {...linkAttrs(linkUrl)} onClick={linkClickHandler(linkUrl)}>
          {linkText}
        </a>,
      );
    else if (timestamp !== undefined)
      nodes.push(
        <span key={key} className="mono">
          {new Date(Number(timestamp) * 1000).toLocaleString()}
        </span>,
      );
    else if (roleId !== undefined)
      nodes.push(
        <span key={key} className="mention">
          @role:{roleId}
        </span>,
      );
    else if (userId !== undefined) {
      const resolved = mentionCache?.get(userId);
      nodes.push(
        resolved ? (
          <MentionGlance key={key} username={resolved.username} onOpen={onLinkClick} />
        ) : (
          <span key={key} className="mention" title="Not yet resolved">
            @{userId}
          </span>
        ),
      );
    }
    else if (channelId !== undefined)
      nodes.push(
        <span key={key} className="mention">
          #{channelId}
        </span>,
      );
    else if (emojiName !== undefined) {
      const known = useEmojiStore.getState().emojis.find((e) => e.name === emojiName);
      nodes.push(
        known ? (
          <img key={key} className="emoji-inline" src={known.imageUrl} alt={`:${emojiName}:`} title={emojiName} />
        ) : (
          match[0]
        ),
      );
    } else if (imgUrl !== undefined) {
      nodes.push(isLocalImage(imgUrl, window.location.origin)
        ? <img key={key} className="msg-img" src={imgUrl} alt={imgAlt ?? ""} loading="lazy" decoding="async" />
        : <a key={key} href={imgUrl} target="_blank" rel="noreferrer noopener" onClick={linkClickHandler(imgUrl)}>{imgAlt || imgUrl}</a>);
    } else if (bareUrl !== undefined && isAudioUrl(bareUrl))
      nodes.push(<audio key={key} className="msg-audio" controls preload="none" src={bareUrl} />);
    else if (bareUrl !== undefined && !isLinkable(bareUrl)) nodes.push(<span key={key}>{bareUrl}</span>);
    else if (bareUrl !== undefined)
      nodes.push(
        <a key={key} href={bareUrl} {...linkAttrs(bareUrl)} onClick={linkClickHandler(bareUrl)}>
          {bareUrl}
        </a>,
      );

    lastIndex = match.index + match[0].length;
  }
  if (lastIndex < text.length) nodes.push(...glossNodes(text.slice(lastIndex), keyPrefix + '-end'));
  return nodes;
}

export function renderMessageContent(
  text: string,
  onLinkClick?: (url: string) => void,
  mentionCache?: Map<string, { username: string; avatarUrl: string | null }>,
): ReactNode {
  const blocks = parseBlocks(text);
  const inl = (t: string, k: string) => renderInline(t, k, onLinkClick, mentionCache);
  // A YouTube link in the message gets its player under the text; the link itself stays visible above it. Two at most per message.
  const videos = [...new Set([...text.matchAll(/https?:\/\/[^\s<>()"']+/g)].map((m) => m[0]).filter((u) => youTubeId(u)))].slice(0, 2);
  return (
    <>
      {blocks.map((b, idx) => {
        switch (b.t) {
          case "code": return <pre key={idx} className="msg-code" data-lang={b.lang || undefined}><code>{b.text}</code></pre>;
          case "hr": return <hr key={idx} className="msg-hr" />;
          case "list": {
            const Tag = b.ordered ? "ol" : "ul";
            return <Tag key={idx} className="msg-list">{b.items.map((it, j) => <li key={j}>{inl(it, `l${idx}-${j}`)}</li>)}</Tag>;
          }
          case "head": {
            const size = b.level === 1 ? "1.3rem" : b.level === 2 ? "1.1rem" : "1rem";
            const H = b.level === 1 ? "h2" : b.level === 2 ? "h3" : "h4";
            return <H key={idx} style={{ margin: "0.3em 0", fontSize: size }}>{inl(b.text, `h${idx}`)}</H>;
          }
          case "small": return <p key={idx} style={{ fontSize: "0.75em", color: "var(--text-dim)", margin: "0.2em 0" }}>{inl(b.text, `s${idx}`)}</p>;
          case "quote": return <blockquote key={idx} style={{ borderLeft: "2px solid var(--border)", margin: "0.2em 0", paddingLeft: "0.6em", color: "var(--text-dim)" }}>{inl(b.text, `q${idx}`)}</blockquote>;
          case "blank": return <br key={idx} />;
          default: return <p key={idx} style={{ margin: "0.2em 0" }}>{inl(b.text, `p${idx}`)}</p>;
        }
      })}
      {videos.map((url) => <VideoEmbed key={`yt-${url}`} src={url} attrs={{ width: 100, expand: false }} />)}
    </>
  );
}
