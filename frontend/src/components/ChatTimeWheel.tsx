import { useState } from "react";

interface ArchiveDay { day: string; messageCount: number }

const DAY_MS = 86_400_000;
const STEP_MS = 15 * 60_000;
const SKIP_KEYS = ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End", "PageUp", "PageDown"];
const stamp = (ts: number): string => new Date(ts).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "UTC", timeZoneName: "short" });

/** A slider over the whole archive of a room, in time. It shows the date and time under the thumb while you drag, and jumps there when you let go. Days come newest first, as the archive lists them. */
export function ChatTimeWheel({ days, onCommit }: { days: ArchiveDay[]; onCommit: (ts: number) => void }) {
  const min = Date.parse(`${days[days.length - 1].day}T00:00:00Z`);
  const top = Date.parse(`${days[0].day}T00:00:00Z`) + DAY_MS - 1;
  const max = min + Math.floor((top - min) / STEP_MS) * STEP_MS; // a whole number of steps, so the thumb can reach the newest end
  const [at, setAt] = useState(max);
  return (
    <div className="chat-time-wheel" data-testid="time-wheel">
      <span className="home-dim mono">{stamp(min).replace(/ UTC$/, "")}</span>
      <input
        type="range"
        min={min}
        max={max}
        step={STEP_MS}
        value={at}
        onChange={(e) => setAt(Number(e.target.value))}
        onPointerUp={() => onCommit(at)}
        onKeyUp={(e) => { if (SKIP_KEYS.includes(e.key)) onCommit(at); }}
        aria-label="Go to a time in this room's archive"
        aria-valuetext={stamp(at)}
      />
      <output className="mono" aria-live="polite">{stamp(at)}</output>
    </div>
  );
}
