import { useCallback, type MouseEvent } from "react";
import { useChatDockStore } from "./chatDockStore";

/** Chat links open the dock or mobile sheet, including when that room is already selected. */
export function useOpenInDock() {
  const openChat = useChatDockStore((s) => s.openChat);
  return useCallback((e: MouseEvent, chat: { slug: string; name: string; branchSlug?: string | null }) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    openChat(chat.slug, chat.name, chat.branchSlug ?? undefined);
  }, [openChat]);
}
