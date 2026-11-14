// Several events at once (idea 11, fix421): the lines pasted into the add form, shown as rows to check before anything is added. A row can be
// changed or taken off the list. The rows left are added together, or none is.
import { useState } from "react";
import { useCalLang } from "../../lib/calendarI18n";
import { addEvents, savedName } from "../../lib/calendarApi";
import { inputsOf, linesOf, rowOf, type PasteRow } from "../../lib/calendarPaste";
import { parseKey, todayKey } from "../../lib/calendarTime";
import type { VenueMemo } from "../../lib/calendarToday";
import { ApiError } from "../../lib/api";

interface Props {
  slug: string; tz: string; lines: string; day: string; venues: VenueMemo[];
  onBack: () => void; onDone: () => void; onRefresh: () => void;
}

export function PasteList({ slug, tz, lines, day, venues, onBack, onDone, onRefresh }: Props) {
  const { t } = useCalLang();
  const [rows, setRows] = useState<PasteRow[]>(() => {
    const today = parseKey(todayKey(tz));
    return linesOf(lines).map((l, i) => rowOf(i, l, today, day, venues));
  });
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const fail = (x: unknown): string => (x instanceof ApiError ? t(x.message) : x instanceof Error ? t(x.message) : t("Something went wrong."));

  const set = (id: number, patch: Partial<PasteRow>) => setRows((rs) => rs.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  const drop = (id: number) => setRows((rs) => rs.filter((r) => r.id !== id));
  const events = inputsOf(rows, tz, savedName(), venues);

  async function add() {
    if (!events.length || busy) return;
    setErr(""); setBusy(true);
    try {
      await addEvents(slug, events);
      onRefresh();
      onDone();
    } catch (x) { setErr(fail(x)); setBusy(false); }
  }

  return (
    <div className="cal-paste">
      <h2>{t("Add several events")}</h2>
      <p className="cal-dim cal-small">{t("One event a line. Check each one, change what is wrong, then add them together. A line with no day takes the day of the form.")}</p>
      {rows.length === 0 ? <p className="cal-note">{t("Nothing was read from that text.")}</p> : null}
      <ul className="cal-paste-rows">
        {rows.map((r) => (
          <li key={r.id} className={r.include && r.title.trim() ? "cal-paste-row" : "cal-paste-row is-off"}>
            <input
              type="checkbox" checked={r.include} disabled={!r.title.trim()} onChange={(e) => set(r.id, { include: e.target.checked })}
              aria-label={t("Add this event")}
            />
            <div className="cal-paste-fields">
              <input value={r.title} placeholder={t("Title")} aria-label={t("Title")} maxLength={200}
                onChange={(e) => set(r.id, { title: e.target.value, include: e.target.value.trim() ? true : r.include })} />
              <div className="cal-paste-when">
                <input type="date" value={r.date} aria-label={t("Day")} onChange={(e) => set(r.id, { date: e.target.value })} />
                <input type="time" value={r.start} aria-label={t("Start")} onChange={(e) => set(r.id, { start: e.target.value })} />
                <input type="time" value={r.end} aria-label={t("End")} onChange={(e) => set(r.id, { end: e.target.value })} />
              </div>
              <input value={r.place} placeholder={t("Place")} aria-label={t("Place")} maxLength={200} onChange={(e) => set(r.id, { place: e.target.value })} />
              {!r.title.trim() ? <span className="cal-note cal-small">{t("Give it a title, or leave it out.")}</span> : null}
            </div>
            <button type="button" className="cal-quiet cal-paste-x" onClick={() => drop(r.id)} aria-label={t("Remove this line")}>×</button>
          </li>
        ))}
      </ul>
      {err ? <p className="cal-note" role="status">{err}</p> : null}
      <div className="cal-paste-actions">
        <button type="button" className="cal-quiet" onClick={onBack} disabled={busy}>{t("Back")}</button>
        <button type="button" className="cal-primary" onClick={() => void add()} disabled={busy || events.length === 0}>
          {events.length === 1 ? t("Add 1 event") : t("Add {n} events", { n: events.length })}
        </button>
      </div>
    </div>
  );
}
