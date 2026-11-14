import { create } from "zustand";
/** Probe mode is a moment, not a setting: it starts off on every page load. Only admins can turn it on; for everyone else it is hidden and the magnifier zooms the text instead. The lens (how the page is read) goes back to normal whenever Probe goes off. */
export type Lens = "normal" | "thermal" | "xray";
export const useProbeStore = create<{ on: boolean; lens: Lens; allowed: boolean; setAllowed: (v: boolean) => void; set: (v: boolean) => void; toggle: () => void; setLens: (l: Lens) => void }>((set, get) => ({
  on: false,
  lens: "normal",
  allowed: false,
  setAllowed: (allowed) => set(allowed ? { allowed } : { allowed, on: false, lens: "normal" }),
  set: (on) => {
    const v = on && get().allowed;
    set(v ? { on: v } : { on: false, lens: "normal" });
  },
  toggle: () => get().set(!get().on),
  setLens: (lens) => set({ lens }),
}));
