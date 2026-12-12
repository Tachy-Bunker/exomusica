import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api } from "../../lib/api";
import { useDocumentTitle } from "../../lib/useDocumentTitle";
import { useIsDesktop } from "../../lib/useIsDesktop";
import { MAX_QTY, money, pickCurrency, useCatalog, useMerchCart, useMerchCurrency, useProducts, type MerchCatalog, type MerchCurrency, type MerchProductCard, type MerchProductDetail } from "../../lib/merch";
import { MerchCartIcon, MerchCurrencySelect, MerchFrame, MerchMarkdown, ShippingCalc } from "../../components/merch/MerchShell";
import { MerchStrip, type ShelfItem } from "../../components/merch/MerchStrip";

/** A shop item as a slide: its picture, its name and price, and a click opens its page. */
export function shopShelfItem(p: MerchProductCard, cur: MerchCurrency): ShelfItem {
  return { key: p.slug, name: p.name, href: `/merch/product/${p.slug}`, image: p.images[0] ?? null, caption: money(p.priceCents, cur), featured: p.featured, soldOut: p.soldOut };
}

/** The items in the order they came (the shop's category order), gathered under their category. */
function byCategory(items: MerchProductCard[]): { slug: string; name: string; items: MerchProductCard[] }[] {
  const groups: { slug: string; name: string; items: MerchProductCard[] }[] = [];
  for (const p of items) {
    const slug = p.category?.slug ?? "";
    let g = groups.find((x) => x.slug === slug);
    if (!g) { g = { slug, name: p.category?.name ?? "Merch", items: [] }; groups.push(g); }
    g.items.push(p);
  }
  return groups;
}

/** The shop's categories: each one a slideshow of its items, and the category links below all of them (as on an item's page). */
export function ShopCategories({ catalog, items, cur }: { catalog: MerchCatalog; items: MerchProductCard[] | null; cur: MerchCurrency }) {
  return (
    <>
      {byCategory(items ?? []).map((g) => (
        <section key={g.slug} className="merch-all" aria-labelledby={`merch-cat-${g.slug}`}>
          <h2 id={`merch-cat-${g.slug}`} className="merch-h2"><Link to={`/merch/${g.slug}`}>{g.name}</Link></h2>
          <MerchStrip items={g.items.map((p) => shopShelfItem(p, cur))} label={`${g.name}, items`} />
        </section>
      ))}
      {catalog.categories.length > 0 && (
        <nav className="merch-chips merch-chips-foot" aria-label="Categories">
          {catalog.categories.map((c) => <Link key={c.slug} to={`/merch/${c.slug}`} className="merch-chip">{c.name}</Link>)}
        </nav>
      )}
    </>
  );
}

/** Shipping by country, and the questions people ask. Shared by the Merch front and the Workshop. */
export function ShopFooter({ catalog }: { catalog: MerchCatalog }) {
  return (
    <>
      <ShippingCalc catalog={catalog} />
      {catalog.faq.length > 0 && (
        <section className="merch-faq" aria-labelledby="merch-faq-h">
          <h2 id="merch-faq-h" className="merch-h2">Questions</h2>
          {catalog.faq.map((f) => (
            <details key={f.question} className="merch-faq-item">
              <summary>{f.question}</summary>
              <p>{f.answer}</p>
            </details>
          ))}
        </section>
      )}
    </>
  );
}

/** The shop's front: the title, the categories as slideshows of their items, the category links, shipping and the questions. */
export function MerchHomePage() {
  useDocumentTitle("Merch");
  const { catalog, failed } = useCatalog();
  const cur = pickCurrency(catalog, useMerchCurrency((s) => s.code));
  const items = useProducts();
  if (!catalog) {
    return <MerchFrame catalog={null}><p className="home-dim" role="status">{failed ? "Couldn't load the shop. Reload to try again." : "Loading…"}</p></MerchFrame>;
  }
  return (
    <MerchFrame catalog={catalog} bar={false}>
      <section className="merch-hero">
        <div className="merch-hero-row">
          <h1>Merch from Space</h1>
          <MerchCartIcon className="merch-hero-cart" />
        </div>
        <p className="merch-hero-sub">∻ to support the art research ∻</p>
        <MerchCurrencySelect catalog={catalog} />
      </section>
      {catalog.categories.length === 0 && <p className="home-dim">Nothing in the shop yet.</p>}
      <ShopCategories catalog={catalog} items={items} cur={cur} />
      <ShopFooter catalog={catalog} />
    </MerchFrame>
  );
}

