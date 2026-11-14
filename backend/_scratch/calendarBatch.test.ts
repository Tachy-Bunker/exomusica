// fix421: a batch of events (idea 11): the limits, the per-event checks with their number, and the zone the repeat's last day is read in.
// Pure. Run with: npx tsx _scratch/calendarBatch.test.ts
import assert from "node:assert/strict";
import { BATCH_MAX, checkBatch } from "../src/lib/calendarRules.js";

let n = 0;
const ok = (c: unknown, m: string) => { assert.ok(c, m); n++; console.log("ok  ", m); };
const ev = (over: Record<string, unknown> = {}) => ({
  title: "Ambient set", text: "", url: null, location: "Le Trianon", startsAt: "2026-11-02T19:00:00.000Z", endsAt: null, allDay: false,
  imageId: null, addedBy: "Léa", lat: null, lng: null, recurrence: null, recurUntil: null, ...over,
});
const TZ = "Europe/Paris";

for (const body of [undefined, null, {}, { events: [] }, { events: "x" }]) {
  const r = checkBatch(body, TZ);
  ok(!r.ok && r.error === "No events sent.", `no list (${JSON.stringify(body)}) is refused`);
}

const two = checkBatch({ events: [ev(), ev({ title: "Second" })] }, TZ);
ok(two.ok && two.value.length === 2, "two events are accepted, in order");
ok(two.ok && two.value[0].startsAt instanceof Date && two.value[0].startsAt.toISOString() === "2026-11-02T19:00:00.000Z", "their times are read as instants");

const max = checkBatch({ events: Array.from({ length: BATCH_MAX }, (_, i) => ev({ title: `E${i}` })) }, TZ);
ok(max.ok && max.value.length === BATCH_MAX, `exactly ${BATCH_MAX} is the most, and it is accepted`);
const over = checkBatch({ events: Array.from({ length: BATCH_MAX + 1 }, () => ev()) }, TZ);
ok(!over.ok && over.error === `At most ${BATCH_MAX} events at a time.`, `one more than ${BATCH_MAX} is refused`);

const noTitle = checkBatch({ events: [ev(), ev({ title: "   " })] }, TZ);
ok(!noTitle.ok && noTitle.error.startsWith("Event 2: "), "a bad event is named by its place in the list");
const picture = checkBatch({ events: [ev({ imageId: 3 })] }, TZ);
ok(!picture.ok && picture.error === "Event 1: A picture is added once the event is in.", "a picture is refused in a batch");

const endsFirst = checkBatch({ events: [ev({ recurrence: "weekly", recurUntil: "2026-10-01" })] }, TZ);
ok(!endsFirst.ok && endsFirst.error === "Event 1: The repeat ends before it starts.", "a repeat that ends before it starts is refused");

// 23:30 UTC on 2 November is already 3 November in Paris: a repeat that ends on the 2nd has ended before it starts there, not in UTC.
const late = { events: [ev({ startsAt: "2026-11-02T23:30:00.000Z", recurrence: "weekly", recurUntil: "2026-11-02" })] };
ok(!checkBatch(late, TZ).ok, "the last day is read in the calendar's zone (Paris: the 3rd)");
ok(checkBatch(late, "UTC").ok, "and in UTC it is still the 2nd");

console.log(`\n${n} checks pass`);
