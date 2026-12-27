import { useEffect, useState } from "react";
import { api } from "../../lib/api";
import { normalizeConversations, type Conversation, type ConversationsData } from "../../lib/spaceHubs";
import { DEFAULT_REEL_LAYOUT, categoryOf, columnOf, orderByName, useReelLayoutStore, type ReelLayout } from "../../lib/reelLayout";
import { branchChatAppearance, BRANCH_BIOMES } from "../../lib/branchBiomes";
import { useHome } from "../../lib/home";

function moved(order: string[], index: number, step: number) {
  const next = [...order];
  [next[index], next[index + step]] = [next[index + step], next[index]];
  return next;
}

function Arrows({ label, index, length, onMove }: { label: string; index: number; length: number; onMove: (step: number) => void }) {
  return <>
    <button className="btn" type="button" disabled={index === 0} onClick={() => onMove(-1)} aria-label={`Move ${label} up`}>↑</button>
    <button className="btn" type="button" disabled={index === length - 1} onClick={() => onMove(1)} aria-label={`Move ${label} down`}>↓</button>
  </>;
}

/** The telemetry tree: how many columns, and the column each category of chats goes in (the branches' category included). Saved with the site settings. */
export function TreeLayoutSection() {
  const [columns, setColumns] = useState<2 | 3>(DEFAULT_REEL_LAYOUT.columns);
  const [assign, setAssign] = useState<Record<string, number>>({});
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [categoryOrder, setCategoryOrder] = useState<string[]>([]);
  const [topicOrder, setTopicOrder] = useState<string[]>([]);
  const [selected, setSelected] = useState("Branches");
  const { home } = useHome();
  const [msg, setMsg] = useState("");

  useEffect(() => {
    api<{ reelLayout?: ReelLayout | null }>("/api/site-settings")
      .then((s) => {
        const l = s.reelLayout ?? DEFAULT_REEL_LAYOUT;
        setColumns(l.columns); setAssign(l.assign);
        setCategoryOrder(l.categoryOrder ?? []); setTopicOrder(l.topicOrder ?? []);
      })
      .catch(() => {});
    api<ConversationsData>("/api/conversations")
      .then((d) => setConversations(normalizeConversations(d).conversations))
      .catch(() => {});
  }, []);

  const layout: ReelLayout = { columns, assign };
  const sortCategories = orderByName(categoryOrder);
  const categories = [...new Set(["Branches", "Studies", "Questions", ...conversations.map(categoryOf)])]
    .sort((a, b) => sortCategories(a, b) || (a === "Branches" ? -1 : b === "Branches" ? 1 : a.localeCompare(b)));
  const styles = branchChatAppearance(home?.branches ?? []);
  const grouped = new Map<number, Conversation[]>();
  const sortTopics = orderByName(topicOrder);
  for (const chat of conversations.filter((c) => categoryOf(c) === selected)) {
    const region = chat.branch ? styles.get(chat.branch.slug)?.order ?? BRANCH_BIOMES.length : -1;
    const group = grouped.get(region) ?? [];
    group.push(chat);
    grouped.set(region, group);
  }

  async function save() {
    setMsg("");
    const kept: Record<string, number> = {};
    for (const c of categories) kept[c] = columnOf(c, layout);
    try {
      const reelLayout = { columns, assign: kept, categoryOrder, topicOrder };
      await api("/api/admin/site-settings", { method: "PATCH", body: JSON.stringify({ reelLayout }) });
      useReelLayoutStore.getState().setLayout(reelLayout);
      setMsg("Tree layout saved.");
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Couldn't save the tree columns.");
    }
  }

  return (
    <div className="field" style={{ maxWidth: 520 }} data-testid="tree-layout">
      <label htmlFor="tree-columns">Telemetry tree layout</label>
      <select id="tree-columns" value={columns} onChange={(e) => setColumns(Number(e.target.value) === 3 ? 3 : 2)} data-testid="tree-columns">
        <option value={2}>Two columns</option>
        <option value={3}>Three columns</option>
      </select>
      <div style={{ display: "grid", gap: "0.35rem", margin: "0.6rem 0" }}>
        {categories.map((c, i) => (
          <div key={c} style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
            <span style={{ flex: 1 }}>{c}</span>
            <select value={columnOf(c, layout)} onChange={(e) => setAssign((a) => ({ ...a, [c]: Number(e.target.value) }))} data-testid="tree-column-for" aria-label={`Column for ${c}`}>
              {Array.from({ length: columns }, (_, i) => <option key={i} value={i}>Column {i + 1}</option>)}
            </select>
            <Arrows label={c} index={i} length={categories.length} onMove={(step) => setCategoryOrder(moved(categories, i, step))} />
          </div>
        ))}
      </div>
      <label htmlFor="tree-topic-category">Reorder topics</label>
      <select id="tree-topic-category" value={selected} onChange={(e) => setSelected(e.target.value)}>
        {categories.map((c) => <option key={c}>{c}</option>)}
      </select>
      {[...grouped].sort(([a], [b]) => a - b).map(([region, chats]) => {
        const sorted = chats.sort((a, b) => sortTopics(a.slug, b.slug) || a.name.localeCompare(b.name));
        const slugs = sorted.map((c) => c.slug);
        const groupSet = new Set(slugs);
        return <div key={region} style={{ display: "grid", gap: "0.35rem" }}>
          {region >= 0 && <strong style={{ color: BRANCH_BIOMES[region]?.color }}>{BRANCH_BIOMES[region]?.name ?? "Unassigned"}</strong>}
          {sorted.map((chat, i) => <div key={chat.slug} style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
            <span style={{ flex: 1 }}>{chat.name}</span>
            <Arrows label={chat.name} index={i} length={sorted.length} onMove={(step) => setTopicOrder((current) => [...current.filter((slug) => !groupSet.has(slug)), ...moved(slugs, i, step)])} />
          </div>)}
        </div>;
      })}
      <button className="btn btn-primary" onClick={() => void save()} data-testid="tree-save">Save tree layout</button>
      {msg && <p role="status" style={{ fontSize: "0.8rem", color: "var(--text-dim)" }}>{msg}</p>}
    </div>
  );
}
