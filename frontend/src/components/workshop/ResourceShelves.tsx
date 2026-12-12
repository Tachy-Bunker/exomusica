import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api } from "../../lib/api";
import { useAuth } from "../../lib/auth";
import { setPendingAnalysis } from "../../lib/analyzerHandoff";
import { money, resourceCartKey, useMerchCart, type MerchCurrency } from "../../lib/merch";
import { downloadAttrs, kindWord, type ResourceItem } from "../../lib/resources";
import { Username } from "../Username";
import { MerchStrip, type ShelfItem } from "../merch/MerchStrip";
import { DonationLine, ResourcePreview } from "../ResourceParts";
import { Loading } from "../Loading";
import { AddResource } from "./AddResource";

const KINDS: { kind: string; label: string }[] = [
  { kind: "AUDIO", label: "Audio" },
  { kind: "PATCH", label: "Patches" },
  { kind: "SCRIPT", label: "Scripts" },
  { kind: "OTHER", label: "Other files" },
];

/** A paid resource with a shop price that this viewer hasn't opened yet: it can go in the cart. */
const forSale = (item: ResourceItem) => item.locked === true && !!item.paid && (item.priceCents ?? 0) > 0;

function captionOf(item: ResourceItem, cur: MerchCurrency): string {
  if (forSale(item)) return money(item.priceCents as number, cur);
  if (item.paid) return item.locked ? item.price || "Paid" : "Unlocked";
  if (item.donationware) return "Donationware";
  return "Free";
}

/** The resources in the Workshop: a slideshow per kind. The chosen card shows its listen, its description and what you can do with it. */
export function ResourceShelves({ cur, focusId }: { cur: MerchCurrency; focusId: number | null }) {
  const { user } = useAuth();
  const [items, setItems] = useState<ResourceItem[] | null>(null);
  const [tag, setTag] = useState("");
  const [allTags, setAllTags] = useState<string[]>([]);
  const [adding, setAdding] = useState(false);
  const [reloads, setReloads] = useState(0);
  useEffect(() => {
    let on = true;
    api<ResourceItem[]>(`/api/sample-bank${tag ? `?tag=${encodeURIComponent(tag)}` : ""}`)
      .then((list) => { if (!on) return; setItems(list); if (!tag) setAllTags(topTags(list)); })
      .catch(() => on && setItems([]));
    return () => { on = false; };
  }, [tag, reloads]);

  const list = items ?? [];
  return (
    <section className="merch-all ws-resources" aria-labelledby="ws-resources-h" data-testid="workshop-resources">
      <h2 id="ws-resources-h" className="merch-h2">Resources</h2>
      <p className="home-dim">Sounds, patches and scripts to build with. Listen, then add the ones you want to your cart.</p>
      <div className="ws-bar">
        {allTags.length > 0 && (
          <div className="xl-chips" role="group" aria-label="Filter by tag">
            <button className={`xl-chip${tag === "" ? " on" : ""}`} aria-pressed={tag === ""} onClick={() => setTag("")}>All</button>
            {allTags.map((t) => <button key={t} className={`xl-chip${tag === t ? " on" : ""}`} aria-pressed={tag === t} onClick={() => setTag(tag === t ? "" : t)}>{t}</button>)}
          </div>
        )}
        {user && <button className="btn" aria-expanded={adding} onClick={() => setAdding((v) => !v)}>{adding ? "Cancel" : "Add a resource"}</button>}
      </div>
      {user && adding && <AddResource onAdded={() => { setAdding(false); setReloads((n) => n + 1); }} />}
      {items === null ? <Loading /> : list.length === 0 ? (
        <p className="home-dim">{tag ? `Nothing tagged "${tag}".` : "Nothing here yet. Add the first sound."}</p>
      ) : KINDS.map(({ kind, label }) => {
        const group = list.filter((i) => i.kind === kind);
        return group.length > 0 ? <ResourceShelf key={kind} label={label} items={group} cur={cur} focusId={focusId} /> : null;
      })}
    </section>
  );
}

