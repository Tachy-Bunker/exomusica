import { loadDraft, saveDraft } from "../lib/pins";
import { recoveredHeader } from "../lib/recoveredLog";
import { useChatDockStore } from "../lib/chatDockStore";
import { fireJingle } from "../lib/jingleBus";
import { VoiceNoteRecorder, type FinishedVoiceNote } from "../components/VoiceNoteRecorder";
import { uploadChatAttachment, voiceNoteFilename } from "../lib/voiceNoteUpload";
import { Fragment, useEffect, useMemo, useRef, useState, useCallback, useContext, createContext, type ChangeEvent, type ClipboardEvent, type DragEvent, type FormEvent, type MouseEvent as ReactMouseEvent } from "react";
import { Link, useParams, useSearchParams, useNavigate } from "react-router-dom";
import { api } from "../lib/api";
import { useToastStore } from "../lib/toastStore";
import { CHAT_INSERT, LINK_MIME, spliceAt, chatLinkText, dragPayload } from "../lib/chatInsert";
import { entityHits, entityMarkdown, entityTrigger, type EntityTrigger } from "../lib/chatEntities";
import { useIndex } from "../lib/useAtlas";
import { usePocketStore } from "../lib/pocketStore";
import { entitiesInText } from "../lib/dropEntity";
import { useMessageGestures } from "../lib/useMessageGestures";
import { RadialMenu, RADIAL_R, type RadialItem } from "../components/RadialMenu";
import { fitCentre, slotAt } from "../lib/gesture";
import { buzz } from "../lib/haptics";
import { branchHref } from "../lib/branchLinks";
import { TypeGlyph } from "../components/Plate";
import { freqOf, showFreq } from "../lib/atlas";
import { fmtClock, PIN_EVENT, pinsByTarget, usePinStore } from "../lib/voicePins";
import { ChatStrip } from "../components/ChatStrip";
import { CatchUp } from "../components/CatchUp";
import { useComposerKeys } from "../lib/composerKeys";
import { SendKeyMenu } from "../components/SendKeyMenu";
import { ChatTrackCard } from "../components/ChatTrackCard";
import { AnchorPicker } from "../components/AnchorPicker";
import { catchUp, getSeen, setSeen, type Reel } from "../lib/chatStrip";
import { EntityPicker } from "../components/EntityPicker";
import type { Entity } from "../lib/atlas";
import { exportChatHistory } from "../lib/exportChat";
import { ExportIcon } from "../components/Icons";
import { useAuth } from "../lib/auth";
import { renderMessageContent } from "../lib/formatMessage";
import { KindCard } from "../components/MessageCards";
import { hintFor, parseSlash } from "../lib/chatCommands";
import { audible, LEVEL_NOTE, useSquelchStore } from "../lib/squelch";
import { useMentionResolutionStore } from "../lib/mentionResolutionStore";
import { EmojiPicker } from "../components/EmojiPicker";
import { useReactionPalette } from "../lib/reactionPalette";
import { DmButton } from "../components/DmButton";
import { EchoToggle } from "../components/EchoToggle";
import { QuoteToStudy } from "../components/QuoteToStudy";
import { QuickRadial } from "../components/QuickRadial";
import { useRoomName } from "../lib/roomContext";
import { MentionPicker } from "../components/MentionPicker";
import { MessageAttachments } from "../components/AttachmentPreview";
import { SearchBox } from "../components/SearchBox";
import { TopicSwitcher } from "../components/TopicSwitcher";
import { useIsDesktop } from "../lib/useIsDesktop";
import { useEmojiStore, type Emoji } from "../lib/emojiStore";
import type { MessageDTO } from "../lib/types";
import { createPortal } from "react-dom";
import { useDocumentTitle } from "../lib/useDocumentTitle";
import { isTypingTarget } from "../lib/isTypingTarget";
import { usePresenceStore } from "../lib/presenceStore";
import { useCustomFont, type FontInfo } from "../lib/useCustomFont";
import { useSiteEffectsStore } from "../lib/siteEffectsStore";
import { getCurrentSfxVolume } from "../lib/volumeMixerStore";
import { playOneShotSfx } from "../lib/oneShotSfx";
import { useChatHudReveal } from "../lib/useChatHudReveal";
import { useFixedPortalRoot } from "../lib/useFixedPortalRoot";
import { openPopoutChat } from "../lib/chatPipStore";

type ViewMode = "live" | "day" | "search" | "around";

interface ReplyTarget {
  id: number;
  authorUsername: string;
  excerpt: string;
  /** unix seconds of the message replied to, so the banner can say when it was (a reply can reach back months) */
  at?: number;
}

/** The line where the messages you had not seen begin. */
function UnreadRule() {
  return <div className="unread-rule" role="separator" aria-label="Unread messages" data-testid="unread-rule"><span>Unread messages</span></div>;
}

function upsertMessage(list: MessageDTO[], msg: MessageDTO): MessageDTO[] {
  const idx = list.findIndex((m) => m.id === msg.id);
  if (idx === -1) return [...list, msg];
  const copy = [...list];
  copy[idx] = msg;
  return copy;
}

// Consecutive messages from the same author collapse into one visual group
// as long as no gap between them exceeds 5 minutes - a new box starts on
// author change or on a >5 min silence, matching Discord's convention.
const GROUP_GAP_SECONDS = 5 * 60;

function groupMessages(messages: MessageDTO[]): MessageDTO[][] {
  const groups: MessageDTO[][] = [];
  for (const m of messages) {
    const last = groups[groups.length - 1];
    const lastMsg = last?.[last.length - 1];
    if (lastMsg && lastMsg.authorId === m.authorId && m.unixTimestamp - lastMsg.unixTimestamp <= GROUP_GAP_SECONDS) {
      last.push(m);
    } else {
      groups.push([m]);
    }
  }
  return groups;
}

const LinkClickContext = createContext<((url: string) => void) | undefined>(undefined);

function ReactionPills({ message }: { message: MessageDTO }) {
  const emojis = useEmojiStore((s) => s.emojis);
  if (message.reactions.length === 0) return null;
  return (
    <div style={{ display: "flex", gap: "0.3rem", flexWrap: "wrap", marginTop: "0.35rem" }} onClick={(e) => e.stopPropagation()}>
      {message.reactions.map((r) => {
        const known = emojis.find((e) => e.name === r.emojiName);
        return (
          <span key={r.emojiId} className="reaction-pill" title={r.usernames.join(", ")}>
            {known ? <img src={known.imageUrl} alt={r.emojiName} className="emoji-inline" /> : `:${r.emojiName}:`} {r.usernames.length}
          </span>
        );
      })}
    </div>
  );
}