function ProductCard({ p, cur }: { p: MerchProductCard; cur: MerchCurrency }) {
  const add = useMerchCart((s) => s.add);
  const [added, setAdded] = useState(false);
  return (
    <li className="merch-card">
      <Link to={`/merch/product/${p.slug}`} className="merch-card-art" aria-label={p.name}>
        {p.images[0] ? <img src={p.images[0]} alt="" loading="lazy" decoding="async" /> : <span className="merch-card-blank" aria-hidden="true">{p.name.slice(0, 1)}</span>}
        {p.featured && <span className="merch-badge">Featured</span>}
        {p.soldOut && <span className="merch-badge merch-badge-out">Sold out</span>}
      </Link>
      <div className="merch-card-text">
        <Link to={`/merch/product/${p.slug}`} className="merch-card-name">{p.name}</Link>
        <span className="merch-price">{money(p.priceCents, cur)}</span>
        {p.summary && <span className="home-dim">{p.summary}</span>}
      </div>
      <button type="button" className="btn" disabled={p.soldOut} onClick={() => { add(p.slug); setAdded(true); }}>
        {p.soldOut ? "Sold out" : added ? "Added" : "Add to cart"}
      </button>
    </li>
  );
}

interface CategoryData { category: { slug: string; name: string; intro: string }; products: MerchProductCard[] }

/** A category: its name and designed top section, its items two to a row (featured first), and the other categories to switch to. */
export function MerchCategoryPage() {
  const { slug = "" } = useParams();
  const { catalog } = useCatalog();
  const [data, setData] = useState<CategoryData | null>(null);
  const [missing, setMissing] = useState(false);
  const cur = pickCurrency(catalog, useMerchCurrency((s) => s.code));
  useDocumentTitle(data?.category.name ?? "Merch");

  useEffect(() => {
    let on = true;
    setData(null);
    setMissing(false);
    api<CategoryData>(`/api/merch/categories/${encodeURIComponent(slug)}`)
      .then((d) => on && setData(d))
      .catch(() => on && setMissing(true));
    return () => { on = false; };
  }, [slug]);

  if (missing) {
    return <MerchFrame catalog={catalog}><p>That category isn't in the shop.</p><Link to="/merch">Back to the shop</Link></MerchFrame>;
  }
  if (!data) return <MerchFrame catalog={catalog}><p className="home-dim" role="status">Loading…</p></MerchFrame>;

  return (
    <MerchFrame catalog={catalog}>
      <div className="merch-category-top">
        <h1 className="merch-title">{data.category.name}</h1>
        {data.category.intro && <MerchMarkdown source={data.category.intro} />}
        <nav className="merch-chips" aria-label="Categories">
          {catalog?.categories.map((c) => (
            <Link key={c.slug} to={`/merch/${c.slug}`} className={`merch-chip${c.slug === slug ? " is-on" : ""}`} aria-current={c.slug === slug ? "page" : undefined}>{c.name}</Link>
          ))}
        </nav>
      </div>
      {data.products.length === 0 ? <p className="home-dim">Nothing here yet.</p> : (
        <ul className="merch-grid">{data.products.map((p) => <ProductCard key={p.slug} p={p} cur={cur} />)}</ul>
      )}
    </MerchFrame>
  );
}