function ResourceShelf({ label, items, cur, focusId }: { label: string; items: ResourceItem[]; cur: MerchCurrency; focusId: number | null }) {
  const [sel, setSel] = useState(() => Math.max(0, items.findIndex((i) => i.id === focusId)));
  const at = Math.min(sel, items.length - 1);
  const slides: ShelfItem[] = items.map((i) => ({ key: String(i.id), name: i.title, href: `/resource/${i.id}`, image: i.cover ?? null, caption: captionOf(i, cur) }));
  return (
    <div className="ws-shelf">
      <h3 className="merch-h2">{label}</h3>
      <MerchStrip items={slides} value={at} onChange={setSel} label={`${label}, resources`} />
      <ResourceDetail key={items[at].id} item={items[at]} cur={cur} focused={items[at].id === focusId} />
    </div>
  );
}

/** The chosen resource under its card: its listen, its description, and the things to do with it. */
function ResourceDetail({ item, cur, focused }: { item: ResourceItem; cur: MerchCurrency; focused: boolean }) {
  const navigate = useNavigate();
  const add = useMerchCart((s) => s.add);
  const inCart = useMerchCart((s) => s.lines.some((l) => l.slug === resourceCartKey(item.id)));
  const ref = useRef<HTMLElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { if (focused) ref.current?.scrollIntoView({ block: "center" }); }, [focused]);

  async function analyze() {
    if (!item.fileUrl || item.linked) return;
    setBusy(true); setError(null);
    try {
      const res = await fetch(item.fileUrl);
      if (!res.ok) throw new Error();
      setPendingAnalysis({ blob: await res.blob(), name: item.filename });
      navigate("/xenolab?tab=analyze");
    } catch {
      setError("Could not load that sample to analyze it.");
    } finally {
      setBusy(false);
    }
  }

  const shop = forSale(item);
  return (
    <article className="ws-detail" ref={ref} id={`resource-${item.id}`} data-testid="ws-detail">
      <div className="ws-detail-head">
        <h3><Link to={`/resource/${item.id}`}>{item.title}</Link></h3>
        <span className="home-dim"><Username name={item.owner} />{kindWord(item) && <> · {kindWord(item)}</>}</span>
      </div>
      {item.description && <p className="ws-detail-text">{item.description}</p>}
      {item.kind === "AUDIO" && item.fileUrl && !item.linked
        ? <audio controls preload="none" src={item.fileUrl} className="xl-audio" aria-label={`Listen to ${item.title}`} />
        : <ResourcePreview item={item} />}
      <DonationLine item={item} />
      <div className="ws-detail-actions">
        {shop && (inCart
          ? <Link className="btn" to="/merch/cart">In your cart · view</Link>
          : <button type="button" className="btn btn-primary" onClick={() => add(resourceCartKey(item.id))} data-testid="ws-add-resource">Add to cart · {money(item.priceCents as number, cur)}</button>)}
        {item.fileUrl && <a className="btn" href={item.fileUrl} {...downloadAttrs(item)}>{item.linked ? "Open the download" : "Download"}</a>}
        {item.kind === "AUDIO" && item.fileUrl && !item.linked && <button className="btn" disabled={busy} onClick={() => void analyze()}>{busy ? "Loading…" : "Analyze"}</button>}
        <Link className="btn" to={`/resource/${item.id}`}>Open the page</Link>
        {item.canEdit && <Link className="btn" to={`/resource/${item.id}`}>Edit</Link>}
      </div>
      {error && <p className="an-err" role="alert">{error}</p>}
    </article>
  );
}

function topTags(list: ResourceItem[]): string[] {
  const count = new Map<string, number>();
  for (const i of list) for (const t of i.tags) count.set(t, (count.get(t) ?? 0) + 1);
  return [...count.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 12).map(([t]) => t);
}
