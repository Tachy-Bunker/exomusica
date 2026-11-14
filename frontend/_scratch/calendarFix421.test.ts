// fix421: several events at once (idea 11). The lines, the rows they make, and the events the rows make. Pure.
// Run with: npx tsx _scratch/calendarFix421.test.ts
import assert from "node:assert/strict";
import { PASTE_MAX, inputsOf, isList, linesOf, rowOf, type PasteRow } from "../src/lib/calendarPaste";
import type { VenueMemo } from "../src/lib/calendarToday";

let n = 0;
const ok = (c: unknown, m: string) => { assert.ok(c, m); n++; console.log("ok  ", m); };
const TODAY = { y: 2026, m: 10, d: 20 }; // a Tuesday, in Paris
const TZ = "Europe/Paris";
const trianon = { name: "Le Trianon", lat: 48.8836, lng: 2.334, start: "19:30" } as VenueMemo;
const row = (over: Partial<PasteRow>): PasteRow => ({ id: 1, title: "Set", place: "", url: null, date: "2026-11-02", start: "", end: "", include: true, ...over });

// ---- the lines ----
ok(JSON.stringify(linesOf("a\n\n  b  \r\nc")) === JSON.stringify(["a", "b", "c"]), "blank lines are skipped, each line is trimmed, both line breaks are read");
ok(linesOf(Array.from({ length: PASTE_MAX + 10 }, (_, i) => `e${i}`).join("\n")).length === PASTE_MAX, `only the first ${PASTE_MAX} lines are read`);
ok(!isList("one line") && !isList("  \n  ") && !isList("a\n\n") && isList("a\nb"), "a list is two or more lines with text on them");

// ---- the rows ----
const a = rowOf(1, "Ambient set at Le Trianon, 2 Nov 20:00", TODAY, "2026-10-20", [trianon]);
ok(a.title === "Ambient set" && a.place === "Le Trianon" && a.date === "2026-11-02" && a.start === "20:00" && a.include, "a line reads as the one-line add reads it");
const b = rowOf(2, "Live samedi de 20h à 23h au Glazart", TODAY, "2026-10-20", []);
ok(b.date === "2026-10-24" && b.start === "20:00" && b.end === "23:00" && b.title === "Live", "a weekday is the next one, and both times are read");
const c = rowOf(3, "Glazart", TODAY, "2026-11-07", []);
ok(c.date === "2026-11-07" && c.start === "" && c.title === "Glazart" && c.include, "a line with no day takes the day of the form, and no start means all day");
const d = rowOf(4, "", TODAY, "2026-10-20", []);
ok(!d.include && d.title === "", "an empty line makes a row that is left out");
const usual = rowOf(5, "Ambient set at Le Trianon, 2 Nov", TODAY, "2026-10-20", [trianon]);
ok(usual.start === "19:30", "a known place with no time in the line takes its usual start");
ok(rowOf(6, "Ambient set at Le Trianon, 2 Nov 21:00", TODAY, "2026-10-20", [trianon]).start === "21:00", "and a time in the line wins over it");

// ---- the events ----
const events = inputsOf([
  row({ id: 1, title: "Ambient set", place: "Le Trianon", date: "2026-11-02", start: "20:00" }),
  row({ id: 2, title: "Live", url: "https://x.example/a", date: "2026-11-02", start: "22:00", end: "02:00" }),
  row({ id: 3, title: "Festival", place: "Unknown Hall", date: "2026-11-02" }),
  row({ id: 4, title: "", date: "2026-11-02", start: "20:00", include: false }),
  row({ id: 5, title: "   ", date: "2026-11-02", start: "20:00" }),
  row({ id: 6, title: "No day", date: "", start: "20:00" }),
  row({ id: 7, title: "Left out", date: "2026-11-02", start: "20:00", include: false }),
], TZ, "Léa", [trianon]);
ok(events.length === 3, "only the rows with a title, a real day and included make events");
ok(events[0].startsAt === "2026-11-02T19:00:00.000Z" && events[0].endsAt === null && !events[0].allDay, "20:00 in Paris on 2 November is 19:00 UTC (winter time)");
ok(events[0].lat === 48.8836 && events[0].lng === 2.334 && events[0].location === "Le Trianon", "a known place brings its coordinates");
ok(events[1].endsAt === "2026-11-03T01:00:00.000Z" && events[1].url === "https://x.example/a", "an end before the start is the next day, and the link comes with it");
ok(events[2].allDay && events[2].startsAt === "2026-11-01T23:00:00.000Z" && events[2].lat === null, "no start is all day, from midnight in Paris, and an unknown place has no coordinates");
ok(events.every((e) => e.addedBy === "Léa" && e.imageId === null && e.recurrence === null && e.text === ""), "every event is added by the same name, with no picture and no repeat");

console.log(`\n${n} checks pass`);
