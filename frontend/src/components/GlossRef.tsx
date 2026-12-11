import type { ReactNode } from "react";
import { currentGlossary, splitTerms, type GlossaryEntry } from "../lib/glossary";
import { useGlossPopover } from "../lib/glossPopover";

/**
 * A glossary term, wherever it appears (a chat, an article, a description): underlined a little. A mouse hovers it to read the definition;
 * a tap or a click opens it and keeps it open until a tap or a click elsewhere (a second click on the same term closes it).
 */
export function GlossRef({ word, entry }: { word: string; entry: GlossaryEntry }) {
  return (
    <span
      className="gloss"
      tabIndex={0}
      data-testid="gloss-ref"
      onPointerEnter={(e) => {
        if (e.pointerType !== "mouse") return;
        const st = useGlossPopover.getState();
        if (!st.open?.pinned) st.show(entry, e.currentTarget, false);
      }}
      onPointerLeave={(e) => {
        if (e.pointerType !== "mouse") return;
        const st = useGlossPopover.getState();
        if (st.open && !st.open.pinned) st.hide();
      }}
      onFocus={(e) => {
        const st = useGlossPopover.getState();
        if (!st.open?.pinned) st.show(entry, e.currentTarget, false);
      }}
      onBlur={() => {
        const st = useGlossPopover.getState();
        if (st.open && !st.open.pinned) st.hide();
      }}
      onClick={(e) => {
        e.stopPropagation();
        const st = useGlossPopover.getState();
        if (st.open?.pinned && st.open.entry.id === entry.id) st.hide();
        else st.show(entry, e.currentTarget, true);
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") { e.preventDefault(); e.currentTarget.click(); }
      }}
    >
      {word}
    </span>
  );
}

/** Plain text with its glossary terms underlined. Before the glossary has loaded, the text is plain. */
export function glossNodes(text: string, key = "g"): ReactNode[] {
  const g = currentGlossary();
  if (!g) return [text];
  return splitTerms(text, g).map((p, k) => (typeof p === "string" ? p : <GlossRef key={`${key}-${k}`} word={p.word} entry={p.entry} />));
}
