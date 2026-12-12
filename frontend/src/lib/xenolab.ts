// XenoLab's sections. The address says which one is open (?tab=), so each can be linked and the back button works.
export type LabTab = "studies" | "open" | "log" | "analyze" | "effects" | "resources" | "contribute" | "phenomena";
/** The tabs on the page. Analyze and Effects are not listed (the user's menu gets them later), but their addresses still open them. */
export const LAB_TABS: { id: LabTab; label: string }[] = [
  { id: "studies", label: "Studies" },
  { id: "open", label: "Open calls" },
  { id: "log", label: "Log" },
  { id: "contribute", label: "Submit" },
];
// Addresses from before the tabs were renamed keep working.
const OLD_TABS: Record<string, LabTab> = { overview: "studies", samples: "resources", voice: "effects", challenges: "open" };
const ALL_TABS: LabTab[] = ["studies", "open", "log", "analyze", "effects", "resources", "contribute", "phenomena"];
export function parseTab(value: string | null): LabTab {
  if (ALL_TABS.includes(value as LabTab)) return value as LabTab;
  return (value && OLD_TABS[value]) || "studies";
}

export interface StudyCard { slug: string; title: string; excerpt?: string; backgroundUrl?: string | null; backgroundOpacity?: number | null; status: "IN_PROGRESS" | "COMPLETE"; owner: string; updatedAt: string }

export type StudySort = "recent" | "title";
/** The newest edit first, or by title. Returns a new list. */
export function sortStudies(list: StudyCard[], sort: StudySort): StudyCard[] {
  return [...list].sort(sort === "title" ? (a, b) => a.title.localeCompare(b.title) : (a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
}

// The section a visitor last opened in XenoLab, kept in this browser only (a convenience, not a record).
const TAB_KEY = "xenolab.tab";
export function rememberedTab(): LabTab | null {
  try {
    const v = window.localStorage.getItem(TAB_KEY);
    return LAB_TABS.some((t) => t.id === v) ? (v as LabTab) : null;
  } catch { return null; }
}
export function rememberTab(tab: LabTab): void {
  try { window.localStorage.setItem(TAB_KEY, tab); } catch { /* private browsing: nothing is remembered */ }
}

export type StudyFilter = "all" | "mine" | "progress" | "complete";
export function filterStudies(list: StudyCard[], filter: StudyFilter, query: string, me: string | null): StudyCard[] {
  const q = query.trim().toLowerCase();
  return list.filter((s) => {
    if (filter === "mine" && s.owner !== me) return false;
    if (filter === "progress" && s.status !== "IN_PROGRESS") return false;
    if (filter === "complete" && s.status !== "COMPLETE") return false;
    return !q || `${s.title} ${s.owner} ${s.excerpt ?? ""}`.toLowerCase().includes(q);
  });
}

/** The study to offer as "Continue": your own unfinished one touched most recently. */
export function studyToContinue(list: StudyCard[], me: string | null): StudyCard | null {
  if (!me) return null;
  return list.filter((s) => s.owner === me && s.status === "IN_PROGRESS").sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))[0] ?? null;
}
