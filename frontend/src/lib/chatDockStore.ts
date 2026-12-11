import { create } from "zustand";
import { persist } from "zustand/middleware";
import { recordThreadVisit } from "./phazon";
import { dialOrder, freeSlot, pin, removeScene, saveScene, touchRecent, toggleSleep, tune, unpin, type Room, type Scene } from "./rooms";

/** How many rooms the back button can walk through. */
const HISTORY_MAX = 6;

interface DockPosition {
  openChannelSlug: string | null;
  openChannelName: string | null;
  openBranchSlug: string | null;
  history: Room[];
}

interface ChatDockState {
  openChannelSlug: string | null;
  openChannelName: string | null;
  openBranchSlug: string | null;
  collapsed: boolean;
  width: number;
  pageChannel: { slug: string; name: string; branchSlug?: string } | null;
  suppressGlobalEShortcut: boolean;
  recents: Room[];
  presets: (Room | null)[];
  scenes: Scene[];
  switcherOpen: boolean;
  /** A message the dock should scroll to once its room is showing (set by notification clicks; never persisted). */
  pendingJump: { slug: string; messageId: number; day: string | null } | null;
  /** The room the chat was last showing. It outlives closing the dock: the chat bubble reopens it. */
  lastRoom: Room | null;
  /** The room the admin chose for the bubble: opened by a visitor who has not opened one yet. Not persisted (it comes from the site). */
  defaultRoom: Room | null;
  setDefaultRoom: (room: Room | null) => void;
  /** On a phone the chat is a sheet that opens by a tap (never on its own when a page loads). Not persisted. */
  sheetOpen: boolean;
  /** The tree of every chat is open in the dock (desktop): the room stays mounted under it, so going back finds it as it was. Not persisted. */
  treeOpen: boolean;
  openTree: () => void;
  closeTree: () => void;
  /** Rooms you were in before the current one, newest first. The dock's back button goes to the first. */
  history: Room[];
  goBack: () => void;
  reopen: () => void;
  jumpTo: (room: { slug: string; name: string; branchSlug?: string }, messageId: number, day: string | null) => void;
  clearJump: () => void;
  setSwitcher: (open: boolean) => void;
  sleepSlot: (i: number) => void;
  saveSceneAs: (name: string) => void;
  applyScene: (name: string) => void;
  deleteScene: (name: string) => void;
  hydrateDial: (d: { presets: (Room | null)[]; scenes: Scene[] }) => void;
  pinRoom: (i: number, room?: Room) => void;
  unpinRoom: (i: number) => void;
  tuneRoom: (dir: 1 | -1) => void;
  openSlot: (i: number) => void;
  openChat: (slug: string, name: string, branchSlug?: string) => void;
  close: () => void;
  toggleCollapse: () => void;
  setWidth: (width: number) => void;
  setPageChannel: (channel: { slug: string; name: string; branchSlug?: string } | null) => void;
  setSuppressGlobalEShortcut: (suppress: boolean) => void;
}

/** The dock's position after moving to `room`: the room you were in goes onto the back list (once), and `room` becomes the last room. */
function movedTo(s: DockPosition, room: Room): Partial<ChatDockState> {
  const from: Room | null = s.openChannelSlug && s.openChannelSlug !== room.slug
    ? { slug: s.openChannelSlug, name: s.openChannelName ?? s.openChannelSlug, branchSlug: s.openBranchSlug ?? undefined }
    : null;
  const rest = s.history.filter((h) => h.slug !== room.slug && h.slug !== from?.slug);
  return {
    openChannelSlug: room.slug,
    openChannelName: room.name,
    openBranchSlug: room.branchSlug ?? null,
    collapsed: false,
    lastRoom: room,
    sheetOpen: true,
    treeOpen: false,
    history: (from ? [from, ...rest] : rest).slice(0, HISTORY_MAX),
  };
}

