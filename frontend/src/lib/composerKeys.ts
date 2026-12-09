import { create } from "zustand";
import { persist } from "zustand/middleware";

/** What Ctrl+Enter does in the chat composer on a desktop: a line return (so Enter sends), or the send (so Enter makes a line return). */
export type CtrlEnter = "line" | "send";

/** Kept on this device. A phone never uses it: its Enter is always a line return. */
export const useComposerKeys = create<{ ctrlEnter: CtrlEnter; setCtrlEnter: (v: CtrlEnter) => void }>()(
  persist(
    (set) => ({ ctrlEnter: "line", setCtrlEnter: (v) => set({ ctrlEnter: v }) }),
    { name: "exomusica_composer_keys" },
  ),
);
