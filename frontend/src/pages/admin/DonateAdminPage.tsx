import { useEffect, useState } from "react";
import { api, ApiError } from "../../lib/api";

/** The line under the homepage Donate and Merch buttons, and an optional goal bar. PayPal does not report what came in, so the raised amount is typed here. */
interface DonateSettings { donateNote: string | null; donateGoalLabel: string | null; donateGoalTarget: number | null; donateGoalRaised: number | null; donateGoalUnit: string | null }

export function DonateAdminPage() {
  const [loaded, setLoaded] = useState(false);
  const [note, setNote] = useState("");
  const [label, setLabel] = useState("");
  const [target, setTarget] = useState("");
  const [raised, setRaised] = useState("");
  const [unit, setUnit] = useState("");
  const [status, setStatus] = useState<{ kind: "ok" | "error"; text: string } | null>(null);

  useEffect(() => {
    api<DonateSettings>("/api/site-settings").then((s) => {
      setNote(s.donateNote ?? "");
      setLabel(s.donateGoalLabel ?? "");
      setTarget(s.donateGoalTarget ? String(s.donateGoalTarget) : "");
      setRaised(s.donateGoalRaised ? String(s.donateGoalRaised) : "");
      setUnit(s.donateGoalUnit ?? "");
      setLoaded(true);
    }).catch(() => setStatus({ kind: "error", text: "Couldn't load the current settings." }));
  }, []);

  async function save() {
    const t = target.trim() ? Math.floor(Number(target)) : null;
    const r = raised.trim() ? Math.floor(Number(raised)) : null;
    if ((t !== null && (!Number.isFinite(t) || t < 0)) || (r !== null && (!Number.isFinite(r) || r < 0))) {
      setStatus({ kind: "error", text: "The goal and the raised amount must be whole numbers." });
      return;
    }
    try {
      await api("/api/admin/site-settings", {
        method: "PATCH",
        body: JSON.stringify({
          donateNote: note.trim() || null,
          donateGoalLabel: label.trim() || null,
          donateGoalTarget: t,
          donateGoalRaised: r,
          donateGoalUnit: unit.trim() || null,
        }),
      });
      setStatus({ kind: "ok", text: "Saved. The homepage shows it from now on." });
    } catch (e) {
      setStatus({ kind: "error", text: e instanceof ApiError ? e.message : "Couldn't save." });
    }
  }

  return (
    <div style={{ maxWidth: 640 }} data-testid="donate-page">
      <h1>Donate and goal</h1>
      <p className="home-dim">Shown under the Donate and Merch buttons on the homepage. Leave the goal blank for no goal bar.</p>
      {!loaded ? <p className="home-dim">Loading…</p> : (
        <div style={{ display: "grid", gap: "0.8rem" }}>
          <label>Line under the buttons{" "}
            <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} maxLength={300} style={{ width: "100%" }} placeholder="Every donation keeps the studio running and the artists paid." data-testid="donate-note" />
          </label>
          <label>What the goal is for{" "}
            <input value={label} onChange={(e) => setLabel(e.target.value)} maxLength={80} placeholder="New studio microphones" data-testid="donate-goal-label" />
          </label>
          <label>Goal{" "}
            <input type="number" min={0} value={target} onChange={(e) => setTarget(e.target.value)} style={{ width: "9rem" }} data-testid="donate-goal-target" />
          </label>
          <label>Raised so far{" "}
            <input type="number" min={0} value={raised} onChange={(e) => setRaised(e.target.value)} style={{ width: "9rem" }} data-testid="donate-goal-raised" />
          </label>
          <label>Unit shown after the numbers{" "}
            <input value={unit} onChange={(e) => setUnit(e.target.value)} maxLength={8} placeholder="€" style={{ width: "5rem" }} />
          </label>
          <div><button type="button" className="btn btn-primary" onClick={save} data-testid="donate-save">Save</button></div>
          {status && <p role="status" style={{ color: status.kind === "ok" ? "#6fd3a6" : "var(--accent-danger)" }}>{status.text}</p>}
        </div>
      )}
    </div>
  );
}
