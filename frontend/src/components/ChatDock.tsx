import { wasdActive } from "../lib/useWasd";
import { branchHref } from "../lib/branchLinks";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { MouseEvent as ReactMouseEvent } from "react";
import { Link } from "react-router-dom";
import { useChatDockStore } from "../lib/chatDockStore";
import { useIsDesktop } from "../lib/useIsDesktop";
import { ChannelPage } from "../pages/ChannelPage";
import { useFixedPortalRoot } from "../lib/useFixedPortalRoot";
import { DialRail } from "./DialRail";
import { RoomSwitcher, WHISPER } from "./RoomSwitcher";
import { useDialPulse, useDialSync } from "../lib/dialPulse";
import { isTypingTarget } from "../lib/isTypingTarget";
import { dialOrder, tune } from "../lib/rooms";
import { TreeIcon } from "./TreeView";
import { TreeOverlay } from "./TreeOverlay";

/** The chat dock: a side panel on a desktop, a sheet over the page on a phone. The chat bubble (ChatBubble) reopens it. */
export function ChatDock() {
  const isDesktop = useIsDesktop();
  const { openChannelSlug, openChannelName, openBranchSlug, collapsed, width, close, toggleCollapse, setWidth, goBack, setSwitcher, sheetOpen, history } = useChatDockStore();
  const back = history[0] ?? null;
  const dragging = useRef(false);
  const [treeOpen, setTreeOpen] = useState(false);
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

  const overlay = (
    <>
      {portalRoot && switcherOpen ? createPortal(<RoomSwitcher />, portalRoot) : null}
      {treeOpen ? createPortal(<TreeOverlay onClose={() => setTreeOpen(false)} />, document.body) : null}
    </>
  );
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

  const header = (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: "0.4rem",
        padding: "0.4rem 0.6rem",
        borderBottom: "1px solid var(--border)",
        fontFamily: "var(--font-display)",
        fontSize: isDesktop ? "1.8rem" : "1.5rem",
        color: "var(--chat-title-color, var(--text))",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: "0.4rem", minWidth: 0 }}>
        {back && (
          <button className="btn chat-back" onClick={goBack} title={`Back to ${back.name}`} aria-label={`Back to ${back.name}`} data-testid="dock-back">
            ← {back.name}
          </button>
        )}
        <span style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
          {openBranchSlug ? (
            <Link to={branchHref(openBranchSlug)} style={{ color: "inherit", textDecoration: "none" }} title="Open in Soundbay">
              {openChannelName}
            </Link>
          ) : (
            openChannelName
          )}
        </span>
      </div>
      <div style={{ display: "flex", gap: "0.3rem", flexShrink: 0 }}>
        {!isDesktop && (
          <button className="btn" onClick={() => setSwitcher(true)} data-testid="dock-rooms">
            Rooms
          </button>
        )}
        <button className="btn" style={{ padding: "0 0.4rem" }} onClick={() => setTreeOpen(true)} title="All chats, by category" aria-label="All chats, by category" data-testid="dock-tree">
          <TreeIcon size={16} />
        </button>
        <button className="btn" style={{ padding: "0 0.4rem" }} onClick={toggleCollapse} title="Collapse">
          _
        </button>
        <button className="btn" style={{ padding: "0 0.4rem" }} onClick={close} title="Close chat">
          ×
        </button>
      </div>
    </div>
  );

  if (!isDesktop) {
    return <>{createPortal(
      <div
        data-testid="chat-sheet"
        style={{
          position: "fixed",
          top: "var(--nav-height, 3.6rem)",
          left: 0,
          right: 0,
          bottom: "var(--player-height, 0px)",
          background: "var(--bg)",
          zIndex: 45,
          display: "flex",
          flexDirection: "column",
        }}
      >
        {header}
        <div style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column", padding: "0 0.5rem 0.5rem" }}>
          <ChannelPage channelSlug={openChannelSlug} fillHeight />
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
      {header}
      <DialRail />
      <div style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column", padding: "0 0.6rem 0.6rem" }}>
        <ChannelPage channelSlug={openChannelSlug} fillHeight />
      </div>
    </div>,
    portalRoot,
  )}{overlay}</>;
}
