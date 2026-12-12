import { useEffect, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { api, ApiError } from "../../lib/api";
import { renderArticle } from "../../components/ArticleView";
import { countryName, money } from "../../lib/merch";

// The Exomusica merch editor: categories and their designed pages, the items in them, the store's currencies, shipping, FAQ, codes, gift cards and orders.
// Prices are typed in dollars here and stored as cents by the server.

interface AdminProduct { id: number; slug: string; name: string; categoryId: number; summary: string; body: string; priceCents: number; images: string[]; stock: number | null; weightG: number | null; lengthMm: number | null; widthMm: number | null; heightMm: number | null; featured: boolean; active: boolean; position: number }
interface AdminCategory { id: number; slug: string; name: string; intro: string; active: boolean; position: number; products: AdminProduct[] }
interface AdminCurrency { code: string; symbol: string; rate: number; active: boolean }
interface AdminZone { id: number; name: string; countries: string; bands: { upToG: number; cents: number }[]; packagingG: number; freeOverCents: number | null }
interface AdminFaq { id: number; question: string; answer: string }
interface AdminCatalog { categories: AdminCategory[]; currencies: AdminCurrency[]; zones: AdminZone[]; faq: AdminFaq[] }
interface AdminDiscount { id: number; code: string; kind: string; value: number; minSubtotalCents: number; maxUses: number | null; uses: number; expiresAt: string | null; active: boolean }
interface AdminGift { id: number; code: string; initialCents: number; balanceCents: number; note: string; active: boolean; createdAt: string }
interface AdminOrder { id: number; number: string; email: string; name: string; country: string; address: string; currency: string; rate: number; items: { name: string; qty: number; couponCode?: string }[]; totalCents: number; status: string; createdAt: string; discountCode: string | null; giftCode: string | null }

const STATUSES = ["awaiting-payment", "paid", "shipped", "cancelled"];
const usd = (cents: number | null | undefined) => (cents === null || cents === undefined ? "" : (cents / 100).toFixed(2));
const toCents = (s: string) => { const n = Number(s.trim()); return s.trim() !== "" && Number.isFinite(n) ? Math.round(n * 100) : null; };
const errText = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong.");
const moveIn = <T,>(list: T[], i: number, d: -1 | 1): T[] => {
  const j = i + d;
  if (j < 0 || j >= list.length) return list;
  const next = [...list];
  [next[i], next[j]] = [next[j], next[i]];
  return next;
};

function Flash({ msg }: { msg: string | null }) {
  return msg ? <p className="home-dim" role="status">{msg}</p> : null;
}

function Preview({ source }: { source: string }) {
  const navigate = useNavigate();
  return source.trim() ? <div className="merch-prose merch-preview">{renderArticle(source, (p) => navigate(p))}</div> : <p className="home-dim">Nothing to preview yet.</p>;
}

// ---- Products and categories

interface PDraft { name: string; slug: string; categoryId: number; summary: string; body: string; priceUsd: string; images: string; stock: string; weightG: string; lengthMm: string; widthMm: string; heightMm: string; featured: boolean; active: boolean }
const draftOf = (p: AdminProduct | null, catId: number): PDraft => p
  ? { name: p.name, slug: p.slug, categoryId: p.categoryId, summary: p.summary, body: p.body, priceUsd: usd(p.priceCents), images: p.images.join("\n"), stock: p.stock === null ? "" : String(p.stock), weightG: p.weightG === null ? "" : String(p.weightG), lengthMm: p.lengthMm === null ? "" : String(p.lengthMm), widthMm: p.widthMm === null ? "" : String(p.widthMm), heightMm: p.heightMm === null ? "" : String(p.heightMm), featured: p.featured, active: p.active }
  : { name: "", slug: "", categoryId: catId, summary: "", body: "", priceUsd: "", images: "", stock: "", weightG: "", lengthMm: "", widthMm: "", heightMm: "", featured: false, active: true };

function ProductEditor({ product, categories, defaultCategoryId, reload, onClose }: { product: AdminProduct | null; categories: AdminCategory[]; defaultCategoryId: number; reload: () => Promise<void>; onClose: () => void }) {
  const [d, setD] = useState<PDraft>(() => draftOf(product, defaultCategoryId));
  const [preview, setPreview] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const set = <K extends keyof PDraft>(k: K, v: PDraft[K]) => setD((prev) => ({ ...prev, [k]: v }));

  async function save(e: FormEvent) {
    e.preventDefault();
    setMsg(null);
    const payload = {
      name: d.name,
      slug: d.slug,
      categoryId: d.categoryId,
      summary: d.summary,
      body: d.body,
      priceUsd: d.priceUsd,
      images: d.images.split("\n").map((s) => s.trim()).filter(Boolean),
      stock: d.stock.trim() === "" ? null : d.stock,
      weightG: d.weightG.trim() === "" ? null : d.weightG,
      lengthMm: d.lengthMm.trim() === "" ? null : d.lengthMm,
      widthMm: d.widthMm.trim() === "" ? null : d.widthMm,
      heightMm: d.heightMm.trim() === "" ? null : d.heightMm,
      featured: d.featured,
      active: d.active,
    };
    try {
      if (product) await api(`/api/admin/merch/products/${product.id}`, { method: "PATCH", body: JSON.stringify(payload) });
      else await api("/api/admin/merch/products", { method: "POST", body: JSON.stringify(payload) });
      await reload();
      onClose();
    } catch (err) {
      setMsg(errText(err));
    }
  }
  async function remove() {
    if (!product || !window.confirm(`Delete "${product.name}"? Past orders keep their record.`)) return;
    try { await api(`/api/admin/merch/products/${product.id}`, { method: "DELETE" }); await reload(); onClose(); } catch (err) { setMsg(errText(err)); }
  }

  return (
    <form className="merch-admin-form" onSubmit={(e) => void save(e)} data-testid="merch-product-editor">
      <h3 className="hp-h3">{product ? `Edit ${product.name}` : "New item"}</h3>
      <div className="hp-row">
        <label className="merch-field"><span>Name</span><input value={d.name} onChange={(e) => set("name", e.target.value)} required maxLength={120} /></label>
        <label className="merch-field"><span>Web address</span><input value={d.slug} onChange={(e) => set("slug", e.target.value)} placeholder="made from the name if blank" maxLength={80} /></label>
      </div>
      <div className="hp-row">
        <label className="merch-field"><span>Category</span>
          <select value={d.categoryId} onChange={(e) => set("categoryId", Number(e.target.value))}>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>
        <label className="merch-field"><span>Price (USD)</span><input value={d.priceUsd} onChange={(e) => set("priceUsd", e.target.value)} inputMode="decimal" placeholder="24.00" required /></label>
        <label className="merch-field"><span>Stock</span><input value={d.stock} onChange={(e) => set("stock", e.target.value)} inputMode="numeric" placeholder="blank = not tracked" /></label>
      </div>
      <div className="hp-row">
        <label className="merch-field"><span>Weight (g)</span><input value={d.weightG} onChange={(e) => set("weightG", e.target.value)} inputMode="numeric" /></label>
        <label className="merch-field"><span>Length (mm)</span><input value={d.lengthMm} onChange={(e) => set("lengthMm", e.target.value)} inputMode="numeric" /></label>
        <label className="merch-field"><span>Width (mm)</span><input value={d.widthMm} onChange={(e) => set("widthMm", e.target.value)} inputMode="numeric" /></label>
        <label className="merch-field"><span>Height (mm)</span><input value={d.heightMm} onChange={(e) => set("heightMm", e.target.value)} inputMode="numeric" /></label>
      </div>
      <p className="home-dim">Packed weight and size. Checkout needs all four, because the postage is worked out from them.</p>
      <label className="merch-field"><span>Short summary (shown on cards)</span><input value={d.summary} onChange={(e) => set("summary", e.target.value)} maxLength={300} /></label>
      <label className="merch-field">
        <span>Pictures, one link per line (starts with / or https://)</span>
        <textarea rows={3} value={d.images} onChange={(e) => set("images", e.target.value)} />
      </label>
      <div className="merch-body-head">
        <span>Page (markdown, the same as articles)</span>
        <button type="button" className="btn" onClick={() => setPreview((p) => !p)} aria-pressed={preview}>{preview ? "Edit" : "Preview"}</button>
      </div>
      {preview ? <Preview source={d.body} /> : <textarea rows={10} value={d.body} onChange={(e) => set("body", e.target.value)} aria-label="Page markdown" />}
      <div className="hp-row">
        <label className="merch-check"><input type="checkbox" checked={d.featured} onChange={(e) => set("featured", e.target.checked)} /> Featured (first in its category)</label>
        <label className="merch-check"><input type="checkbox" checked={d.active} onChange={(e) => set("active", e.target.checked)} /> On sale</label>
      </div>
      <div className="hp-row">
        <button type="submit" className="btn btn-primary">{product ? "Save item" : "Create item"}</button>
        <button type="button" className="btn" onClick={onClose}>Cancel</button>
        {product && <button type="button" className="btn btn-danger" onClick={() => void remove()}>Delete</button>}
      </div>
      <Flash msg={msg} />
    </form>
  );
}

function CategoryEditor({ cat, reload }: { cat: AdminCategory; reload: () => Promise<void> }) {
  const [name, setName] = useState(cat.name);
  const [slug, setSlug] = useState(cat.slug);
  const [intro, setIntro] = useState(cat.intro);
  const [active, setActive] = useState(cat.active);
  const [preview, setPreview] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  async function save(e: FormEvent) {
    e.preventDefault();
    setMsg(null);
    try {
      await api(`/api/admin/merch/categories/${cat.id}`, { method: "PATCH", body: JSON.stringify({ name, slug, intro, active }) });
      setMsg("Saved.");
      await reload();
    } catch (err) { setMsg(errText(err)); }
  }
  async function remove() {
    if (!window.confirm(`Delete the category "${cat.name}"?`)) return;
    try { await api(`/api/admin/merch/categories/${cat.id}`, { method: "DELETE" }); await reload(); } catch (err) { setMsg(errText(err)); }
  }
  return (
    <form className="merch-admin-form" onSubmit={(e) => void save(e)} data-testid="merch-category-editor">
      <div className="hp-row">
        <label className="merch-field"><span>Name</span><input value={name} onChange={(e) => setName(e.target.value)} required maxLength={80} /></label>
        <label className="merch-field"><span>Web address</span><input value={slug} onChange={(e) => setSlug(e.target.value)} maxLength={80} /></label>
        <label className="merch-check"><input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} /> Shown in the shop</label>
      </div>
      <div className="merch-body-head">
        <span>Top of the category page (markdown: design it like an article)</span>
        <button type="button" className="btn" onClick={() => setPreview((p) => !p)} aria-pressed={preview}>{preview ? "Edit" : "Preview"}</button>
      </div>
      {preview ? <Preview source={intro} /> : <textarea rows={8} value={intro} onChange={(e) => setIntro(e.target.value)} aria-label="Category page markdown" />}
      <div className="hp-row">
        <button type="submit" className="btn btn-primary">Save category</button>
        <button type="button" className="btn btn-danger" onClick={() => void remove()} disabled={cat.products.length > 0} title={cat.products.length > 0 ? "Move or delete its items first" : undefined}>Delete category</button>
      </div>
      <Flash msg={msg} />
    </form>
  );
}

function ProductsTab({ catalog, reload }: { catalog: AdminCatalog; reload: () => Promise<void> }) {
  const [catId, setCatId] = useState<number | null>(catalog.categories[0]?.id ?? null);
  const [editing, setEditing] = useState<AdminProduct | "new" | null>(null);
  const [newCat, setNewCat] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const cat = catalog.categories.find((c) => c.id === catId) ?? null;

  async function run(fn: () => Promise<unknown>) {
    setMsg(null);
    try { await fn(); await reload(); } catch (e) { setMsg(errText(e)); }
  }
  async function addCategory(e: FormEvent) {
    e.preventDefault();
    const name = newCat.trim();
    if (!name) return;
    setMsg(null);
    try {
      const made = await api<AdminCategory>("/api/admin/merch/categories", { method: "POST", body: JSON.stringify({ name }) });
      setNewCat("");
      setCatId(made.id);
      await reload();
    } catch (err) { setMsg(errText(err)); }
  }

  return (
    <div className="merch-admin-products">
      <section className="merch-admin-col" aria-label="Categories">
        <h2 className="hp-h3">Categories</h2>
        <ol className="hp-list">
          {catalog.categories.map((c, i) => (
            <li key={c.id} className="hp-item">
              <button type="button" className={`btn${c.id === catId ? " btn-primary" : ""}`} aria-pressed={c.id === catId} onClick={() => { setCatId(c.id); setEditing(null); }}>
                {c.name} <span className="home-dim">({c.products.length})</span>{!c.active && " · hidden"}
              </button>
              <span className="hp-tools">
                <button type="button" className="btn" disabled={i === 0} onClick={() => void run(() => api("/api/admin/merch/categories/order", { method: "PUT", body: JSON.stringify({ ids: moveIn(catalog.categories, i, -1).map((x) => x.id) }) }))} aria-label={`Move ${c.name} up`}>↑</button>
                <button type="button" className="btn" disabled={i === catalog.categories.length - 1} onClick={() => void run(() => api("/api/admin/merch/categories/order", { method: "PUT", body: JSON.stringify({ ids: moveIn(catalog.categories, i, 1).map((x) => x.id) }) }))} aria-label={`Move ${c.name} down`}>↓</button>
              </span>
            </li>
          ))}
        </ol>
        <form className="hp-row" onSubmit={(e) => void addCategory(e)}>
          <input value={newCat} onChange={(e) => setNewCat(e.target.value)} placeholder="New category name" aria-label="New category name" maxLength={80} />
          <button type="submit" className="btn">Add category</button>
        </form>
        <Flash msg={msg} />
      </section>

      <section className="merch-admin-col" aria-label="Selected category">
        {cat ? (
          <>
            <CategoryEditor key={cat.id} cat={cat} reload={reload} />
            <h2 className="hp-h3">Items in {cat.name}</h2>
            <p className="home-dim">Featured items show first. Otherwise the order here is the order in the shop.</p>
            <ol className="hp-list">
              {cat.products.map((p, i) => (
                <li key={p.id} className={`hp-item${p.active ? "" : " off"}`}>
                  <span className="hp-item-text"><b>{p.name}</b> <span className="home-dim">${usd(p.priceCents)}{p.stock !== null ? ` · ${p.stock} in stock` : ""}{!p.active ? " · not on sale" : ""}{p.featured ? " · featured" : ""}</span></span>
                  <span className="hp-tools">
                    <button type="button" className="btn" disabled={i === 0} onClick={() => void run(() => api("/api/admin/merch/products/order", { method: "PUT", body: JSON.stringify({ categoryId: cat.id, ids: moveIn(cat.products, i, -1).map((x) => x.id) }) }))} aria-label={`Move ${p.name} up`}>↑</button>
                    <button type="button" className="btn" disabled={i === cat.products.length - 1} onClick={() => void run(() => api("/api/admin/merch/products/order", { method: "PUT", body: JSON.stringify({ categoryId: cat.id, ids: moveIn(cat.products, i, 1).map((x) => x.id) }) }))} aria-label={`Move ${p.name} down`}>↓</button>
                    <button type="button" className="btn" onClick={() => void run(() => api(`/api/admin/merch/products/${p.id}`, { method: "PATCH", body: JSON.stringify({ featured: !p.featured }) }))} aria-pressed={p.featured}>{p.featured ? "Unfeature" : "Feature"}</button>
                    <button type="button" className="btn" onClick={() => setEditing(p)}>Edit</button>
                  </span>
                </li>
              ))}
            </ol>
            <button type="button" className="btn btn-primary" onClick={() => setEditing("new")}>New item</button>
            {editing && (
              <ProductEditor
                key={editing === "new" ? "new" : editing.id}
                product={editing === "new" ? null : editing}
                categories={catalog.categories}
                defaultCategoryId={cat.id}
                reload={reload}
                onClose={() => setEditing(null)}
              />
            )}
          </>
        ) : <p className="home-dim">Add a category first.</p>}
      </section>
    </div>
  );
}

// ---- Store: currencies, shipping, FAQ (each list is saved as a whole)

interface CRow { code: string; symbol: string; rate: string; active: boolean }
function CurrencyEditor({ initial, reload }: { initial: AdminCurrency[]; reload: () => Promise<void> }) {
  const [rows, setRows] = useState<CRow[]>(() => initial.map((c) => ({ code: c.code, symbol: c.symbol, rate: String(c.rate), active: c.active })));
  const [msg, setMsg] = useState<string | null>(null);
  async function save() {
    setMsg(null);
    try {
      const r = await api<{ count: number }>("/api/admin/merch/currencies", { method: "PUT", body: JSON.stringify({ items: rows.filter((x) => x.code.trim()).map((x) => ({ code: x.code, symbol: x.symbol, rate: Number(x.rate), active: x.active })) }) });
      setMsg(`Saved ${r.count} currencies. USD is always the base.`);
      await reload();
    } catch (err) { setMsg(errText(err)); }
  }
  return (
    <section className="merch-admin-block" aria-labelledby="mc-h">
      <h2 id="mc-h" className="hp-h3">Currencies</h2>
      <p className="home-dim">The rate is how many units of the currency one US dollar buys (for example EUR 0.92). USD is always there and is the base prices are typed in.</p>
      {rows.map((r, i) => (
        <div key={i} className="hp-row">
          <input value={r.code} onChange={(e) => setRows(rows.map((x, k) => (k === i ? { ...x, code: e.target.value.toUpperCase().slice(0, 3) } : x)))} placeholder="EUR" aria-label="Currency code" maxLength={3} />
          <input value={r.symbol} onChange={(e) => setRows(rows.map((x, k) => (k === i ? { ...x, symbol: e.target.value } : x)))} placeholder="€" aria-label="Symbol" maxLength={8} />
          <input value={r.rate} onChange={(e) => setRows(rows.map((x, k) => (k === i ? { ...x, rate: e.target.value } : x)))} inputMode="decimal" placeholder="0.92" aria-label="Units per USD" />
          <label className="merch-check"><input type="checkbox" checked={r.active} onChange={(e) => setRows(rows.map((x, k) => (k === i ? { ...x, active: e.target.checked } : x)))} /> On</label>
          <button type="button" className="btn btn-danger" onClick={() => setRows(rows.filter((_, k) => k !== i))}>Remove</button>
        </div>
      ))}
      <div className="hp-row">
        <button type="button" className="btn" onClick={() => setRows([...rows, { code: "", symbol: "", rate: "", active: true }])}>Add currency</button>
        <button type="button" className="btn btn-primary" onClick={() => void save()}>Save currencies</button>
      </div>
      <Flash msg={msg} />
    </section>
  );
}

/** One band per line: grams, then the price in USD ("1000, 19.39" is up to 1 kg for $19.39). Throws a sentence that names the bad line. */
function parseBands(text: string): { upToG: number; cents: number }[] {
  const out: { upToG: number; cents: number }[] = [];
  text.split("\n").forEach((raw, i) => {
    const line = raw.trim();
    if (!line) return;
    const m = /^(\d+)\s*[,;:=\s]\s*(\d+(?:\.\d{1,2})?)$/.exec(line);
    if (!m) throw new Error(`Weight band line ${i + 1} should be grams and a price, like 1000, 19.39`);
    out.push({ upToG: Number(m[1]), cents: Math.round(Number(m[2]) * 100) });
  });
  return out;
}

interface ZRow { name: string; countries: string; bands: string; packaging: string; freeOver: string }
function ShippingEditor({ initial, reload }: { initial: AdminZone[]; reload: () => Promise<void> }) {
  const [rows, setRows] = useState<ZRow[]>(() => initial.map((z) => ({
    name: z.name,
    countries: z.countries.split(",").join(", "),
    bands: z.bands.map((b) => `${b.upToG}, ${usd(b.cents)}`).join("\n"),
    packaging: String(z.packagingG),
    freeOver: usd(z.freeOverCents),
  })));
  const [msg, setMsg] = useState<string | null>(null);
  const patch = (i: number, p: Partial<ZRow>) => setRows(rows.map((x, k) => (k === i ? { ...x, ...p } : x)));
  async function save() {
    setMsg(null);
    try {
      const items = rows.map((r) => {
        const packagingG = Number(r.packaging.trim() || 0);
        if (!Number.isInteger(packagingG) || packagingG < 0) throw new Error(`Zone "${r.name || "without a name"}": the packaging is grams, zero or more.`);
        return {
          name: r.name,
          countries: r.countries,
          bands: parseBands(r.bands),
          packagingG,
          freeOverCents: r.freeOver.trim() === "" ? null : toCents(r.freeOver),
        };
      });
      await api("/api/admin/merch/shipping", { method: "PUT", body: JSON.stringify({ items }) });
      setMsg("Saved shipping.");
      await reload();
    } catch (err) { setMsg(errText(err)); }
  }
  return (
    <section className="merch-admin-block" aria-labelledby="ms-h">
      <h2 id="ms-h" className="hp-h3">Shipping zones</h2>
      <p className="home-dim">Country codes separated by commas (US, CA, GB). <b>*</b> means every country not listed in another zone. Postage is by weight: each band line is the heaviest parcel that price covers, lightest first (1000, 19.39 is up to 1 kg for $19.39). The parcel is the items' weights times their quantities, plus the packaging here. It is billed at the larger of that and its volumetric weight (length × width × height ÷ 5000). Blank free-over means shipping is never free.</p>
      {rows.map((r, i) => (
        <div key={i} className="merch-zone">
          <input value={r.name} onChange={(e) => patch(i, { name: e.target.value })} placeholder="Zone name" aria-label="Zone name" />
          <input value={r.countries} onChange={(e) => patch(i, { countries: e.target.value })} placeholder="US, CA" aria-label="Country codes" />
          <label className="merch-field"><span>Packaging added (g)</span><input value={r.packaging} onChange={(e) => patch(i, { packaging: e.target.value })} inputMode="numeric" /></label>
          <label className="merch-field"><span>Free over (USD)</span><input value={r.freeOver} onChange={(e) => patch(i, { freeOver: e.target.value })} inputMode="decimal" /></label>
          <label className="merch-field merch-zone-wide"><span>Weight bands: grams, price (USD), one per line</span><textarea rows={5} value={r.bands} onChange={(e) => patch(i, { bands: e.target.value })} /></label>
          <span className="hp-tools">
            <button type="button" className="btn" onClick={() => setRows(moveIn(rows, i, -1))} disabled={i === 0} aria-label="Move zone up">↑</button>
            <button type="button" className="btn" onClick={() => setRows(moveIn(rows, i, 1))} disabled={i === rows.length - 1} aria-label="Move zone down">↓</button>
            <button type="button" className="btn btn-danger" onClick={() => setRows(rows.filter((_, k) => k !== i))}>Remove</button>
          </span>
        </div>
      ))}
      <div className="hp-row">
        <button type="button" className="btn" onClick={() => setRows([...rows, { name: "", countries: "", bands: "", packaging: "0", freeOver: "" }])}>Add zone</button>
        <button type="button" className="btn btn-primary" onClick={() => void save()}>Save shipping</button>
      </div>
      {rows.some((r) => r.countries.trim()) && <p className="home-dim">Ships to: {rows.flatMap((r) => r.countries.split(/[\s,]+/)).filter((c) => /^[A-Za-z]{2}$/.test(c)).map((c) => countryName(c.toUpperCase())).join(", ") || "nothing yet"}.</p>}
      <Flash msg={msg} />
    </section>
  );
}

interface FRow { question: string; answer: string }
function FaqEditor({ initial, reload }: { initial: AdminFaq[]; reload: () => Promise<void> }) {
  const [rows, setRows] = useState<FRow[]>(() => initial.map((f) => ({ question: f.question, answer: f.answer })));
  const [msg, setMsg] = useState<string | null>(null);
  async function save() {
    setMsg(null);
    try {
      await api("/api/admin/merch/faq", { method: "PUT", body: JSON.stringify({ items: rows }) });
      setMsg("Saved the questions.");
      await reload();
    } catch (err) { setMsg(errText(err)); }
  }
  return (
    <section className="merch-admin-block" aria-labelledby="mf-h">
      <h2 id="mf-h" className="hp-h3">Questions (FAQ)</h2>
      <p className="home-dim">Plain text. Line breaks in an answer are kept.</p>
      {rows.map((r, i) => (
        <div key={i} className="merch-zone">
          <input value={r.question} onChange={(e) => setRows(rows.map((x, k) => (k === i ? { ...x, question: e.target.value } : x)))} placeholder="Question" aria-label="Question" maxLength={300} />
          <textarea rows={3} value={r.answer} onChange={(e) => setRows(rows.map((x, k) => (k === i ? { ...x, answer: e.target.value } : x)))} placeholder="Answer" aria-label="Answer" maxLength={4000} />
          <span className="hp-tools">
            <button type="button" className="btn" onClick={() => setRows(moveIn(rows, i, -1))} disabled={i === 0} aria-label="Move question up">↑</button>
            <button type="button" className="btn" onClick={() => setRows(moveIn(rows, i, 1))} disabled={i === rows.length - 1} aria-label="Move question down">↓</button>
            <button type="button" className="btn btn-danger" onClick={() => setRows(rows.filter((_, k) => k !== i))}>Remove</button>
          </span>
        </div>
      ))}
      <div className="hp-row">
        <button type="button" className="btn" onClick={() => setRows([...rows, { question: "", answer: "" }])}>Add question</button>
        <button type="button" className="btn btn-primary" onClick={() => void save()}>Save questions</button>
      </div>
      <Flash msg={msg} />
    </section>
  );
}

function StoreTab({ catalog, reload }: { catalog: AdminCatalog; reload: () => Promise<void> }) {
  // Each list remounts when the catalog reloads, so it shows what was saved.
  const v = JSON.stringify(catalog.currencies) + JSON.stringify(catalog.zones) + JSON.stringify(catalog.faq);
  return (
    <div className="merch-admin-store" key={v}>
      <CurrencyEditor initial={catalog.currencies} reload={reload} />
      <ShippingEditor initial={catalog.zones} reload={reload} />
      <FaqEditor initial={catalog.faq} reload={reload} />
    </div>
  );
}

// ---- Codes: discount codes and gift cards

function CodesTab() {
  const [discounts, setDiscounts] = useState<AdminDiscount[]>([]);
  const [gifts, setGifts] = useState<AdminGift[]>([]);
  const [msg, setMsg] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [kind, setKind] = useState<"percent" | "fixed">("percent");
  const [value, setValue] = useState("");
  const [minUsd, setMinUsd] = useState("");
  const [maxUses, setMaxUses] = useState("");
  const [expires, setExpires] = useState("");
  const [giftUsd, setGiftUsd] = useState("");
  const [giftNote, setGiftNote] = useState("");
  const [issued, setIssued] = useState<string | null>(null);

  const load = () => api<{ discounts: AdminDiscount[]; giftCards: AdminGift[] }>("/api/admin/merch/discounts")
    .then((r) => { setDiscounts(r.discounts); setGifts(r.giftCards); })
    .catch((e) => setMsg(errText(e)));
  useEffect(() => { void load(); }, []);

  async function addDiscount(e: FormEvent) {
    e.preventDefault();
    setMsg(null);
    const v = kind === "percent" ? Number(value) : toCents(value);
    try {
      await api("/api/admin/merch/discounts", { method: "POST", body: JSON.stringify({
        code, kind, value: v, minSubtotalCents: toCents(minUsd) ?? 0, maxUses: maxUses.trim() === "" ? null : Number(maxUses), expiresAt: expires ? new Date(expires + "T23:59:59").toISOString() : null,
      }) });
      setCode(""); setValue(""); setMinUsd(""); setMaxUses(""); setExpires("");
      await load();
    } catch (err) { setMsg(errText(err)); }
  }
  async function issue(e: FormEvent) {
    e.preventDefault();
    setMsg(null);
    setIssued(null);
    try {
      const g = await api<AdminGift>("/api/admin/merch/gift-cards", { method: "POST", body: JSON.stringify({ amountCents: toCents(giftUsd), note: giftNote }) });
      setIssued(g.code);
      setGiftUsd(""); setGiftNote("");
      await load();
    } catch (err) { setMsg(errText(err)); }
  }
  async function patch(path: string, body: unknown) {
    setMsg(null);
    try { await api(path, { method: "PATCH", body: JSON.stringify(body) }); await load(); } catch (err) { setMsg(errText(err)); }
  }

  return (
    <div className="merch-admin-codes">
      <section className="merch-admin-block" aria-labelledby="md-h">
        <h2 id="md-h" className="hp-h3">Discount codes</h2>
        <form className="merch-admin-form" onSubmit={(e) => void addDiscount(e)}>
          <div className="hp-row">
            <label className="merch-field"><span>Code</span><input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="SUMMER10" required maxLength={40} /></label>
            <label className="merch-field"><span>Kind</span>
              <select value={kind} onChange={(e) => setKind(e.target.value as "percent" | "fixed")}><option value="percent">Percent off</option><option value="fixed">Fixed amount (USD)</option></select>
            </label>
            <label className="merch-field"><span>{kind === "percent" ? "Percent (1-100)" : "Amount (USD)"}</span><input value={value} onChange={(e) => setValue(e.target.value)} inputMode="decimal" required /></label>
          </div>
          <div className="hp-row">
            <label className="merch-field"><span>Minimum cart (USD)</span><input value={minUsd} onChange={(e) => setMinUsd(e.target.value)} inputMode="decimal" placeholder="none" /></label>
            <label className="merch-field"><span>Max uses</span><input value={maxUses} onChange={(e) => setMaxUses(e.target.value)} inputMode="numeric" placeholder="unlimited" /></label>
            <label className="merch-field"><span>Expires</span><input type="date" value={expires} onChange={(e) => setExpires(e.target.value)} /></label>
            <button type="submit" className="btn btn-primary">Add code</button>
          </div>
        </form>
        <ul className="hp-list">
          {discounts.map((d) => (
            <li key={d.id} className="hp-item">
              <span className="hp-item-text"><b>{d.code}</b> <span className="home-dim">{d.kind === "percent" ? `${d.value}% off` : `${money(d.value, { code: "USD", symbol: "$", rate: 1 })} off`}{d.minSubtotalCents ? ` · min ${money(d.minSubtotalCents, { code: "USD", symbol: "$", rate: 1 })}` : ""} · used {d.uses}{d.maxUses !== null ? ` of ${d.maxUses}` : ""}{d.expiresAt ? ` · until ${d.expiresAt.slice(0, 10)}` : ""}</span></span>
              <label className="merch-check"><input type="checkbox" checked={d.active} onChange={(e) => void patch(`/api/admin/merch/discounts/${d.id}`, { active: e.target.checked })} /> On</label>
              <button type="button" className="btn btn-danger" onClick={() => { if (window.confirm(`Delete ${d.code}?`)) void api(`/api/admin/merch/discounts/${d.id}`, { method: "DELETE" }).then(load).catch((e) => setMsg(errText(e))); }}>Delete</button>
            </li>
          ))}
        </ul>
      </section>

      <section className="merch-admin-block" aria-labelledby="mg-h">
        <h2 id="mg-h" className="hp-h3">Gift cards</h2>
        <form className="merch-admin-form" onSubmit={(e) => void issue(e)}>
          <div className="hp-row">
            <label className="merch-field"><span>Amount (USD)</span><input value={giftUsd} onChange={(e) => setGiftUsd(e.target.value)} inputMode="decimal" required /></label>
            <label className="merch-field"><span>Note (for you)</span><input value={giftNote} onChange={(e) => setGiftNote(e.target.value)} maxLength={200} /></label>
            <button type="submit" className="btn btn-primary">Issue gift card</button>
          </div>
        </form>
        {issued && <p role="status">New gift card: <b>{issued}</b></p>}
        <ul className="hp-list">
          {gifts.map((g) => (
            <GiftRow key={g.id} g={g} onPatch={(body) => patch(`/api/admin/merch/gift-cards/${g.id}`, body)} />
          ))}
        </ul>
      </section>
      <Flash msg={msg} />
    </div>
  );
}

function GiftRow({ g, onPatch }: { g: AdminGift; onPatch: (body: unknown) => Promise<void> }) {
  const [bal, setBal] = useState(usd(g.balanceCents));
  return (
    <li className="hp-item">
      <span className="hp-item-text"><b>{g.code}</b> <span className="home-dim">of {money(g.initialCents, { code: "USD", symbol: "$", rate: 1 })}{g.note ? ` · ${g.note}` : ""}</span></span>
      <label className="merch-field"><span>Balance (USD)</span><input value={bal} onChange={(e) => setBal(e.target.value)} inputMode="decimal" aria-label={`Balance of ${g.code}`} /></label>
      <button type="button" className="btn" onClick={() => { const c = toCents(bal); if (c !== null) void onPatch({ balanceCents: c }); }}>Set balance</button>
      <label className="merch-check"><input type="checkbox" checked={g.active} onChange={(e) => void onPatch({ active: e.target.checked })} /> On</label>
    </li>
  );
}

// ---- Orders

function OrdersTab() {
  const [orders, setOrders] = useState<AdminOrder[] | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const load = () => api<AdminOrder[]>("/api/admin/merch/orders").then(setOrders).catch((e) => { setMsg(errText(e)); setOrders([]); });
  useEffect(() => { void load(); }, []);
  async function setStatus(o: AdminOrder, status: string) {
    if (status === "cancelled" && !window.confirm(`Cancel ${o.number}? Its stock, discount use and gift card balance go back.`)) return;
    setMsg(null);
    try { await api(`/api/admin/merch/orders/${o.id}`, { method: "PATCH", body: JSON.stringify({ status }) }); await load(); } catch (e) { setMsg(errText(e)); }
  }
  if (orders === null) return <p className="home-dim">Loading…</p>;
  if (orders.length === 0) return <p className="home-dim">No orders yet.</p>;
  return (
    <div className="merch-admin-orders">
      <ul className="hp-list">
        {orders.map((o) => (
          <li key={o.id} className="hp-item merch-order">
            <span className="hp-item-text">
              <b>{o.number}</b> <span className="home-dim">{new Date(o.createdAt).toLocaleString()} · {o.name} · {o.email} · {countryName(o.country)}</span>
              <br /><span className="home-dim">{o.items.map((i) => `${i.qty} × ${i.name}${i.couponCode ? ` (code ${i.couponCode})` : ""}`).join(", ")}{o.discountCode ? ` · code ${o.discountCode}` : ""}{o.giftCode ? ` · gift card ${o.giftCode}` : ""}</span>
              <br /><span className="merch-order-address">{o.address}</span>
            </span>
            <b className="merch-price">{money(o.totalCents, { code: o.currency, symbol: "", rate: o.rate })}</b>
            <select value={o.status} onChange={(e) => void setStatus(o, e.target.value)} disabled={o.status === "cancelled"} aria-label={`Status of ${o.number}`}>
              {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </li>
        ))}
      </ul>
      <Flash msg={msg} />
    </div>
  );
}

// ---- The page

type Tab = "products" | "store" | "codes" | "orders";
const TABS: { id: Tab; label: string }[] = [
  { id: "products", label: "Items & categories" },
  { id: "store", label: "Currencies, shipping, FAQ" },
  { id: "codes", label: "Codes & gift cards" },
  { id: "orders", label: "Orders" },
];

export function MerchAdminPage() {
  const [tab, setTab] = useState<Tab>("products");
  const [catalog, setCatalog] = useState<AdminCatalog | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const reload = () => api<AdminCatalog>("/api/admin/merch/catalog").then((c) => { setCatalog(c); setErr(null); }).catch((e) => setErr(errText(e)));
  useEffect(() => { void reload(); }, []);

  return (
    <div className="hp-admin merch-admin" data-testid="merch-admin">
      <h1>Merch</h1>
      <nav className="hp-tabs" aria-label="Merch editor sections">
        {TABS.map((t) => <button key={t.id} type="button" className="btn" aria-pressed={tab === t.id} onClick={() => setTab(t.id)}>{t.label}</button>)}
      </nav>
      {err && <p className="an-err" role="alert">{err}</p>}
      {!catalog ? <p className="home-dim">Loading…</p> : (
        <>
          {tab === "products" && <ProductsTab catalog={catalog} reload={reload} />}
          {tab === "store" && <StoreTab catalog={catalog} reload={reload} />}
        </>
      )}
      {tab === "codes" && <CodesTab />}
      {tab === "orders" && <OrdersTab />}
    </div>
  );
}
