import { create } from "zustand";
import type { GlossaryEntry } from "./glossary";

/** The one definition card on the page. `pinned` is a tap (or a click): it stays until a tap or a click elsewhere. */
export interface GlossOpen { entry: GlossaryEntry; left: number; top: number; bottom: number; pinned: boolean }

interface GlossPopState {
  open: GlossOpen | null;
  show: (entry: GlossaryEntry, el: Element, pinned: boolean) => void;
  hide: () => void;
}

export const useGlossPopover = create<GlossPopState>()((set) => ({
  open: null,
  show: (entry, el, pinned) => {
    const r = el.getBoundingClientRect();
    set({ open: { entry, left: r.left, top: r.top, bottom: r.bottom, pinned } });
  },
  hide: () => set({ open: null }),
}));
