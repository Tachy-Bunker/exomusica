import { useState } from "react";

const SKIP_KEYS = ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End", "PageUp", "PageDown"];
/** A moment in the room's time (unix seconds), in UTC: the archive is kept in UTC. */
const stamp = (sec: number): string => new Date(sec * 1000).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "UTC", timeZoneName: "short" });

/**
 * The time slider. Its stops are the room's own messages, in time order (`times`, unix seconds): the label under the thumb is the time of
 * that message, and letting go opens the messages around it. Nothing between two messages exists, so nothing is shown there.
 */
export function ChatTimeWheel({ times, onCommit }: { times: number[]; onCommit: (sec: number) => void }) {
  const [at, setAt] = useState(times.length - 1);
  const i = Math.max(0, Math.min(at, times.length - 1));
  const label = stamp(times[i]);
  return (
    <div className="chat-time-wheel" data-testid="time-wheel">
      <span className="home-dim mono">{stamp(times[0])}</span>
      <input
        type="range"
        min={0}
        max={times.length - 1}
        step={1}
        value={i}
        onChange={(e) => setAt(Number(e.target.value))}
        onPointerUp={() => onCommit(times[i])}
        onKeyUp={(e) => { if (SKIP_KEYS.includes(e.key)) onCommit(times[i]); }}
        aria-label="Go to a time in this room"
        aria-valuetext={label}
      />
      <output className="mono" aria-live="polite">{label}</output>
    </div>
  );
}
