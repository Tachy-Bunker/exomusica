/**
 * An open call's deadline. A date (YYYY-MM-DD) closes the call at the end of that day, in UTC. A full date-and-time is taken as it is.
 * Returns null for "no deadline", or "invalid" for anything that is not a date.
 */
export function parseCloses(value: unknown): Date | null | "invalid" {
  if (value === null || value === "") return null;
  if (typeof value !== "string") return "invalid";
  const s = value.trim();
  const d = /^\d{4}-\d{2}-\d{2}$/.test(s) ? new Date(`${s}T23:59:59.999Z`) : new Date(s);
  return Number.isNaN(d.getTime()) ? "invalid" : d;
}

/** A call takes submissions while it is marked open and its deadline has not passed. */
export function acceptsSubmissions(call: { active: boolean; closesAt: Date | null }, now: number = Date.now()): boolean {
  return call.active && (!call.closesAt || call.closesAt.getTime() > now);
}
