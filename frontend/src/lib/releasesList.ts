/** The Releases page's list: the filters (format, search) and the months each branch's releases fall in. Pure. */
export interface ReleaseAlbum {
  slug: string; title: string; composer: string; releasedOn: string | null; number: number; numberLabel: string | null;
  tracks: number; format: string; coverArtUrl: string; hasArticle: boolean;
}
export interface ReleaseGroup { branch: { slug: string; name: string }; albums: ReleaseAlbum[] }

export type FormatFilter = "all" | "LP" | "EP" | "Single";
export const FORMAT_FILTERS: [FormatFilter, string][] = [["all", "All"], ["LP", "LP"], ["EP", "EP"], ["Single", "Single"]];

/** Keeps the releases of one format whose title or composer matches the search. Branches with nothing left are dropped. */
export function filterReleases(groups: ReleaseGroup[], format: FormatFilter, query: string): ReleaseGroup[] {
  const q = query.trim().toLowerCase();
  return groups
    .map((g) => ({ ...g, albums: g.albums.filter((a) => (format === "all" || a.format === format) && (!q || `${a.title} ${a.composer}`.toLowerCase().includes(q))) }))
    .filter((g) => g.albums.length > 0);
}

export interface MonthSection { key: string; title: string; albums: ReleaseAlbum[] }

/** Releases grouped by the month they came out in, only for months that have one. Keeps the order it is given (newest first, undated last). */
export function byMonth(albums: ReleaseAlbum[]): MonthSection[] {
  const out: MonthSection[] = [];
  for (const a of albums) {
    const key = a.releasedOn ? a.releasedOn.slice(0, 7) : "undated";
    let section = out.find((s) => s.key === key);
    if (!section) {
      section = { key, title: a.releasedOn ? monthTitle(key) : "No date", albums: [] };
      out.push(section);
    }
    section.albums.push(a);
  }
  return out;
}

function monthTitle(key: string): string {
  const [year, month] = key.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, 1)).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
}
