import { useEffect } from "react";
import { createPortal } from "react-dom";
import { renderInlineMarkdown } from "../lib/markdown";
import { useGlossPopover } from "../lib/glossPopover";

/** The definition card for a glossary term. One is mounted for the whole site. A tap or a click elsewhere, Escape, or a scroll closes it. */
export function GlossPopover() {
  const open = useGlossPopover((s) => s.open);
  const hide = useGlossPopover((s) => s.hide);

  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => {
      if ((e.target as Element | null)?.closest?.(".gloss, .gloss-pop")) return; // another term, or the card itself
      hide();
    };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") hide(); };
    window.addEventListener("pointerdown", down, true);
    window.addEventListener("keydown", key);
    window.addEventListener("scroll", hide, true);
    return () => {
      window.removeEventListener("pointerdown", down, true);
      window.removeEventListener("keydown", key);
      window.removeEventListener("scroll", hide, true);
    };
  }, [open, hide]);

  if (!open) return null;
  const W = Math.min(288, window.innerWidth - 16);
  const left = Math.max(8, Math.min(open.left, window.innerWidth - W - 8));
  const above = open.bottom > window.innerHeight * 0.55; // near the bottom of the screen: the card opens above the word
  return createPortal(
    <div
      className="gloss-pop"
      role="tooltip"
      data-testid="gloss-pop"
      style={{ left, width: W, top: above ? open.top - 6 : open.bottom + 6, transform: above ? "translateY(-100%)" : undefined }}
    >
      <b>{open.entry.term}</b>
      <div>{renderInlineMarkdown(open.entry.definition)}</div>
    </div>,
    document.body,
  );
}
