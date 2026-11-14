// The homepage's "Happening now" list: pure functions, so the ordering and limits are tested without a database.

export type ActivityKind = "chat" | "album" | "mix" | "study" | "update" | "challenge" | "member";

export interface ActivityItem {
  kind: ActivityKind;
  label: string; // what kind of thing this is ("New album"): for screen readers, since the card shows an icon
  title: string; // the thing itself: the chat's name, the album, the study...
  by: string | null; // a member's username, shown in the member's colour and linking to their page
  text: string; // for a chat: what was said (or "sent a voice note")
  detail: string; // the dimmed preview line
  href: string;
  at: number; // when it happened (ms since 1970); the page turns it into "12 min ago"
  image?: string | null; // a cover, for the Releases sleeve wall
  format?: string | null; // LP, EP, Single or Mix: the chip on the sleeve
}

/** The chip for a release by its track count: one track is a Single, up to six an EP, more an LP. */
export function releaseFormat(tracks: number): string {
  return tracks <= 1 ? "Single" : tracks <= 6 ? "EP" : "LP";
}

/** At most this many of each kind, so one busy area can't crowd out the rest. */
export const ACTIVITY_CAPS: Record<ActivityKind, number> = { chat: 3, album: 4, mix: 2, study: 2, update: 1, challenge: 1, member: 1 };
export const ACTIVITY_TOTAL = 12;

export function mergeActivity(items: ActivityItem[], caps = ACTIVITY_CAPS, total = ACTIVITY_TOTAL): ActivityItem[] {
  const used: Partial<Record<ActivityKind, number>> = {};
  return [...items]
    .sort((a, b) => b.at - a.at)
    .filter((it) => {
      const n = used[it.kind] ?? 0;
      if (n >= caps[it.kind]) return false;
      used[it.kind] = n + 1;
      return true;
    })
    .slice(0, total);
}

/** The newest message per chat, so one lively chat shows once, not three times. */
export function onePerChannel<T extends { channelSlug: string }>(newestFirst: T[]): T[] {
  const seen = new Set<string>();
  return newestFirst.filter((m) => (seen.has(m.channelSlug) ? false : (seen.add(m.channelSlug), true)));
}

const DAY = 86_400_000;
/** A study created and last touched close together is "new"; otherwise it was "updated". */
export const studyLabel = (createdAt: number, updatedAt: number) => (updatedAt - createdAt < 2 * DAY ? "New study" : "Study updated");

/** A branch's last sign of life: its newest album or its newest chat message, whichever is later. */
export function lastActiveAt(albumAt: Date | null | undefined, messageAt: Date | null | undefined): number | null {
  const times = [albumAt, messageAt].filter((d): d is Date => !!d).map((d) => d.getTime());
  return times.length ? Math.max(...times) : null;
}
