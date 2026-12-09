import { useEffect, useRef, type PointerEvent } from "react";
import { createPortal } from "react-dom";
import { ChannelPage } from "../pages/ChannelPage";

/**
 * A branch's chat on a phone: a sheet that slides in over the page. Pulling the grab bars to the left opens it; swiping right (or Escape, or ×)
 * closes it. The chat is mounted only while the sheet is open, so a closed sheet holds no connection.
 */
export function BranchChatSheet({ open, channelSlug, name, onClose }: { open: boolean; channelSlug: string | null; name: string; onClose: () => void }) {
  const start = useRef<number | null>(null);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  if (!open || !channelSlug) return null;
  function down(e: PointerEvent<HTMLDivElement>) { start.current = e.clientX; }
  function up(e: PointerEvent<HTMLDivElement>) {
    if (start.current !== null && e.clientX - start.current > 70) onClose();
    start.current = null;
  }
  return createPortal(
    <div className="chat-sheet chat-sheet-full" role="dialog" aria-modal="true" aria-label={`Chat: ${name}`} data-testid="branch-chat-sheet">
      {/* Swipe right on the title bar to close; the chat below keeps its own scrolling and selecting. */}
      <div className="chat-sheet-head" onPointerDown={down} onPointerUp={up} onPointerCancel={() => { start.current = null; }}>
        <span className="chat-sheet-name">{name}</span>
        <button type="button" className="btn icon-btn" onClick={onClose} aria-label="Close chat" title="Close chat">×</button>
      </div>
      <div className="chat-sheet-body">
        <ChannelPage channelSlug={channelSlug} fillHeight />
      </div>
    </div>,
    document.body,
  );
}

/** The two grab bars on the right edge of a phone page. Pull them to the left (or tap) to open the branch's chat. Hidden on desktop, where the dock does this. */
export function BranchChatEdge({ channelSlug, name, onOpen }: { channelSlug: string | null | undefined; name: string; onOpen: () => void }) {
  const start = useRef<number | null>(null);
  if (!channelSlug) return null;
  function down(e: PointerEvent<HTMLButtonElement>) { start.current = e.clientX; }
  function move(e: PointerEvent<HTMLButtonElement>) {
    if (start.current !== null && start.current - e.clientX > 36) { start.current = null; onOpen(); }
  }
  return (
    <div className="chat-edge" data-testid="branch-chat-edge">
      {[0].map((k) => (
        <button key={k} type="button" className="chat-edge-bar" aria-label={`Open the chat of ${name}`} title={`Chat: ${name}`} onClick={onOpen} onPointerDown={down} onPointerMove={move} onPointerUp={() => { start.current = null; }} onPointerCancel={() => { start.current = null; }} />
      ))}
    </div>
  );
}