export const useChatDockStore = create<ChatDockState>()(
  persist(
    (set) => ({
      openChannelSlug: null,
      openChannelName: null,
      openBranchSlug: null,
      collapsed: false,
      width: Math.round(window.innerWidth * 0.4),
      pageChannel: null,
      suppressGlobalEShortcut: false,
      recents: [],
      presets: [null, null, null, null, null, null],
      scenes: [],
      switcherOpen: false,
      pendingJump: null,
      lastRoom: null,
      defaultRoom: null,
      setDefaultRoom: (room) => set({ defaultRoom: room }),
      sheetOpen: false,
      treeOpen: false,
      openTree: () => set({ treeOpen: true }),
      closeTree: () => set({ treeOpen: false }),
      history: [],
      goBack: () => set((s) => {
        const [prev, ...rest] = s.history;
        if (!prev) return s;
        return { openChannelSlug: prev.slug, openChannelName: prev.name, openBranchSlug: prev.branchSlug ?? null, collapsed: false, sheetOpen: true, lastRoom: prev, history: rest };
      }),
      reopen: () => set((s) => {
        const r = s.lastRoom ?? s.defaultRoom;
        return r ? { openChannelSlug: r.slug, openChannelName: r.name, openBranchSlug: r.branchSlug ?? null, collapsed: false, sheetOpen: true, lastRoom: r } : s;
      }),
      jumpTo: (room, messageId, day) =>
        set((s) => ({ ...movedTo(s, room), recents: touchRecent(s.recents, room), pendingJump: { slug: room.slug, messageId, day } })),
      clearJump: () => set({ pendingJump: null }),
      setSwitcher: (open) => set({ switcherOpen: open }),
      sleepSlot: (i) => set((s) => ({ presets: toggleSleep(s.presets, i) })),
      saveSceneAs: (name) => set((s) => ({ scenes: saveScene(s.scenes, name, s.presets) })),
      applyScene: (name) => set((s) => { const sc = s.scenes.find((x) => x.name.toLowerCase() === name.toLowerCase()); return sc ? { presets: sc.slots.map((r) => (r ? { ...r } : null)) } : s; }),
      deleteScene: (name) => set((s) => ({ scenes: removeScene(s.scenes, name) })),
      hydrateDial: (d) => set({ presets: d.presets, scenes: d.scenes }),
      // Deliberately a plain replace, not append - the spec is one chatbox
      // at a time, so opening a different branch's chat just swaps the
      // content.
      openChat: (slug, name, branchSlug) => {
        recordThreadVisit(slug);
        set((s) => ({ ...movedTo(s, { slug, name, branchSlug }), recents: touchRecent(s.recents, { slug, name, branchSlug }) }));
      },
      // The dial of rooms (lib/rooms.ts): 6 pinned slots, then the rooms you used lately.
      pinRoom: (i, room) => set((s) => {
        const r = room ?? (s.openChannelSlug ? { slug: s.openChannelSlug, name: s.openChannelName ?? s.openChannelSlug, branchSlug: s.openBranchSlug ?? undefined } : null);
        if (!r) return s;
        const at = i < 0 ? freeSlot(s.presets) : i;
        return at < 0 ? s : { presets: pin(s.presets, at, r) };
      }),
      unpinRoom: (i) => set((s) => ({ presets: unpin(s.presets, i) })),
      tuneRoom: (dir) => set((s) => {
        const next = tune(dialOrder(s.presets, s.recents), s.openChannelSlug, dir);
        return next ? { ...movedTo(s, next), recents: touchRecent(s.recents, next) } : s;
      }),
      openSlot: (i) => set((s) => {
        const r = s.presets[i]; if (!r) return s;
        return { ...movedTo(s, r), recents: touchRecent(s.recents, r) };
      }),
      // Fully hides the dock - distinct from collapse, which keeps the
      // channel remembered and just minimizes. This is what the dock's
      // own X button does; E and the "_" button still just collapse. The
      // room stays as the last room, so the chat bubble brings it back.
      close: () => set((s) => ({
        openChannelSlug: null,
        openChannelName: null,
        openBranchSlug: null,
        collapsed: false,
        sheetOpen: false,
        treeOpen: false,
        lastRoom: s.openChannelSlug ? { slug: s.openChannelSlug, name: s.openChannelName ?? s.openChannelSlug, branchSlug: s.openBranchSlug ?? undefined } : s.lastRoom,
      })),
      toggleCollapse: () => set((s) => ({ collapsed: !s.collapsed, sheetOpen: s.collapsed })),
      setWidth: (width) => set({ width: Math.min(window.innerWidth * 0.7, Math.max(280, width)) }),
      setPageChannel: (channel) => set({ pageChannel: channel }),
      setSuppressGlobalEShortcut: (suppress) => set({ suppressGlobalEShortcut: suppress }),
    }),
    {
      name: "exomusica_chat_dock",
      partialize: (s) => ({
        openChannelSlug: s.openChannelSlug,
        openChannelName: s.openChannelName,
        openBranchSlug: s.openBranchSlug,
        collapsed: s.collapsed,
        width: s.width,
        recents: s.recents,
        presets: s.presets,
        scenes: s.scenes,
        lastRoom: s.lastRoom,
        history: s.history,
      }),
    },
  ),
);
