import { useState, type FormEvent } from "react";

/** Imports a backup made by scripts/backup-data.sh (or .ps1): the database dump and, optionally, the uploads zip. See docs/BACKUP.md. */
export function BackupAdminPage() {
  const [dump, setDump] = useState<File | null>(null);
  const [zip, setZip] = useState<File | null>(null);
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ kind: "ok" | "error"; text: string } | null>(null);

  async function run(e: FormEvent) {
    e.preventDefault();
    if (!dump) { setResult({ kind: "error", text: "Choose the database.dump file first." }); return; }
    if (confirm.trim() !== "replace") { setResult({ kind: "error", text: 'Type "replace" in the box to confirm.' }); return; }
    setBusy(true);
    setResult(null);
    try {
      const form = new FormData();
      form.append("dump", dump);
      if (zip) form.append("uploads", zip);
      form.append("confirm", confirm.trim());
      const res = await fetch("/api/admin/backup/import", { method: "POST", body: form });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error ?? "The import failed. Nothing was changed unless the message says otherwise.");
      const warnings: string[] = Array.isArray(body.restoreWarnings) ? body.restoreWarnings : [];
      setResult({
        kind: "ok",
        text: `Imported. A safety copy of the data from before is on the server as ${body.safetyCopy}. ${body.uploadsUnpacked ? "The uploads are in place. " : ""}The server is restarting: reload this page in about a minute.${warnings.length ? ` The restore reported: ${warnings.join(" | ")}` : ""}`,
      });
    } catch (err) {
      setResult({ kind: "error", text: err instanceof Error ? err.message : "The import failed." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div style={{ maxWidth: 720 }} data-testid="backup-page">
      <h1>Backup and import</h1>
      <p className="home-dim">
        Import a backup made with <code>scripts/backup-data.sh</code> (or the Windows script). The database dump replaces the database on this server; the uploads
        zip is unpacked into the uploads folder, so every picture and track is at the same address as before. Use it on a fresh server, or to bring a backup back.
      </p>
      <p className="home-dim">
        Before anything is changed, the current database is saved on the server as a safety copy. The import is not a row-by-row merge with data that is already
        here: keep a backup of this server first if its data matters.
      </p>

      <form onSubmit={run} style={{ display: "grid", gap: "0.8rem", marginTop: "1rem" }}>
        <label>Database dump (database.dump){" "}
          <input type="file" accept=".dump,application/octet-stream" onChange={(e) => setDump(e.target.files?.[0] ?? null)} data-testid="backup-dump" />
        </label>
        <label>Uploads zip (uploads.zip, optional){" "}
          <input type="file" accept=".zip,application/zip" onChange={(e) => setZip(e.target.files?.[0] ?? null)} data-testid="backup-zip" />
        </label>
        <label>Type <code>replace</code> to confirm{" "}
          <input value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="off" data-testid="backup-confirm" />
        </label>
        <div>
          <button type="submit" className="btn btn-primary" disabled={busy || !dump} data-testid="backup-import">{busy ? "Importing…" : "Import"}</button>
        </div>
      </form>

      {result && <p role="status" data-testid="backup-result" style={{ marginTop: "1rem", color: result.kind === "ok" ? "#6fd3a6" : "var(--accent-danger)" }}>{result.text}</p>}
    </div>
  );
}
