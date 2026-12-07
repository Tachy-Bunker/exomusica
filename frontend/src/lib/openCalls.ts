/**
 * Open calls and their deadlines. A call takes submissions while it is marked open and its deadline has not passed (the server checks
 * the same rule). A deadline is the end of its day in UTC.
 */
export const CLOSING_SOON_MS = 7 * 86_400_000;
const DAY_MS = 86_400_000;

export interface CallDeadline { active: boolean; closesAt: string | null }
export type CallStatus = "open" | "closing" | "closed";

/** "closing" = open, with its deadline within the week. "closed" = closed by hand, or the deadline has passed. */
export function callStatus(c: CallDeadline, now: number = Date.now()): CallStatus {
  if (!c.active) return "closed";
  if (!c.closesAt) return "open";
  const left = Date.parse(c.closesAt) - now;
  if (left <= 0) return "closed";
  return left <= CLOSING_SOON_MS ? "closing" : "open";
}

/** Whole days left, rounded up: 0 or less than a day is "today". */
export function daysLeft(closesAt: string, now: number = Date.now()): number {
  return Math.ceil((Date.parse(closesAt) - now) / DAY_MS);
}

/** The line on a call's card: "open", "closing · closes in 3 days", "closed", "closed · deadline passed". */
export function callLabel(c: CallDeadline, now: number = Date.now()): string {
  const s = callStatus(c, now);
  if (s === "closed") return c.active ? "closed · deadline passed" : "closed";
  if (!c.closesAt) return "open";
  const n = daysLeft(c.closesAt, now);
  const when = n <= 1 ? "closes today" : `closes in ${n} days`;
  return `${s === "closing" ? "closing" : "open"} · ${when}`;
}

/** The date an admin sees in the date box (the UTC day the call closes on). */
export const dateOfDeadline = (closesAt: string | null): string => (closesAt ? closesAt.slice(0, 10) : "");
