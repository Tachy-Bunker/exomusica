import { useChatDockStore } from "../lib/chatDockStore";
import { usePulseStore } from "../lib/dialPulse";
import { useIsDesktop } from "../lib/useIsDesktop";

/** The chat bubble: a button in the corner that brings back the room you were last in. On a desktop it is bottom right, on a phone bottom left (the side the chat sheet comes from). It sits above the audio bar when that is showing, and is hidden while the chat is open. */
export function ChatBubble() {
  const isDesktop = useIsDesktop();
  // the room it brings back: the last one you had open, or the room the admin chose for a visitor who has not opened one yet
  const room = useChatDockStore((s) => s.lastRoom ?? s.defaultRoom);
  // open means the dock is showing: a side panel on a desktop, the sheet on a phone (which only opens by a tap)
  const open = useChatDockStore((s) => !!s.openChannelSlug && !s.collapsed && (isDesktop || s.sheetOpen));
  const by = usePulseStore((s) => s.by);
  if (!room || open) return null;

  let mentions = 0, busy = false;
  for (const p of Object.values(by)) {
    mentions += p.mentions ?? 0;
    if ((p.recent ?? 0) > 0) busy = true;
  }
  const label = `Open the chat: ${room.name}`;
  return (
    <button
      type="button"
      className={`chat-bubble${isDesktop ? "" : " chat-bubble-left"}`}
      onClick={() => useChatDockStore.getState().reopen()}
      title={label}
      aria-label={mentions > 0 ? `${label}, ${mentions} mention${mentions > 1 ? "s" : ""}` : label}
      data-testid="chat-bubble"
    >
      <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
        <path d="M4 5h16v11H9l-5 4V5z" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
      </svg>
      {mentions > 0 ? <span className="chat-bubble-n" aria-hidden="true">{mentions > 99 ? "99+" : mentions}</span> : busy ? <span className="chat-bubble-dot" aria-hidden="true" /> : null}
    </button>
  );
}
