import { wasdActive } from "../lib/useWasd";
import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import type { MouseEvent as ReactMouseEvent } from "react";
import { useChatDockStore } from "../lib/chatDockStore";
import { useIsDesktop } from "../lib/useIsDesktop";
import { ChannelPage } from "../pages/ChannelPage";
import { useFixedPortalRoot } from "../lib/useFixedPortalRoot";
import { DialRail } from "./DialRail";
import { RoomSwitcher, WHISPER } from "./RoomSwitcher";
import { DockTree } from "./TreeOverlay";
import { useDialPulse, useDialSync } from "../lib/dialPulse";
import { isTypingTarget } from "../lib/isTypingTarget";
import { dialOrder, tune } from "../lib/rooms";

/** The chat dock: a side panel on a desktop, a sheet over the page on a phone. The chat bubble (ChatBubble) reopens it. */
export function ChatDock() {
  const isDesktop = useIsDesktop();
  const { openChannelSlug, collapsed, width, close, toggleCollapse, setWidth, sheetOpen, treeOpen, closeTree } = useChatDockStore();
  const dragging = useRef(false);
  const portalRoot = useFixedPortalRoot();
  const switcherOpen = useChatDockStore((s) => s.switcherOpen);
  useDialSync();
  // the lamps run on both screens: the chat bubble shows mentions from the rooms on the dial
  useDialPulse(true);

  // Alt+1..6 tune to a preset (Alt+Shift+1..6 pins the room you are in there), Alt+[ and Alt+] step along the dial. Works with the dock closed too.
  useEffect(() => {
    if (!isDesktop) return;
    function onKey(e: KeyboardEvent) {
      const st = useChatDockStore.getState();
      // Q opens the room list from anywhere (not while typing, and not over another dialog)
      if (!e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && e.key.toLowerCase() === "q" && !wasdActive() && !isTypingTarget(e.target) && (st.switcherOpen || !document.querySelector('[aria-modal="true"]'))) {
        e.preventDefault(); st.setSwitcher(!st.switcherOpen); return;
      }
      if (!e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.code === "KeyQ" && !e.shiftKey) { e.preventDefault(); st.setSwitcher(!st.switcherOpen); return; } // the same list, also while typing
      if (e.shiftKey && e.key === "Enter") { // send the unsent draft to the next room on the dial and stay here
        const next = tune(dialOrder(st.presets, st.recents), st.openChannelSlug, 1);
        if (next) { e.preventDefault(); window.dispatchEvent(new CustomEvent(WHISPER, { detail: { slug: next.slug, name: next.name, handled: false } })); }
        return;
      }
      const m = /^Digit([1-6])$/.exec(e.code);
      if (m) { e.preventDefault(); if (e.shiftKey) st.pinRoom(Number(m[1]) - 1); else st.openSlot(Number(m[1]) - 1); return; }
      if (e.code === "BracketLeft") { e.preventDefault(); st.tuneRoom(-1); }
      else if (e.code === "BracketRight") { e.preventDefault(); st.tuneRoom(1); }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isDesktop]);

  const overlay = portalRoot && switcherOpen ? createPortal(<RoomSwitcher />, portalRoot) : null;
  if (!openChannelSlug || !portalRoot || collapsed || (!isDesktop && !sheetOpen)) return overlay;

  function startResize(e: ReactMouseEvent) {
    e.preventDefault();
    dragging.current = true;
    function onMove(ev: MouseEvent) {
      if (!dragging.current) return;
      setWidth(window.innerWidth - ev.clientX);
    }
    function onUp() {
      dragging.current = false;
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    }
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  }

  // A phone: the sheet covers the whole screen, the site header included. Its back arrow (in the room's toolbar) collapses it, and so does
  // any link to a page of the site, so the page you went to is what you see.
  if (!isDesktop) {
    return <>{createPortal(
      <div
        data-testid="chat-sheet"
        onClick={(e) => {
          const href = (e.target as Element).closest?.("a")?.getAttribute("href") ?? "";
          if (!e.defaultPrevented && href.startsWith("/") && !href.startsWith("//") && !href.startsWith("/topic/")) {
            useChatDockStore.getState().toggleCollapse();
          }
        }}
        style={{
          position: "fixed",
          top: 0,
          left: 0,
          right: 0,
          bottom: "var(--player-height, 0px)",
          background: "var(--bg)",
          zIndex: 60,
          display: "flex",
          flexDirection: "column",
        }}
      >
        <div style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column", padding: "0.4rem 0.5rem 0.5rem" }}>
          <ChannelPage channelSlug={openChannelSlug} fillHeight dock={{ mobile: true, onCollapse: toggleCollapse }} />
        </div>
      </div>,
      portalRoot,
    )}{overlay}</>;
  }

  return <>{createPortal(
    <div
      style={{
        position: "fixed",
        top: "var(--nav-height, 3.6rem)",
        right: 0,
        bottom: 0,
        width,
        background: "var(--bg)",
        borderLeft: "1px solid var(--border)",
        zIndex: 45,
        display: "flex",
        flexDirection: "column",
      }}
    >
      <div onMouseDown={startResize} title="Drag to resize" className="dock-resize-handle" />
      <DialRail />
      <div style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column", padding: "0.4rem 0.6rem 0.6rem" }}>
        {/* The room stays mounted while the tree is open: its draft and its place in the chat are kept */}
        <div style={{ flex: 1, minHeight: 0, display: treeOpen ? "none" : "flex", flexDirection: "column" }}>
          <ChannelPage channelSlug={openChannelSlug} fillHeight dock={{ mobile: false, onCollapse: toggleCollapse, onClose: close }} />
        </div>
        {treeOpen && <DockTree onBack={closeTree} />}
      </div>
    </div>,
    portalRoot,
  )}{overlay}</>;
}