function MessageMenu({
  message,
  onDelete,
  onQuote,
  onCopyLink,
  canModerate,
  openSignal,
}: {
  message: MessageDTO;
  onDelete: (id: number) => void;
  onQuote: (m: MessageDTO) => void;
  onCopyLink: (m: MessageDTO) => void;
  canModerate: boolean;
  /** Goes up by one each time the message is right-clicked: opens this menu. */
  openSignal: number;
}) {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [reacting, setReacting] = useState(false);
  const [anchoring, setAnchoring] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => { if (openSignal) setOpen(true); }, [openSignal]);
  useEffect(() => { if (!open) setAnchoring(false); }, [open]);

  useEffect(() => {
    if (!open) return;
    function handleOutsideClick(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setOpen(false);
        setReacting(false);
      }
    }
    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, [open]);

  async function addReaction(emoji: Emoji) {
    setReacting(false);
    setOpen(false);
    await api(`/api/messages/${message.id}/reactions`, { method: "POST", body: JSON.stringify({ emojiId: emoji.id }) });
    // No local optimistic update needed - the live channel is subscribed to
    // message.update events, which this reaction triggers server-side.
  }

  return (
    <div className="message-menu" ref={menuRef} onClick={(e) => e.stopPropagation()}>
      <button className="btn message-menu-trigger" onClick={() => setOpen((v) => !v)} title="Message menu" aria-label="Message menu" aria-expanded={open}>
        ☰
      </button>
      {open && (
        <div className="message-menu-dropdown">
          {user && (
            <div style={{ position: "relative" }}>
              <button className="btn" style={{ width: "100%", textAlign: "left" }} onClick={() => setReacting((v) => !v)}>
                React
              </button>
              {reacting && <EmojiPicker branchFirst onSelect={addReaction} />}
            </div>
          )}
          <QuoteToStudy message={message} root={menuRef.current} onDone={() => setOpen(false)} />
          {user && (
            <button
              className="btn"
              style={{ width: "100%", textAlign: "left" }}
              onClick={() => {
                setOpen(false);
                onQuote(message);
              }}
            >
              Reply
            </button>
          )}
          <button
            className="btn"
            style={{ width: "100%", textAlign: "left" }}
            onClick={() => {
              setOpen(false);
              onCopyLink(message);
            }}
          >
            Copy message URL
          </button>
          {user && <small style={{ display: "block", padding: "0.2rem 0.4rem", color: "var(--text-dim)" }}>Tip: rest on a message and press A for quick actions</small>}
          {user?.isAdmin && !message.isDeleted && (
            anchoring ? (
              <AnchorPicker messageId={message.id} onDone={() => setOpen(false)} />
            ) : (
              <button className="btn" style={{ width: "100%", textAlign: "left" }} onClick={() => setAnchoring(true)}>
                Pin to an album…
              </button>
            )
          )}
          {user?.isAdmin && !message.isDeleted && (!message.kind || message.kind === "text") && (
            <EchoToggle messageId={message.id} onDone={() => setOpen(false)} />
          )}
          {canModerate && (
            <button
              className="btn btn-danger"
              style={{ width: "100%", textAlign: "left" }}
              onClick={() => {
                setOpen(false);
                onDelete(message.id);
              }}
            >
              Delete
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function MessageBody({
  message,
  onDelete,
  onQuote,
  onCopyLink,
}: {
  message: MessageDTO;
  onDelete: (id: number) => void;
  onQuote: (m: MessageDTO) => void;
  onCopyLink: (m: MessageDTO) => void;
}) {
  const { user } = useAuth();
  const [menuSignal, setMenuSignal] = useState(0);
  const canModerate = !!user && (user.id === message.authorId || user.isAdmin);
  const mentionCache = useMentionResolutionStore((s) => s.cache);
  const resolveMentions = useMentionResolutionStore((s) => s.resolve);

  useEffect(() => {
    const ids = [...message.contentRaw.matchAll(/<@(\d+)>/g)].map((m) => m[1]);
    if (ids.length > 0) resolveMentions(ids);
  }, [message.contentRaw, resolveMentions]);

  // Phone gestures (touch only): hold for a fan of actions, swipe right to put what the message links to in the pocket.
  const coarse = typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;
  const emojis = useEmojiStore((s) => s.emojis);
  const [fan, setFan] = useState<{ x: number; y: number; sel: number; react: boolean } | null>(null);
  const links = useMemo(() => entitiesInText(message.contentRaw, window.location.origin), [message.contentRaw]);
  const pocketIt = useCallback(() => {
    if (links.length === 0) { useToastStore.getState().showToast("Nothing to pocket in this message"); return; }
    links.forEach((e) => usePocketStore.getState().add(e));
    useToastStore.getState().showToast(links.length === 1 ? `${links[0].title} is in your pocket` : `${links.length} things are in your pocket`);
  }, [links]);
  const fanItems = useMemo<RadialItem[]>(() => {
    if (fan?.react) return emojis.slice(0, 6).map((e) => ({ id: `e${e.id}`, label: e.name, glyph: <img src={e.imageUrl} alt="" width={24} height={24} /> }));
    const l: RadialItem[] = [];
    if (user) { l.push({ id: "reply", label: "Reply", glyph: "↩" }); if (emojis.length) l.push({ id: "react", label: "React", glyph: "☺" }); }
    l.push({ id: "link", label: "Copy message URL", glyph: "🔗" }, { id: "text", label: "Copy text", glyph: "⧉" });
    if (links.length) l.push({ id: "pocket", label: "Pocket", glyph: "◧" });
    if (canModerate) l.push({ id: "delete", label: "Delete", glyph: "🗑", danger: true });
    return l;
  }, [fan?.react, emojis, user, links.length, canModerate]);
  const centre = fan ? fitCentre(fan.x, fan.y, RADIAL_R + 34, window.innerWidth, window.innerHeight) : null;
  function choose(it: RadialItem) {
    if (it.id === "react") { setFan((f) => (f ? { ...f, react: true, sel: -1 } : f)); return; }
    setFan(null);
    if (it.id === "reply") onQuote(message);
    else if (it.id === "link") onCopyLink(message);
    else if (it.id === "text") void navigator.clipboard?.writeText(message.contentRaw).then(() => useToastStore.getState().showToast("Copied"));
    else if (it.id === "pocket") pocketIt();
    else if (it.id === "delete") onDelete(message.id);
    else if (it.id.startsWith("e")) void api(`/api/messages/${message.id}/reactions`, { method: "POST", body: JSON.stringify({ emojiId: Number(it.id.slice(1)) }) });
    buzz("tick");
  }
  const fanItemsRef = useRef(fanItems); fanItemsRef.current = fanItems;
  const fanRef = useRef(fan); fanRef.current = fan;
  const gestures = useMessageGestures({
    enabled: coarse && !message.isDeleted,
    onHold: (x, y) => setFan({ x, y, sel: -1, react: false }),
    onHoldMove: (dx, dy) => setFan((f) => { if (!f) return f; const c = fitCentre(f.x, f.y, RADIAL_R + 34, window.innerWidth, window.innerHeight); const sel = slotAt(f.x + dx - c.x, f.y + dy - c.y, fanItemsRef.current.length, RADIAL_R); if (sel !== f.sel && sel >= 0) buzz("tick"); return sel === f.sel ? f : { ...f, sel }; }),
    onHoldEnd: () => { const f = fanRef.current; const it = f && f.sel >= 0 ? fanItemsRef.current[f.sel] : null; if (it) choose(it); },
    onSwipeRight: () => { if (user) onQuote(message); }, // a swipe to the right answers the message; the fan keeps pocket
  });
  // Right-click with a mouse opens the message menu (where "Copy message URL" is). Touch keeps the hold fan.
  function onRightClick(e: ReactMouseEvent) {
    gestures.onContextMenu(e);
    if (coarse || e.defaultPrevented || message.isDeleted) return;
    if ((e.target as Element).closest("a,button,input,textarea,audio,video,img,pre,code")) return;
    e.preventDefault();
    setMenuSignal((n) => n + 1);
  }

  if (message.isDeleted) {
    return <em style={{ color: "var(--text-dim)" }}>Deleted message</em>;
  }
  const structured = !!message.kind && message.kind !== "text";

  return (
    <div style={{ position: "relative" }} className="msg-gest" ref={gestures.ref} onPointerDown={gestures.onPointerDown} onClickCapture={gestures.onClickCapture} onContextMenu={onRightClick}>
      <span className="msg-swipe-hint" aria-hidden="true">↩ reply</span>
      {fan && centre && <RadialMenu x={fan.x} y={fan.y} items={fanItems} sel={fan.sel} onPick={choose} onClose={() => setFan(null)} />}
      <MessageMenu message={message} onDelete={onDelete} onQuote={onQuote} onCopyLink={onCopyLink} canModerate={canModerate} openSignal={menuSignal} />
      {message.replyPreview && (
        <a href={`#m-${message.replyPreview.id}`} style={{ display: "block", fontSize: "0.75rem", color: "var(--text-dim)", marginBottom: "0.2rem" }}>
          ↪ {message.replyPreview.authorUsername}: {message.replyPreview.excerpt}
        </a>
      )}
      {structured ? <div style={{ paddingRight: "1.6rem" }}><KindCard m={message} onReply={onQuote} /></div> : <div style={{ paddingRight: "1.6rem" }}>{renderMessageContent(message.contentRaw, useContext(LinkClickContext), mentionCache)}</div>}
      {(message.kind === "clip" ? [] : message.embeds).map((track) => (
        <div key={track.id} onClick={(e) => e.stopPropagation()} style={{ marginTop: "0.35rem" }}>
          <ChatTrackCard track={track} />
        </div>
      ))}
      <MessageAttachments attachments={message.attachments} messageId={message.id} />
      <ReactionPills message={message} />
    </div>
  );
}

// Standard view: every message is its own bordered box with full header.
function StandardMessage({
  message,
  onDelete,
  onQuote,
  onCopyLink,
}: {
  message: MessageDTO;
  onDelete: (id: number) => void;
  onQuote: (m: MessageDTO) => void;
  onCopyLink: (m: MessageDTO) => void;
}) {
  return (
    <div className="message" id={`m-${message.id}`}>
      <div className="bubble">
        <div className="meta">
          <strong>
            <Link to={`/u/${message.authorUsername}`}>{message.authorUsername}</Link><DmButton username={message.authorUsername} />
          </strong>
          <span className="mono">{new Date(message.unixTimestamp * 1000).toLocaleString()}</span>
          {message.editedAt && <span>(edited)</span>}
        </div>
        <MessageBody message={message} onDelete={onDelete} onQuote={onQuote} onCopyLink={onCopyLink} />
        {message.authorSignature && <div className="msg-sig">{message.authorSignature}</div>}
      </div>
    </div>
  );
}

// Grouped view: one header (avatar/name/first timestamp) per consecutive
// run from the same author, each message inside stacked without repeating it.
function MessageGroup({
  group,
  onDelete,
  onQuote,
  onCopyLink,
}: {
  group: MessageDTO[];
  onDelete: (id: number) => void;
  onQuote: (m: MessageDTO) => void;
  onCopyLink: (m: MessageDTO) => void;
}) {
  const first = group[0];
  return (
    <div className="message">
      <div
        style={{
          width: 36,
          height: 36,
          borderRadius: "50%",
          flexShrink: 0,
          background: first.authorAvatarUrl ? `url(${first.authorAvatarUrl}) center/cover` : "var(--bg-elevated)",
        }}
      />
      <div className="bubble" style={{ background: "transparent", padding: 0 }}>
        <div className="meta">
          <strong>
            <Link to={`/u/${first.authorUsername}`}>{first.authorUsername}</Link><DmButton username={first.authorUsername} />
          </strong>
          <span className="mono">{new Date(first.unixTimestamp * 1000).toLocaleString()}</span>
        </div>
        {group.map((m) => (
          <div key={m.id} id={`m-${m.id}`}>
            <MessageBody message={m} onDelete={onDelete} onQuote={onQuote} onCopyLink={onCopyLink} />
          </div>
        ))}
        {group[group.length - 1].authorSignature && <div className="msg-sig">{group[group.length - 1].authorSignature}</div>}
      </div>
    </div>
  );
}

/** Where the chat is shown: the dock on a phone (its back arrow collapses it) or on a desktop (its collapse and close are in the room bar). */
export interface ChatDockPlace { mobile: boolean; onCollapse: () => void; onClose?: () => void }

export function ChannelPage({ channelSlug, fillHeight, parentControlsHeight, dock }: { channelSlug?: string; fillHeight?: boolean; parentControlsHeight?: boolean; dock?: ChatDockPlace } = {}) {
  const params = useParams<{ slug: string }>();
  const slug = channelSlug ?? params.slug;

  useEffect(() => {
    if (!slug) return;
    const url = useSiteEffectsStore.getState().chatOpenSfxUrl;
    if (!url) return;
    playOneShotSfx(url, getCurrentSfxVolume());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug]);
  const { user } = useAuth();
  const isDesktop = useIsDesktop();
  // Mobile standalone view behaves like fillHeight mode too - internally
  // scrolling message list, composer always pinned and visible - the dock
  // never renders on mobile, so isDesktop alone correctly identifies this.
  const effectiveFillHeight = fillHeight || !isDesktop;
  const [isChatFullscreen, setIsChatFullscreen] = useState(false);
  const hudReveal = useChatHudReveal(slug ? `${slug}-${isChatFullscreen}` : undefined);
  const mobileWindowRef = useRef<HTMLDivElement>(null);

  function toggleChatFullscreen() {
    setIsChatFullscreen((v) => !v);
  }
  const [mode, setMode] = useState<ViewMode>("live");
  const [messageFontSize, setMessageFontSize] = useState<number>(
    () => Number(localStorage.getItem("exomusica_message_font_size")) || 100,
  );
  function adjustFontSize(delta: number) {
    setMessageFontSize((prev) => {
      const next = Math.min(160, Math.max(70, prev + delta));
      localStorage.setItem("exomusica_message_font_size", String(next));
      return next;
    });
  }
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [activeSearch, setActiveSearch] = useState<string | null>(null);
  const [messages, setMessages] = useState<MessageDTO[]>([]);
  const messageListRef = useRef<HTMLDivElement>(null);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [hasMoreOlder, setHasMoreOlder] = useState(true);
  const [showLiveChatButton, setShowLiveChatButton] = useState(false);
  const messagesRef = useRef<MessageDTO[]>([]);
  const [channelBranch, setChannelBranch] = useState<{ slug: string; name: string } | null>(null);
  const [archiveDays, setArchiveDays] = useState<{ day: string; messageCount: number }[]>([]);
  const [draft, setDraft] = useState("");
  // An unsent message survives leaving the room (and shows as a pin on the Forum Map).
  useEffect(() => { if (slug) { const d = loadDraft(slug); if (d) setDraft((prev) => prev || d); } }, [slug]);
  useEffect(() => { if (!slug) return; const id = window.setTimeout(() => saveDraft(slug, draft), 400); return () => window.clearTimeout(id); }, [slug, draft]);
  const [cmdError, setCmdError] = useState<string | null>(null);
  const squelch = useSquelchStore();
  const [typingUsers, setTypingUsers] = useState<Record<string, number>>({});
  const lastTypingPingRef = useRef(0);
  const typingNames = Object.keys(typingUsers);
  messagesRef.current = messages;
  const shownMessages = mode === "search" ? messages : messages.filter((m) => audible(m, squelch.level, user));
  const heldBack = messages.length - shownMessages.length;
  const typingLabel =
    typingNames.length === 0
      ? null
      : typingNames.length === 1
      ? `${typingNames[0]} is typing…`
      : typingNames.length === 2
      ? `${typingNames[0]}, ${typingNames[1]} are typing…`
      : typingNames.length === 3
      ? `${typingNames[0]}, ${typingNames[1]}, ${typingNames[2]} are typing…`
      : "The galaxy is typing…";
  const [emojiQuery, setEmojiQuery] = useState<string | null>(null);
  const [mentionQuery, setMentionQuery] = useState<string | null>(null);
  const [reel, setReel] = useState<Reel | null>(null);
  const [entTrig, setEntTrig] = useState<EntityTrigger | null>(null);
  const [entSel, setEntSel] = useState(0);
  const atlasIndex = useIndex(entTrig !== null);
  const entHitsNow = entTrig ? entityHits(atlasIndex, entTrig) : [];
  const pocketItems = usePocketStore((st) => st.items);
  const ctrlEnter = useComposerKeys((k) => k.ctrlEnter);
  const [sendMenu, setSendMenu] = useState(false);
  // the time slider: the moment it is on, the stops of the room (one per message), and the edges of the window it has loaded
  const [aroundAt, setAroundAt] = useState<number | null>(null);
  const [timeline, setTimeline] = useState<{ times: number[] } | null>(null);
  // the room's time, as the scrollbar beside the messages (once the room has at least two messages)
  const stripOn = effectiveFillHeight && !!timeline && timeline.times.length >= 2 && mode !== "search";
  const previousRoom = useChatDockStore((st) => st.history[0] ?? null);
  const [hasMoreNewer, setHasMoreNewer] = useState(false);
  const [channelName, setChannelName] = useState<string | null>(null);
  const [channelFont, setChannelFont] = useState<FontInfo | null>(null);
  const fontFamily = useCustomFont(channelFont);
  const [replyTarget, setReplyTarget] = useState<ReplyTarget | null>(null);
  const [pendingAttachments, setPendingAttachments] = useState<{ id: number; filename: string }[]>([]);
  const [showVoice, setShowVoice] = useState(false);
  const voiceUpload = useRef<{ blob: Blob; att: { id: number } } | null>(null);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [pendingScrollTo, setPendingScrollTo] = useState<number | null>(null);
  // the first message you had not seen when this room was opened (live view only)
  const [unreadFromId, setUnreadFromId] = useState<number | null>(null);
  // the moment the time wheel asked for, until the archive day that holds it has loaded
  const pendingTimeRef = useRef<number | null>(null);

  const [exportAttachments, setExportAttachments] = useState<{ filename: string; url: string }[] | null>(null);

  async function exportChat() {
    if (!slug) return;
    await exportChatHistory(slug);
    const attachments = await api<{ filename: string; url: string }[]>(`/api/channels/${slug}/export/attachments`);
    setExportAttachments(attachments);
  }

  function popOutChat() {
    void openPopoutChat(slug, channelName);
  }
  const [searchParams] = useSearchParams();

  // Landing here via a "copy link" URL (?day=YYYY-MM-DD#m-123): jump
  // straight to that day and scroll to the message once it's loaded.
  useEffect(() => {
    const day = searchParams.get("day");
    const hash = window.location.hash;
    if (day) {
      setSelectedDay(day);
      setMode("day");
    }
    if (hash.startsWith("#m-")) {
      setPendingScrollTo(Number(hash.slice(3)));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // A notification click: the dock was told to show this room at this message
  const pendingJump = useChatDockStore((st) => st.pendingJump);
  useEffect(() => {
    if (!pendingJump || pendingJump.slug !== slug) return;
    if (pendingJump.day) { setSelectedDay(pendingJump.day); setMode("day"); } else setMode("live");
    setPendingScrollTo(pendingJump.messageId);
    useChatDockStore.getState().clearJump();
  }, [pendingJump, slug]);

  useEffect(() => {
    if (pendingScrollTo === null) return;
    const el = document.getElementById(`m-${pendingScrollTo}`);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
      el.classList.add("message-highlight");
      setTimeout(() => el.classList.remove("message-highlight"), 2000);
      setPendingScrollTo(null);
    }
  }, [messages, pendingScrollTo]);

  function dayKeyOf(m: MessageDTO): string {
    return new Date(m.unixTimestamp * 1000).toISOString().slice(0, 10);
  }

  function handleCopyLink(m: MessageDTO) {
    const today = new Date().toISOString().slice(0, 10);
    const day = dayKeyOf(m);
    const url = day === today
      ? `${location.origin}/topic/${slug}#m-${m.id}`
      : `${location.origin}/topic/${slug}?day=${day}#m-${m.id}`;
    navigator.clipboard.writeText(url);
  }

  function jumpToMessage(m: MessageDTO) {
    const today = new Date().toISOString().slice(0, 10);
    if (dayKeyOf(m) === today) {
      setMode("live");
    } else {
      setSelectedDay(dayKeyOf(m));
      setMode("day");
    }
    setPendingScrollTo(m.id);
  }
  // The time slider: a window of messages either side of the moment it stopped on (not a whole day). Scrolling loads the rest.
  function jumpToTime(ts: number) {
    pendingTimeRef.current = ts;
    setAroundAt(ts);
    setMode("around");
  }
  useDocumentTitle(channelName ?? "");
  const wsRef = useRef<WebSocket | null>(null);
  const navigate = useNavigate();
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  // a link can arrive with the words ready (?say=Welcome @neo !): they go in the box, never sent for you
  useEffect(() => {
    const say = searchParams.get("say");
    if (!say) return;
    setDraft((d) => d || say.slice(0, 500));
    const next = new URLSearchParams(searchParams); next.delete("say");
    navigate({ search: next.toString() ? `?${next}` : "", hash: location.hash }, { replace: true });
    requestAnimationFrame(() => textareaRef.current?.focus());
  }, [searchParams]); // eslint-disable-line react-hooks/exhaustive-deps

  // Mobile virtual keyboard handling: visualViewport shrinks when the
  // keyboard opens (a real, standard signal - no guessing based on focus
  // timing). Scroll the composer into view on open; restore the scroll
  // position that was current right before the keyboard opened, rather
  // than an arbitrary "scroll to top", since the user may have been
  // reading further down when they tapped in.
  useEffect(() => {
    if (isDesktop || !window.visualViewport) return;
    const vv = window.visualViewport;
    let keyboardOpen = false;
    let scrollBeforeKeyboard = 0;

    let composerTriggeredOpen = false;

    function handleViewportResize() {
      const shrunk = window.innerHeight - vv!.height > 120; // heuristic: keyboard, not just a minor UI chrome change
      const composerFocused = document.activeElement === textareaRef.current;
      if (shrunk && !keyboardOpen) {
        keyboardOpen = true;
        composerTriggeredOpen = composerFocused;
        if (!composerFocused) return; // some other input (Location, search) opened the keyboard - leave the view alone
        scrollBeforeKeyboard = messageListRef.current?.scrollTop ?? window.scrollY;
        requestAnimationFrame(() => {
          textareaRef.current?.scrollIntoView({ block: "end", behavior: "smooth" });
        });
      } else if (!shrunk && keyboardOpen) {
        keyboardOpen = false;
        if (!composerTriggeredOpen) return;
        requestAnimationFrame(() => {
          if (messageListRef.current) messageListRef.current.scrollTop = scrollBeforeKeyboard;
          else window.scrollTo({ top: scrollBeforeKeyboard });
        });
      }
    }

    vv.addEventListener("resize", handleViewportResize);
    return () => vv.removeEventListener("resize", handleViewportResize);
  }, [isDesktop]);

  useEffect(() => {
    if (!user) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key !== "Enter" || isTypingTarget(e.target)) return;
      e.preventDefault();
      textareaRef.current?.focus();
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [user]);


  // The stops of the time slider: one per message of the room (the server thins a very long room), refreshed when the live view comes back.
  const liveView = mode === "live";
  useEffect(() => {
    if (!slug) return;
    api<{ times: number[] }>(`/api/channels/${slug}/timeline`).then(setTimeline).catch(() => setTimeline(null));
  }, [slug, liveView]);

  useEffect(() => {
    if (!slug) return;
    api<{ name: string; font: FontInfo | null; branch?: { slug: string; name: string; reactionEmojiIds?: number[] } | null }>(`/api/channels/${slug}`).then((c) => {
      setChannelBranch(c.branch ?? null);
      useReactionPalette.getState().set(c.branch?.reactionEmojiIds ?? []);
      setChannelName(c.name);
      useRoomName.getState().set(c.name);
      setChannelFont(c.font);
    });
    return () => { useReactionPalette.getState().set([]); useRoomName.getState().set(""); };
  }, [slug]);

  useEffect(() => {
    if (!slug) return;
    api<{ day: string; messageCount: number }[]>(`/api/channels/${slug}/archive`).then(setArchiveDays);
  }, [slug]);

  useEffect(() => {
    if (!slug) return;
    const params = new URLSearchParams();
    if (mode === "day" && selectedDay) params.set("day", selectedDay);
    if (mode === "search" && activeSearch) params.set("q", activeSearch);
    if (mode === "live") params.set("limit", "100");
    if (mode === "around" && aroundAt !== null) { params.set("around", String(aroundAt)); params.set("limit", "80"); }
    setHasMoreOlder(true);
    setHasMoreNewer(mode === "around");
    api<MessageDTO[]>(`/api/channels/${slug}/messages?${params}`).then((data) => {
      setMessages(data);
      if (pendingTimeRef.current !== null && data.length > 0) {
        const at = pendingTimeRef.current;
        pendingTimeRef.current = null;
        setPendingScrollTo((data.find((m) => m.unixTimestamp >= at) ?? data[data.length - 1]).id);
      }
      if (mode !== "live") setUnreadFromId(null);
      if (mode === "live" && data.length < 100) setHasMoreOlder(false);
      if (mode === "live" && data.length > 0) {
        const last = data[data.length - 1];
        // where you left off: the reel is worked out from what you had seen before this visit, then "seen" moves up to now
        const seen = getSeen(slug);
        setReel(seen !== null ? catchUp(data, seen, user?.id ?? null) : null);
        setUnreadFromId(seen !== null ? (data.find((m) => m.id > seen && !m.isDeleted)?.id ?? null) : null);
        setSeen(slug, last.id);
        // Wait a tick for the DOM to actually contain the new messages before scrolling to one.
        requestAnimationFrame(() => {
          document.getElementById(`m-${last.id}`)?.scrollIntoView({ block: "end" });
        });
      }
    });
  }, [slug, mode, selectedDay, activeSearch, aroundAt]);

  // Replies that start with "@0:07" are pins on the voice note they answer: the strip shows them where they belong.
  useEffect(() => { usePinStore.getState().set(pinsByTarget(messages)); }, [messages]);
  useEffect(() => {
    function onPin(e: Event) {
      const d = (e as CustomEvent<{ messageId: number; at: number }>).detail;
      const m = messagesRef.current.find((x) => x.id === d.messageId); if (!m) return;
      setReplyTarget({ id: m.id, authorUsername: m.authorUsername, excerpt: m.contentRaw.slice(0, 80) || "🎙 voice note" });
      setDraft((prev) => `@${fmtClock(d.at)} ${prev.replace(/^@\d+:\d\d\s*/, "")}`);
      textareaRef.current?.focus();
    }
    window.addEventListener(PIN_EVENT, onPin); return () => window.removeEventListener(PIN_EVENT, onPin);
  }, []);

  // Pull down past the top of the list (touch): the catch-up reel for everything since you last spoke here.
  useEffect(() => {
    const list = messageListRef.current;
    if (isDesktop || !list || mode !== "live") return;
    let y0: number | null = null, dy = 0;
    const set = (v: number) => list.parentElement?.style.setProperty("--pull", String(Math.round(v)));
    const start = (e: TouchEvent) => { y0 = list.scrollTop <= 0 ? e.touches[0].clientY : null; dy = 0; };
    const move = (e: TouchEvent) => { if (y0 === null) return; dy = Math.max(0, e.touches[0].clientY - y0); set(Math.min(dy, 110) * 0.6); };
    const end = () => {
      if (y0 !== null && dy >= 80) {
        const all = messagesRef.current, mine = [...all].reverse().find((m) => m.authorId === user?.id);
        const r = catchUp(all, mine?.id ?? 0, user?.id ?? null, 1);
        buzz("snap");
        if (r) setReel(r); else useToastStore.getState().showToast("Nothing new since you last spoke here");
      }
      y0 = null; dy = 0; set(0);
    };
    list.addEventListener("touchstart", start, { passive: true }); list.addEventListener("touchmove", move, { passive: true });
    list.addEventListener("touchend", end); list.addEventListener("touchcancel", end);
    return () => { list.removeEventListener("touchstart", start); list.removeEventListener("touchmove", move); list.removeEventListener("touchend", end); list.removeEventListener("touchcancel", end); };
  }, [isDesktop, mode, user?.id, slug]);

  // Discord-style infinite scroll: scrolling near the top of the live feed
  // loads the next 100 older messages via cursor pagination, prepending
  // them without visually jerking the viewport - we measure the height
  // added and adjust scrollTop by that same amount in the same paint.
  const loadOlderMessages = useCallback(() => {
    if (!slug || (mode !== "live" && mode !== "around") || loadingOlder || !hasMoreOlder || messages.length === 0) return;
    const oldest = messages[0];
    const container = messageListRef.current;
    const prevScrollHeight = container?.scrollHeight ?? 0;
    const page = mode === "around" ? 80 : 100;
    setLoadingOlder(true);
    // the window pages by time (one second past the oldest, so its own second is not missed; repeats are dropped below)
    const url = mode === "around"
      ? `/api/channels/${slug}/messages?limit=${page}&olderThan=${oldest.unixTimestamp + 1}`
      : `/api/channels/${slug}/messages?limit=${page}&before=${oldest.id}`;
    api<MessageDTO[]>(url)
      .then((older) => {
        if (older.length < page) setHasMoreOlder(false);
        if (older.length === 0) return;
        setMessages((prev) => {
          const have = new Set(prev.map((m) => m.id));
          return [...older.filter((m) => !have.has(m.id)), ...prev];
        });
        requestAnimationFrame(() => {
          if (container) {
            const heightAdded = container.scrollHeight - prevScrollHeight;
            container.scrollTop += heightAdded;
          }
        });
      })
      .finally(() => setLoadingOlder(false));
  }, [slug, mode, loadingOlder, hasMoreOlder, messages]);

  // the window's newer messages, when it is scrolled down (the time slider's window; the live view is already at the newest)
  const loadNewerMessages = useCallback(() => {
    if (!slug || mode !== "around" || loadingOlder || !hasMoreNewer || messages.length === 0) return;
    const newest = messages[messages.length - 1];
    setLoadingOlder(true);
    api<MessageDTO[]>(`/api/channels/${slug}/messages?limit=80&newerThan=${newest.unixTimestamp - 1}`)
      .then((newer) => {
        if (newer.length < 80) setHasMoreNewer(false);
        if (newer.length === 0) return;
        setMessages((prev) => {
          const have = new Set(prev.map((m) => m.id));
          return [...prev, ...newer.filter((m) => !have.has(m.id))];
        });
      })
      .finally(() => setLoadingOlder(false));
  }, [slug, mode, loadingOlder, hasMoreNewer, messages]);

  useEffect(() => {
    const container = messageListRef.current;
    if (!container) return;
    function handleScroll() {
      if (container!.scrollTop < 200) loadOlderMessages();
      const distanceFromBottom = container!.scrollHeight - container!.scrollTop - container!.clientHeight;
      if (distanceFromBottom < 300) loadNewerMessages();
      // ~60px average message height - an approximation, since actual
      // height varies with content/attachments, but "roughly 30 messages"
      // doesn't need to be exact to be useful here.
      setShowLiveChatButton(distanceFromBottom > 30 * 60);
      // only the live feed's last message is "seen": a window's last message is not the newest
      if (mode === "live" && distanceFromBottom < 120 && slug) { const last = messagesRef.current[messagesRef.current.length - 1]; if (last) setSeen(slug, last.id); }
    }
    container.addEventListener("scroll", handleScroll);
    return () => container.removeEventListener("scroll", handleScroll);
  }, [loadOlderMessages, loadNewerMessages]);

  useEffect(() => {
    setShowLiveChatButton(mode !== "live");
  }, [mode]);

  function scrollToLive() {
    if (mode !== "live") {
      setMode("live");
      setActiveSearch(null);
    }
    const container = messageListRef.current;
    requestAnimationFrame(() => {
      if (container) container.scrollTo({ top: container.scrollHeight, behavior: "smooth" });
    });
    setShowLiveChatButton(false);
  }


  const reportViewing = usePresenceStore((s) => s.reportViewing);
  useEffect(() => {
    if (!slug) return;
    reportViewing(mode === "live" ? slug : null);
    return () => reportViewing(null);
  }, [slug, mode, reportViewing]);

  // Only the live view stays subscribed - browsing history or search
  // shouldn't be interrupted by new messages arriving underneath you.
  useEffect(() => {
    if (!slug || mode !== "live") return;
    const proto = location.protocol === "https:" ? "wss" : "ws";
    const ws = new WebSocket(`${proto}://${location.host}/ws/${slug}`);
    wsRef.current = ws;
    ws.onmessage = (ev) => {
      const event = JSON.parse(ev.data);
      if (event.type === "message.create" || event.type === "message.update") {
        setMessages((prev) => upsertMessage(prev, event.message));
        if (event.type === "message.create" && mode === "live") {
          requestAnimationFrame(() => {
            document.getElementById(`m-${event.message.id}`)?.scrollIntoView({ block: "end" });
          });
        }
      } else if (event.type === "poll.vote") {
        window.dispatchEvent(new CustomEvent("exomusica:poll", { detail: event.messageId }));
      } else if (event.type === "message.delete") {
        setMessages((prev) =>
          prev.map((m) => (m.id === event.messageId ? { ...m, isDeleted: true, contentRaw: "", embeds: [] } : m)),
        );
      } else if (event.type === "typing" && event.username !== user?.username) {
        setTypingUsers((prev) => ({ ...prev, [event.username]: Date.now() }));
      }
    };
    return () => ws.close();
  }, [slug, mode, user?.username]);

  // Prune anyone who hasn't sent a fresh ping in a while - covers a
  // dropped connection or a closed tab that never got to say "stopped
  // typing", so the indicator doesn't get stuck showing someone forever.
  useEffect(() => {
    const interval = setInterval(() => {
      setTypingUsers((prev) => {
        const cutoff = Date.now() - 4000;
        const next: Record<string, number> = {};
        let changed = false;
        for (const [name, at] of Object.entries(prev)) {
          if (at >= cutoff) next[name] = at;
          else changed = true;
        }
        return changed ? next : prev;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, []);

  async function sendMessage(extraAttachmentIds: number[] = []) {
    if ((!draft.trim() && pendingAttachments.length === 0 && extraAttachmentIds.length === 0) || !slug) return;
    const slash = parseSlash(draft);
    setCmdError(null);
    if (slash && !slash.ok) { setCmdError(slash.error); return; }
    let dto: MessageDTO;
    try {
      dto = await api<MessageDTO>(`/api/channels/${slug}/messages`, {
      method: "POST",
      body: JSON.stringify({
        contentRaw: draft,
        ...(slash && slash.ok ? { kind: slash.msg.kind, data: slash.msg.data } : {}),
        replyToId: replyTarget?.id,
        attachmentIds: [...pendingAttachments.map((a) => a.id), ...extraAttachmentIds],
      }),
    });
    } catch (e) {
      if (slash) { setCmdError(e instanceof Error ? e.message : "Couldn't send it"); return; }
      throw e;
    }
    setMessages((prev) => upsertMessage(prev, dto)); // in case the WS event is delayed/missed
    if (replyTarget) fireJingle("firstReply");
    setDraft("");
    setEmojiQuery(null);
    setReplyTarget(null);
    setPendingAttachments([]);
    const hereNow = (usePresenceStore.getState().viewersByChannel.get(slug) ?? []).filter((n) => n !== user?.username).length;
    buzz(hereNow > 0 ? "double" : "tick"); // one tap sent; two when someone is in the room with you
  }

  // A voice note is sent as its own message (with whatever is typed as its caption, and any files already attached). If the upload
  // works but the message then fails, a retry reuses the uploaded file instead of uploading it a second time.
  async function sendVoiceNote(note: FinishedVoiceNote) {
    if (!voiceUpload.current || voiceUpload.current.blob !== note.blob) voiceUpload.current = { blob: note.blob, att: await uploadChatAttachment(note.blob, voiceNoteFilename()) };
    await sendMessage([voiceUpload.current.att.id]);
    voiceUpload.current = null;
    setShowVoice(false);
  }

  async function uploadFiles(fileList: FileList | File[]) {
    const files = [...fileList];
    if (files.length === 0) return;
    const MAX_ATTACHMENTS_PER_MESSAGE = 10;
    const remaining = MAX_ATTACHMENTS_PER_MESSAGE - pendingAttachments.length;
    if (remaining <= 0) {
      alert(`You can attach up to ${MAX_ATTACHMENTS_PER_MESSAGE} files per message.`);
      return;
    }
    const selected = files.slice(0, remaining);
    if (files.length > remaining) {
      alert(`Only the first ${remaining} file${remaining !== 1 ? "s" : ""} were added - up to ${MAX_ATTACHMENTS_PER_MESSAGE} attachments are allowed per message.`);
    }
    const formData = new FormData();
    for (const f of selected) formData.append("files", f);
    const result = await api<{ created: { id: number; filename: string }[] }>("/api/attachments", {
      method: "POST",
      body: formData,
    });
    setPendingAttachments((prev) => [...prev, ...result.created]);
  }

  async function handleFileSelect(e: ChangeEvent<HTMLInputElement>) {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    await uploadFiles(files);
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  function handleComposerDrop(e: DragEvent) {
    e.preventDefault();
    setIsDraggingFile(false);
    if (e.dataTransfer?.files && e.dataTransfer.files.length > 0) { void uploadFiles(e.dataTransfer.files); return; }
    // a link dragged in (a pocket item, a plate, an address): it lands at the cursor as a markdown link
    const dropped = e.dataTransfer?.getData(LINK_MIME) || e.dataTransfer?.getData("text/uri-list")?.split("\n").find((l) => l && !l.startsWith("#")) || e.dataTransfer?.getData("text/plain");
    if (dropped?.trim()) putInDraft(dropped.trim());
  }

  function putInDraft(text: string) {
    const el = textareaRef.current;
    const at = el?.selectionStart ?? draft.length, to = el?.selectionEnd ?? at;
    const r = spliceAt(draft, at, to, text);
    setDraft(r.value);
    requestAnimationFrame(() => { el?.focus(); el?.setSelectionRange(r.cursor, r.cursor); });
  }
  const putRef = useRef(putInDraft);
  putRef.current = putInDraft;
  // "Send my draft to that room" from the room list or Alt+Shift+Enter: posts the unsent draft there and keeps you here.
  const draftRef = useRef(draft); draftRef.current = draft;
  useEffect(() => {
    function onWhisper(ev: Event) {
      const d = (ev as CustomEvent<{ slug: string; name: string; handled: boolean }>).detail;
      if (d.handled || !textareaRef.current || textareaRef.current.offsetParent === null) return;
      d.handled = true;
      const text = draftRef.current;
      const toast = useToastStore.getState().showToast;
      if (!text.trim()) { toast("Nothing to send: write something first."); return; }
      if (d.slug === slug) { toast("You are already in that room."); return; }
      api(`/api/channels/${encodeURIComponent(d.slug)}/messages`, { method: "POST", body: JSON.stringify({ contentRaw: text }) })
        .then(() => { setDraft(""); toast(`Sent to ${d.name}.`); })
        .catch(() => toast(`Couldn't send it to ${d.name}.`));
    }
    window.addEventListener("exomusica:whisper", onWhisper);
    return () => window.removeEventListener("exomusica:whisper", onWhisper);
  }, [slug]);
  useEffect(() => {
    function onInsert(ev: Event) {
      const d = (ev as CustomEvent<{ text: string; handled: boolean }>).detail;
      if (d.handled || !textareaRef.current || textareaRef.current.offsetParent === null) return;
      d.handled = true; putRef.current(d.text);
    }
    window.addEventListener(CHAT_INSERT, onInsert);
    return () => window.removeEventListener(CHAT_INSERT, onInsert);
  }, []);


  function removePendingAttachment(id: number) {
    setPendingAttachments((prev) => prev.filter((a) => a.id !== id));
  }

  function handleSend(e: FormEvent) {
    e.preventDefault();
    void sendMessage();
  }

  async function handleDelete(id: number) {
    await api(`/api/messages/${id}`, { method: "DELETE" });
    setMessages((prev) => prev.map((m) => (m.id === id ? { ...m, isDeleted: true, contentRaw: "", embeds: [] } : m)));
    // Nothing is lost for 30 days: the toast offers the way back (the server also broadcasts the restored message to the room).
    useToastStore.getState().showToast("Message deleted", {
      label: "Undo",
      run: () => { api<MessageDTO>(`/api/messages/${id}/restore`, { method: "POST" }).then((m) => setMessages((prev) => upsertMessage(prev, m))).catch(() => useToastStore.getState().showToast("Couldn't restore it")); },
    });
  }

  function handleQuote(m: MessageDTO) {
    setReplyTarget({ id: m.id, authorUsername: m.authorUsername, excerpt: m.contentRaw.slice(0, 80), at: m.unixTimestamp });
    textareaRef.current?.focus();
  }

  // Detects an in-progress ":partial" fragment right before the cursor and
  // opens the picker filtered to it. Doesn't try to float at the cursor's
  // exact pixel position (needs a textarea-mirroring technique) - it just
  // anchors above the composer, which is a fair simplification here.
  function handleDraftChange(e: ChangeEvent<HTMLTextAreaElement>) {
    const value = e.target.value;
    setDraft(value);
    const cursor = e.target.selectionStart ?? value.length;
    const emojiMatch = value.slice(0, cursor).match(/:([a-z0-9_]*)$/i);
    setEmojiQuery(emojiMatch ? emojiMatch[1] : null);
    const mentionMatch = value.slice(0, cursor).match(/(?:^|\s)@([a-zA-Z0-9_.-]*)$/);
    setMentionQuery(mentionMatch ? mentionMatch[1] : null);
    setEntTrig(entityTrigger(value, cursor)); setEntSel(0);

    if (value.trim().length > 0 && slug && mode === "live" && user) {
      const now = Date.now();
      if (now - lastTypingPingRef.current > 2500) {
        lastTypingPingRef.current = now;
        void api(`/api/channels/${slug}/typing`, { method: "POST" }).catch(() => {});
      }
    }
  }

  function handlePaste(e: ClipboardEvent<HTMLTextAreaElement>) {
    // Screenshot tools (Win+Shift+S, etc) put the image on the clipboard
    // as a file-like item, not literal text - clipboardData.files covers
    // that directly, especially useful for screenshotting on Windows.
    if (e.clipboardData.files.length > 0) {
      e.preventDefault();
      void uploadFiles(e.clipboardData.files);
      return;
    }
    const el = textareaRef.current;
    if (!el) return;
    const pasted = e.clipboardData.getData("text").trim();
    const start = el.selectionStart;
    const end = el.selectionEnd;
    const hasSelection = start !== end;
    const isUrl = /^https?:\/\/\S+$/.test(pasted);
    if (!hasSelection || !isUrl) return; // let the default paste happen

    e.preventDefault();
    const selectedText = draft.slice(start, end);
    const next = `${draft.slice(0, start)}[${selectedText}](${pasted})${draft.slice(end)}`;
    setDraft(next);
    requestAnimationFrame(() => {
      el.focus();
      const newCursor = start + selectedText.length + pasted.length + 4;
      el.setSelectionRange(newCursor, newCursor);
    });
  }

  function insertEmoji(emoji: Emoji) {
    const el = textareaRef.current;
    if (!el) return;
    const cursor = el.selectionStart ?? draft.length;
    const match = draft.slice(0, cursor).match(/:([a-z0-9_]*)$/i);
    if (!match) return;
    const start = cursor - match[0].length;
    const next = `${draft.slice(0, start)}:${emoji.name}: ${draft.slice(cursor)}`;
    setDraft(next);
    setEmojiQuery(null);
    requestAnimationFrame(() => {
      el.focus();
      const newCursor = start + emoji.name.length + 3;
      el.setSelectionRange(newCursor, newCursor);
    });
  }

  function insertMention(username: string) {
    const el = textareaRef.current;
    if (!el) return;
    const cursor = el.selectionStart ?? draft.length;
    const match = draft.slice(0, cursor).match(/(?:^|\s)@([a-zA-Z0-9_.-]*)$/);
    if (!match) return;
    const start = cursor - match[0].length + (match[0][0] === " " ? 1 : 0);
    const next = `${draft.slice(0, start)}@${username} ${draft.slice(cursor)}`;
    setDraft(next);
    setMentionQuery(null);
    requestAnimationFrame(() => {
      el.focus();
      const newCursor = start + username.length + 2;
      el.setSelectionRange(newCursor, newCursor);
    });
  }

  function pickEntity(e: Entity) {
    const el = textareaRef.current;
    if (!el || !entTrig) return;
    const cursor = el.selectionStart ?? draft.length;
    const r = spliceAt(draft, entTrig.start, cursor, entityMarkdown(e));
    setDraft(r.value); setEntTrig(null);
    requestAnimationFrame(() => { el.focus(); el.setSelectionRange(r.cursor, r.cursor); });
  }

  const isMobileWindow = !isDesktop && !fillHeight;
  const portalRoot = useFixedPortalRoot();

  const content = (
    <LinkClickContext.Provider value={navigate}>
    <div
      ref={isMobileWindow ? mobileWindowRef : undefined}
      style={
        effectiveFillHeight
          ? {
              fontFamily,
              display: "flex",
              flexDirection: "column",
              minHeight: 0,
              ...(isMobileWindow
                ? isChatFullscreen
                  ? { position: "fixed" as const, inset: 0, zIndex: 55, background: "var(--bg)" }
                  : parentControlsHeight
                  ? { height: "100%", background: "var(--bg)" }
                  : { height: "calc(calc(100dvh / var(--page-zoom, 1)) - var(--nav-height, 3.6rem) - 3rem - var(--player-height, 0px))", background: "var(--bg)" }
                : { height: "100%" }),
            }
          : { fontFamily }
      }
    >
      <div className="channel-toolbar" style={{ display: "flex", gap: "0.6rem", marginBottom: effectiveFillHeight ? "0.6rem" : "1rem", flexWrap: "wrap", flexShrink: 0, alignItems: "center" }}>
        {isMobileWindow && (
          <button
            className="btn"
            onClick={toggleChatFullscreen}
            title={isChatFullscreen ? "Exit fullscreen" : "Fullscreen"}
            style={{ fontSize: "1.3rem", lineHeight: 1, color: "var(--accent-forum, #fff)", padding: "0.3rem 0.5rem" }}
          >
            {isChatFullscreen ? "⤡" : "⤢"}
          </button>
        )}
        {(!isMobileWindow || isChatFullscreen) && (
          <>
            {dock?.mobile && <button className="btn chat-back" onClick={dock.onCollapse} aria-label="Collapse the chat" title="Collapse the chat" data-testid="dock-back">←</button>}
            <TopicSwitcher
              label={channelName ?? undefined}
              inDock={!!dock && !dock.mobile}
              branch={channelBranch && branchHref(channelBranch.slug) !== location.pathname + location.search ? {
                name: channelBranch.name,
                href: branchHref(channelBranch.slug),
                icon: <TypeGlyph type="branch" size={14} />,
                freq: showFreq(freqOf("branch", channelBranch.slug)),
                onDragStart: (e) => dragPayload(e, channelBranch.name, branchHref(channelBranch.slug)),
              } : undefined}
            />
            {isDesktop && (
              <button className="btn" onClick={popOutChat} title="Open in a floating window">
                ↗ Pop out
              </button>
            )}
            <button className="export-icon-btn" onClick={exportChat} title="Download the full chat history as a text file">
              <ExportIcon size={20} />
            </button>
            {slug && (
              <SearchBox
                channelSlug={slug}
                previousRoom={previousRoom}
                onSearch={(query) => {
                  setActiveSearch(query);
                  setMode("search");
                }}
              />
            )}
            <div style={{ display: "flex", alignItems: "center", gap: "0.2rem" }} title="Message text size">
              <button className="btn" style={{ padding: "0.1rem 0.5rem" }} onClick={() => adjustFontSize(-10)}>
                −
              </button>
              <button className="btn" style={{ padding: "0.1rem 0.5rem" }} onClick={() => adjustFontSize(10)}>
                +
              </button>
            </div>
            {dock && !dock.mobile && (
              <>
                <button className="btn" onClick={dock.onCollapse} title="Collapse the chat" aria-label="Collapse the chat">_</button>
                {dock.onClose && <button className="btn" onClick={dock.onClose} title="Close the chat" aria-label="Close the chat">×</button>}
              </>
            )}
          </>
        )}
      </div>

      {exportAttachments && (
        <div style={{ border: "1px solid var(--border)", borderRadius: "var(--radius)", padding: "0.6rem", marginBottom: "0.6rem", maxHeight: 200, overflowY: "auto" }}>
          <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "0.3rem" }}>
            <strong style={{ fontSize: "0.85rem" }}>Attachments ({exportAttachments.length}) - download individually</strong>
            <button className="btn" style={{ padding: "0 0.4rem" }} onClick={() => setExportAttachments(null)}>
              ×
            </button>
          </div>
          {exportAttachments.length === 0 && <p style={{ fontSize: "0.8rem", color: "var(--text-dim)" }}>No attachments in this chat.</p>}
          {exportAttachments.map((a, i) => (
            <div key={i} style={{ fontSize: "0.8rem" }}>
              <a href={a.url} download={a.filename} target="_blank" rel="noreferrer">
                {a.filename}
              </a>
            </div>
          ))}
        </div>
      )}

      <QuickRadial messages={() => messagesRef.current} canAct={!!user} onReply={handleQuote} onQuote={(t) => { setDraft((d) => t + d); requestAnimationFrame(() => textareaRef.current?.focus()); }} />


      {squelch.level > 0 && <div className="squelch" data-testid="squelch" role="group" aria-label="Squelch: how much of the room to hear">
        <span className="squelch-label">Squelch</span>
        {[0, 1, 2, 3].map((l) => (
          <button key={l} type="button" className={`squelch-step${squelch.level === l ? " on" : ""}`} aria-pressed={squelch.level === l} title={LEVEL_NOTE[l]} onClick={() => squelch.set(l as 0 | 1 | 2 | 3)} data-testid={`squelch-${l}`}>{["open", "quiet", "signal", "calls"][l]}</button>
        ))}
        {squelch.level > 0 && <span className="home-dim squelch-note" data-testid="squelch-held">{heldBack} held back · {LEVEL_NOTE[squelch.level]}</span>}
      </div>}
      {reel && mode === "live" && <CatchUp reel={reel} onClose={() => setReel(null)}
        onPick={(m) => { document.getElementById(`m-${m.id}`)?.scrollIntoView({ block: "center" }); setReel(null); }}
        onFirst={() => { document.getElementById(`m-${reel.firstId}`)?.scrollIntoView({ block: "start" }); }}
        onLive={() => { scrollToLive(); setReel(null); }} />}
      <div className={`${stripOn ? "chat-list-wrap " : ""}pull-wrap`} style={stripOn ? { position: "relative", display: "flex", flexDirection: "column", flex: 1, minHeight: 0 } : undefined}>
      {!isDesktop && <div className="pull-hint" aria-hidden="true">↓ pull for the catch-up</div>}
      {stripOn && timeline && <ChatStrip times={timeline.times} from={messages[0]?.unixTimestamp ?? null} to={messages[messages.length - 1]?.unixTimestamp ?? null} onJump={jumpToTime} />}
      <div
        ref={messageListRef}
        id="chat-list"
        className="message-list"
        style={{
          fontSize: `${messageFontSize}%`,
          ...(effectiveFillHeight ? { flex: 1, minHeight: 0, overflowY: "auto" as const, maxWidth: "none" } : {}),
          ...(stripOn ? { paddingRight: 18 } : {}),
        }}
      >
        {mode === "day" && selectedDay && slug && (() => {
          const h = recoveredHeader(selectedDay, slug, archiveDays.find((d) => d.day === selectedDay)?.messageCount ?? null);
          return <div className="recovered-log" data-testid="recovered-log"><b>{h.title}</b>{h.sub && <span>{h.sub}</span>}</div>;
        })()}
        {messages.length === 0 && <p style={{ color: "var(--text-dim)" }}>Nothing here yet.</p>}
        {mode === "search" ? (
          messages.map((m) => (
            <div key={m.id} role="button" tabIndex={0} style={{ cursor: "pointer" }} onClick={() => jumpToMessage(m)} onKeyDown={(e) => { if (e.key === "Enter") jumpToMessage(m); }} title="Jump to this message">
              <StandardMessage message={m} onDelete={handleDelete} onQuote={handleQuote} onCopyLink={handleCopyLink} />
            </div>
          ))
        ) : (
          groupMessages(shownMessages).map((g) => (
            <Fragment key={g[0].id}>
              {mode === "live" && unreadFromId !== null && g.some((m) => m.id === unreadFromId) && <UnreadRule />}
              <MessageGroup group={g} onDelete={handleDelete} onQuote={handleQuote} onCopyLink={handleCopyLink} />
            </Fragment>
          ))
        )}
      </div>
      </div>

      {showLiveChatButton && (
        <button
          className="btn"
          onClick={scrollToLive}
          style={{ width: "100%", textAlign: "center", fontSize: `${messageFontSize}%`, marginBottom: "0.4rem" }}
        >
          ⇣⇣ Live chat ⇣⇣
        </button>
      )}

      {!user && mode === "live" && (
        <div style={{ marginTop: effectiveFillHeight ? 0 : "1rem", paddingTop: effectiveFillHeight ? "1rem" : 0, borderTop: effectiveFillHeight ? "1px solid var(--border)" : "none", flexShrink: 0, textAlign: "center" }}>
          <Link to="/join" className="btn btn-primary join-to-chat-reveal" style={{ display: "inline-flex" }}>
            {"Join to chat".split("").map((ch, i) => (
              <span key={i} style={{ animationDelay: `${i * 0.045}s` }}>
                {ch === " " ? "\u00A0" : ch}
              </span>
            ))}
          </Link>
        </div>
      )}
      {user && mode !== "search" && (
        <>
        {showVoice && <VoiceNoteRecorder doneLabel="Send" onDone={sendVoiceNote} onCancel={() => setShowVoice(false)} />}
        <form
          onSubmit={handleSend}
          onDragOver={(e) => {
            e.preventDefault();
            if (e.dataTransfer.types.includes("Files")) setIsDraggingFile(true);
          }}
          onDragLeave={(e) => {
            // Only clear when leaving the form itself, not when moving
            // between its children (which also fires dragleave).
            if (e.currentTarget === e.target) setIsDraggingFile(false);
          }}
          onDrop={handleComposerDrop}
          style={{
            marginTop: effectiveFillHeight ? 0 : "1rem",
            paddingTop: effectiveFillHeight ? "1rem" : 0,
            borderTop: effectiveFillHeight ? "1px solid var(--border)" : "none",
            flexShrink: 0,
            display: "flex",
            flexDirection: "column",
            gap: "0.4rem",
            maxWidth: effectiveFillHeight ? undefined : 720,
            position: "relative",
            outline: isDraggingFile ? "2px dashed var(--accent-forum)" : "none",
            outlineOffset: "-2px",
          }}
        >
          {isDraggingFile && (
            <div
              style={{
                position: "absolute",
                inset: 0,
                zIndex: 10,
                background: "var(--bg-elevated)",
                opacity: 0.92,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: "0.9rem",
                color: "var(--text-dim)",
                pointerEvents: "none",
                borderRadius: "var(--radius)",
              }}
            >
              Drop files to attach
            </div>
          )}
          {typingLabel && (
            <div style={{ fontSize: "0.75rem", color: "var(--text-dim)", fontStyle: "italic" }}>{typingLabel}</div>
          )}
          {replyTarget && (
            <div style={{ fontSize: "0.8rem", color: "var(--text-dim)", display: "flex", gap: "0.4rem", alignItems: "center" }}>
              Replying to <strong>{replyTarget.authorUsername}</strong>{replyTarget.at ? ` · ${new Date(replyTarget.at * 1000).toLocaleString()}` : ""}: {replyTarget.excerpt}
              <button className="btn" style={{ padding: "0 0.4rem" }} onClick={() => setReplyTarget(null)}>
                ×
              </button>
            </div>
          )}
          {pendingAttachments.length > 0 && (
            <div style={{ display: "flex", gap: "0.4rem", flexWrap: "wrap" }}>
              {pendingAttachments.map((a) => (
                <span key={a.id} className="btn" style={{ fontSize: "0.75rem", padding: "0.1rem 0.4rem" }}>
                  📎 {a.filename}{" "}
                  <button type="button" onClick={() => removePendingAttachment(a.id)} style={{ background: "none", border: "none", cursor: "pointer" }}>
                    ×
                  </button>
                </span>
              ))}
            </div>
          )}
          {cmdError && <p className="an-err cmd-error" role="alert" data-testid="cmd-error" style={{ whiteSpace: "pre-wrap" }}>{cmdError}</p>}
          {!cmdError && hintFor(draft).length > 0 && (
            <ul className="cmd-hints" data-testid="cmd-hints">{hintFor(draft).map((c) => <li key={c.verb}><button type="button" className="cmd-hint-btn" onClick={() => { setDraft(`/${c.verb} `); textareaRef.current?.focus(); }}><code>{c.usage}</code> <span className="home-dim">{c.about}</span></button></li>)}</ul>
          )}
          {pocketItems.length > 0 && (
            <div className="pocket-row" data-testid="pocket-row" aria-label="Your pocket: tap to put a link in your message">
              <span className="pocket-row-h" aria-hidden="true">Pocket</span>
              {pocketItems.map((p) => (
                <button key={p.key} type="button" className="term-chip pocket-chip" draggable onDragStart={(e) => dragPayload(e, p.title, p.href)} onClick={() => putInDraft(chatLinkText(p.title, p.href))} title={`Put ${p.title} in your message`} data-testid="pocket-chip">{p.title}</button>
              ))}
            </div>
          )}
          <div style={{ display: "flex", gap: "0.5rem", position: "relative" }}>
            {emojiQuery !== null && <EmojiPicker filter={emojiQuery} onSelect={insertEmoji} />}
            {mentionQuery !== null && <MentionPicker filter={mentionQuery} onSelect={insertMention} />}
            {entHitsNow.length > 0 && <EntityPicker hits={entHitsNow} sel={entSel} onPick={pickEntity} onHover={setEntSel} />}
            <input ref={fileInputRef} type="file" multiple onChange={handleFileSelect} style={{ display: "none" }} />
            <button type="button" className="btn" onClick={() => fileInputRef.current?.click()} title="Attach a file">
              📎
            </button>
            <button type="button" className={`btn${showVoice ? " active" : ""}`} onClick={() => setShowVoice((v) => !v)} title="Record a voice note" aria-label="Record a voice note" aria-pressed={showVoice} data-testid="chat-voice-button">
              🎙
            </button>
            <div style={{ position: "relative", flex: 1 }}>
              <textarea
                ref={textareaRef}
                value={draft}
                onChange={handleDraftChange}
                onPaste={handlePaste}
                onKeyDown={(e) => {
                  if (entHitsNow.length > 0) {
                    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); setEntSel((i) => (i + (e.key === "ArrowDown" ? 1 : -1) + entHitsNow.length) % entHitsNow.length); return; }
                    if (e.key === "Tab" || (e.key === "Enter" && !e.shiftKey)) { e.preventDefault(); pickEntity(entHitsNow[Math.min(entSel, entHitsNow.length - 1)]); return; }
                    if (e.key === "Escape") { e.preventDefault(); setEntTrig(null); return; }
                  }
                  // Enter sends on a desktop; Ctrl+Enter is the line return (or the other way round: the Send button's right-click
                  // chooses). A phone's Enter is always a line return, and its Send button sends.
                  if (e.key === "Enter" && !e.shiftKey && isDesktop) {
                    const ctrl = e.ctrlKey || e.metaKey;
                    if (ctrl === (ctrlEnter === "send")) { e.preventDefault(); void sendMessage(); }
                  }
                  // Shift+Enter or Ctrl/Cmd+Enter: fall through to the
                  // textarea's own default behavior, which inserts a newline.
                }}
                rows={2}
                style={{ width: "100%", fontSize: `${messageFontSize}%` }}
                className="hud-reveal-textarea"
                placeholder={hudReveal.placeholderText}
              />
              {draft.length === 0 && (
                <div
                  className="mono"
                  style={{
                    position: "absolute",
                    left: "0.7rem",
                    top: "0.5rem",
                    color: "var(--text-dim)",
                    fontSize: `${messageFontSize}%`,
                    pointerEvents: "none",
                  }}
                >
                  {hudReveal.revealedPlaceholder}
                  {hudReveal.isRevealing && hudReveal.revealedSend.length === 0 && <span className="space-hud-cursor">▌</span>}
                </div>
              )}
            </div>
            <button className="btn btn-primary" type="submit" style={{ fontSize: `${messageFontSize}%` }} onContextMenu={(e) => { if (!isDesktop) return; e.preventDefault(); setSendMenu(true); }}>
              {hudReveal.isRevealing ? (
                <>
                  {hudReveal.revealedSend}
                  <span className="space-hud-cursor">▌</span>
                </>
              ) : (
                "Send"
              )}
            </button>
            {sendMenu && isDesktop && <SendKeyMenu onClose={() => setSendMenu(false)} />}
          </div>
        </form>
        </>
      )}

    </div>
    </LinkClickContext.Provider>
  );

  // Same fix as the player bar: only actually portal while genuinely in
  // fullscreen mode (position:fixed, needs the true viewport) - normal
  // in-place rendering the rest of the time, so this doesn't change
  // anything about how the dock or standalone page rendering works.
  if (isChatFullscreen && isMobileWindow && portalRoot) return createPortal(content, portalRoot);
  return content;
}
