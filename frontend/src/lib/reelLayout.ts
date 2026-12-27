import { create } from "zustand";
import type { Conversation } from "./spaceHubs";

// How the telemetry tree (the reel of every chat) is laid out: how many columns, and which column each category of chats goes in.
// An admin sets it on the Fonts & Misc page; the site settings carry it to every visitor.

export interface ReelLayout { columns: 2 | 3; assign: Record<string, number>; categoryOrder?: string[]; topicOrder?: string[] }

export const DEFAULT_REEL_LAYOUT: ReelLayout = { columns: 2, assign: {} };

export function orderByName(order: string[] | undefined): (a: string, b: string) => number {
  const rank = new Map((order ?? []).map((name, i) => [name, i]));
  return (a, b) => (rank.get(a) ?? Infinity) - (rank.get(b) ?? Infinity) || 0;
}

/** The category a chat is grouped under: branches, studies and questions by kind, the rest by their own category ("Topics" when none). */
export const categoryOf = (c: Conversation): string =>
  c.branch ? "Branches" : c.kind === "study" ? "Studies" : c.kind === "question" ? "Questions" : c.category?.trim() || "Topics";

/** The column a category goes in: the one the admin chose, else branches in the first column and everything else in the last. */
export function columnOf(category: string, layout: ReelLayout): number {
  const chosen = layout.assign[category];
  if (typeof chosen === "number" && Number.isInteger(chosen) && chosen >= 0 && chosen < layout.columns) return chosen;
  return category === "Branches" ? 0 : layout.columns - 1;
}

interface ReelLayoutState { layout: ReelLayout; setLayout: (layout: ReelLayout | null) => void }

/** Not persisted: the site settings give it on every load. */
export const useReelLayoutStore = create<ReelLayoutState>()((set) => ({
  layout: DEFAULT_REEL_LAYOUT,
  setLayout: (layout) => set({ layout: layout ?? DEFAULT_REEL_LAYOUT }),
}));
