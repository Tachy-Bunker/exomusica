import { useState } from "react";
import { createPortal } from "react-dom";
import { TreeOverlay } from "./TreeOverlay";

/** The room's title button: it opens the figure of every chat, to find another room (or a branch) and go there. */
export function TopicSwitcher({ label = "All chats" }: { label?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="btn topic-title" onClick={() => setOpen(true)} title="All chats: find a room" aria-label={`${label}: find another room`} aria-haspopup="dialog" data-testid="topic-switcher">
        {label}
      </button>
      {open && createPortal(<TreeOverlay onClose={() => setOpen(false)} />, document.body)}
    </>
  );
}
