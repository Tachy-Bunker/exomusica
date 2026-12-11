import { useEffect, useState } from "react";
import { api } from "../../lib/api";
import { normalizeConversations, type ConversationsData } from "../../lib/spaceHubs";
import { DEFAULT_REEL_LAYOUT, categoryOf, columnOf, type ReelLayout } from "../../lib/reelLayout";

/** The telemetry tree: how many columns, and the column each category of chats goes in (the branches' category included). Saved with the site settings. */
export function TreeLayoutSection() {
  const [columns, setColumns] = useState<2 | 3>(DEFAULT_REEL_LAYOUT.columns);
  const [assign, setAssign] = useState<Record<string, number>>({});
  const [categories, setCategories] = useState<string[]>(["Branches", "Studies", "Questions", "Topics"]);
  const [msg, setMsg] = useState("");

  useEffect(() => {
    api<{ reelLayout?: ReelLayout | null }>("/api/site-settings")
      .then((s) => { const l = s.reelLayout ?? DEFAULT_REEL_LAYOUT; setColumns(l.columns); setAssign(l.assign); })
      .catch(() => {});
    api<ConversationsData>("/api/conversations")
      .then((d) => {
        const names = new Set(["Branches", "Studies", "Questions", ...normalizeConversations(d).conversations.map(categoryOf)]);
        setCategories([...names].sort((a, b) => (a === "Branches" ? -1 : b === "Branches" ? 1 : a.localeCompare(b))));
      })
      .catch(() => {});
  }, []);

  const layout: ReelLayout = { columns, assign };

  async function save() {
    setMsg("");
    const kept: Record<string, number> = {};
    for (const c of categories) kept[c] = columnOf(c, layout);
    try {
      await api("/api/admin/site-settings", { method: "PATCH", body: JSON.stringify({ reelLayout: { columns, assign: kept } }) });
      setMsg("Saved. The tree shows the new columns.");
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Couldn't save the tree columns.");
    }
  }

  return (
    <div className="field" style={{ maxWidth: 520 }} data-testid="tree-layout">
      <label htmlFor="tree-columns">Telemetry tree: columns</label>
      <p style={{ fontSize: "0.75rem", color: "var(--text-dim)", marginTop: 0 }}>
        The tree of every chat is text in columns of equal width. Choose the column each category goes in. Branches are generated from the branches; the other categories come from each chat's category.
      </p>
      <select id="tree-columns" value={columns} onChange={(e) => setColumns(Number(e.target.value) === 3 ? 3 : 2)} data-testid="tree-columns">
        <option value={2}>Two columns</option>
        <option value={3}>Three columns</option>
      </select>
      <div style={{ display: "grid", gap: "0.35rem", margin: "0.6rem 0" }}>
        {categories.map((c) => (
          <label key={c} style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
            <span style={{ flex: 1 }}>{c}</span>
            <select value={columnOf(c, layout)} onChange={(e) => setAssign((a) => ({ ...a, [c]: Number(e.target.value) }))} data-testid="tree-column-for" aria-label={`Column for ${c}`}>
              {Array.from({ length: columns }, (_, i) => <option key={i} value={i}>Column {i + 1}</option>)}
            </select>
          </label>
        ))}
      </div>
      <button className="btn btn-primary" onClick={() => void save()} data-testid="tree-save">Save the tree columns</button>
      {msg && <p role="status" style={{ fontSize: "0.8rem", color: "var(--text-dim)" }}>{msg}</p>}
    </div>
  );
}
