import { create } from "zustand";
import { api } from "./api";

interface Conversation {
  unread: boolean;
}

interface ProfileState {
  avatarUrl: string | null;
  hasUnreadPms: boolean;
  /** PM conversations with something new in them (letters are counted by the Faceplate's own poll) */
  unreadPms: number;
  setAvatarUrl: (url: string | null) => void;
  refresh: () => Promise<void>;
}

export const useProfileStore = create<ProfileState>((set) => ({
  avatarUrl: null,
  hasUnreadPms: false,
  unreadPms: 0,
  setAvatarUrl: (avatarUrl) => set({ avatarUrl }),
  refresh: async () => {
    // Each call stands on its own: one failing (the PM list, say) must not leave the header without the member's picture.
    const [me, conversations, letters] = await Promise.all([
      api<{ avatarUrl: string | null }>("/api/account/me").catch(() => null),
      api<Conversation[]>("/api/pms").catch(() => [] as Conversation[]),
      api<{ n: number }>("/api/letters/unread").then((r) => Number(r?.n) || 0).catch(() => 0),
    ]);
    const list = Array.isArray(conversations) ? conversations : [];
    const unreadPms = list.filter((c) => c.unread).length;
    set({ ...(me ? { avatarUrl: me.avatarUrl ?? null } : {}), unreadPms, hasUnreadPms: unreadPms > 0 || letters > 0 });
  },
}));