/** One item: its pictures, price, stock, the add-to-cart row, and its designed page. Beside it (at the bottom on a phone) every item in the shop slides by. */
export function MerchProductPage() {
  const { slug = "" } = useParams();
  const { catalog } = useCatalog();
  const items = useProducts();
  const isDesktop = useIsDesktop();
  const [p, setP] = useState<MerchProductDetail | null>(null);
  const [missing, setMissing] = useState(false);
  const [shot, setShot] = useState(0);
  const [qty, setQty] = useState(1);
  const add = useMerchCart((s) => s.add);
  const inCart = useMerchCart((s) => s.lines.find((l) => l.slug === slug)?.qty ?? 0);
  const code = useMerchCurrency((s) => s.code);
  useDocumentTitle(p?.name ?? "Merch");

  useEffect(() => {
    let on = true;
    setP(null);
    setMissing(false);
    setShot(0);
    setQty(1);
    api<{ product: MerchProductDetail }>(`/api/merch/products/${encodeURIComponent(slug)}`)
      .then((r) => on && setP(r.product))
      .catch(() => on && setMissing(true));
    return () => { on = false; };
  }, [slug]);

  if (missing) {
    return <MerchFrame catalog={catalog}><p>That item isn't in the shop.</p><Link to="/merch">Back to the shop</Link></MerchFrame>;
  }
  if (!p) return <MerchFrame catalog={catalog}><p className="home-dim" role="status">Loading…</p></MerchFrame>;

  const cur = pickCurrency(catalog, code);
  const left = p.stock === null ? MAX_QTY : Math.max(0, Math.min(MAX_QTY, p.stock - inCart));
  return (
    <MerchFrame catalog={catalog}>
      <nav className="merch-crumbs merch-crumbs-centre" aria-label="Breadcrumb">
        <Link to="/merch">Merch</Link> / <Link to={`/merch/${p.category.slug}`}>{p.category.name}</Link> / <span>{p.name}</span>
      </nav>
      <div className="merch-item-layout">
        <div className="merch-item-main">
          <div className="merch-product">
            <div className="merch-gallery">
              {p.images.length > 0
                ? <img className="merch-shot" src={p.images[shot]} alt={p.name} decoding="async" />
                : <div className="merch-card-blank merch-shot" aria-hidden="true">{p.name.slice(0, 1)}</div>}
              {p.images.length > 1 && (
                <div className="merch-thumbs">
                  {p.images.map((u, i) => (
                    <button key={u} type="button" aria-pressed={i === shot} aria-label={`Picture ${i + 1}`} onClick={() => setShot(i)}>
                      <img src={u} alt="" loading="lazy" decoding="async" />
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div className="merch-buy">
              <h1 className="merch-title">{p.name}</h1>
              <p className="merch-price big">{money(p.priceCents, cur)}</p>
              {p.summary && <p className="home-lede">{p.summary}</p>}
              {p.soldOut || p.stock === 0 ? <p className="merch-out">Sold out</p> : (
                <>
                  {p.stock !== null && p.stock <= 5 && <p className="home-dim">Only {p.stock} left.</p>}
                  <div className="merch-add">
                    <label className="merch-field">
                      <span>Quantity</span>
                      <select value={Math.min(qty, Math.max(1, left))} onChange={(e) => setQty(Number(e.target.value))} disabled={left === 0}>
                        {Array.from({ length: Math.max(1, left) }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n}</option>)}
                      </select>
                    </label>
                    <button type="button" className="btn btn-primary" disabled={left === 0} onClick={() => add(p.slug, Math.min(qty, left))}>
                      {left === 0 && inCart > 0 ? "All in your cart" : "Add to cart"}
                    </button>
                  </div>
                  {inCart > 0 && <p className="home-dim">{inCart} in your cart. <Link to="/merch/cart">View cart</Link></p>}
                </>
              )}
            </div>
          </div>
          {p.body && <div className="merch-item-body"><MerchMarkdown source={p.body} /></div>}
        </div>
        {items && items.length > 0 && (
          <aside className="merch-item-side">
            <h2 className="merch-h2">All items</h2>
            <MerchStrip items={items.map((i) => shopShelfItem(i, cur))} vertical={isDesktop} label="All items" />
          </aside>
        )}
      </div>
    </MerchFrame>
  );
}
