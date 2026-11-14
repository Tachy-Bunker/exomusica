// Several events at once (idea 11, fix421): the lines pasted into the add form, one event a line. Each line is read the way the one-line
// add reads it. A line that names no day takes the day the form has; a known place (idea 15) fills what it has. Pure: the caller passes
// today's day, the calendar's zone and the places it knows.
import { parseQuickAdd, type Ymd } from "./calendarQuickAdd";
import type { EventInput } from "./calendarApi";
import { addDays, dayStartIso, parseKey, zonedToUtc } from "./calendarTime";
import { venueNamed, type VenueMemo } from "./calendarToday";

/** The most lines one paste takes. The server takes the same most in one request. */
export const PASTE_MAX = 50;

export interface PasteRow {
  id: number;
  title: string;
  place: string;
  url: string | null;
  date: string;  // "YYYY-MM-DD" in the calendar's zone
  start: string; // "HH:MM", or "" for a day with no time (all day)
  end: string;   // "HH:MM", or ""
  include: boolean;
}

/** The lines of a paste: one event each. Blank lines are skipped, and only the first PASTE_MAX are read. */
export function linesOf(text: string): string[] {
  return text.split(/\r\n|\r|\n/).map((l) => l.trim()).filter(Boolean).slice(0, PASTE_MAX);
}
/** A paste is a list when it has more than one line. */
export const isList = (text: string): boolean => linesOf(text).length > 1;

export const isDayKey = (s: string): boolean => /^\d{4}-\d{2}-\d{2}$/.test(s);
const pad = (n: number): string => String(n).padStart(2, "0");
const keyOf = (d: Ymd): string => `${d.y}-${pad(d.m)}-${pad(d.d)}`;

/** One line as a row. `fallbackDay` is the day the form has, for a line that names none. */
export function rowOf(id: number, line: string, today: Ymd, fallbackDay: string, venues: VenueMemo[]): PasteRow {
  const r = parseQuickAdd(line, today);
  const known = r.location ? venueNamed(venues, r.location) : null;
  return {
    id,
    title: r.title,
    place: r.location,
    url: r.url,
    date: r.date ? keyOf(r.date) : fallbackDay,
    start: r.start ?? known?.start ?? "",
    end: r.end ?? "",
    include: r.ok,
  };
}

/** The events the rows make. A day with no time is all day. An end before the start is the next day, as the form reads it. A known
 *  place takes its coordinates. Rows with no title, or no real day, are left out. */
export function inputsOf(rows: PasteRow[], tz: string, addedBy: string, venues: VenueMemo[]): EventInput[] {
  const out: EventInput[] = [];
  for (const r of rows) {
    if (!r.include || !r.title.trim() || !isDayKey(r.date)) continue;
    const allDay = !r.start;
    let startsAt: string;
    let endsAt: string | null = null;
    if (allDay) startsAt = dayStartIso(r.date, tz);
    else {
      const { y, m, d } = parseKey(r.date);
      const [hh, mm] = r.start.split(":").map(Number);
      startsAt = zonedToUtc(y, m, d, hh, mm, tz).toISOString();
      if (r.end) {
        const [eh, em] = r.end.split(":").map(Number);
        const p = parseKey(r.end <= r.start ? addDays(r.date, 1) : r.date);
        endsAt = zonedToUtc(p.y, p.m, p.d, eh, em, tz).toISOString();
      }
    }
    const known = r.place.trim() ? venueNamed(venues, r.place) : null;
    out.push({
      title: r.title.trim(), text: "", url: r.url, location: r.place.trim(), startsAt, endsAt, allDay,
      imageId: null, addedBy, lat: known?.lat ?? null, lng: known?.lng ?? null, recurrence: null, recurUntil: null,
    });
  }
  return out;
}
