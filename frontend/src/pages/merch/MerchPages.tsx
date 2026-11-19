import { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api } from "../../lib/api";
import { useDocumentTitle } from "../../lib/useDocumentTitle";
import { MAX_QTY, money, pickCurrency, useCatalog, useMerchCart, useMerchCurrency, type MerchCurrency, type MerchProductCard, type MerchProductDetail } from "../../lib/merch";
import { MerchFrame, MerchMarkdown, ShippingCalc } from "../../components/merch/MerchShell";
import { MerchStrip } from "../../components/merch/MerchStrip";

/** The shop's front: every item in a sliding row, the categories as tiles, shipping, and the questions people ask. */
export function MerchHomePage() {
  useDocumentTitle("Merch");
  const { catalog, failed } = useCatalog();
  const cur = pickCurrency(catalog, useMerchCurrency((s) => s.code));
  const [items, setItems] = useState<MerchProductCard[] | null>(null);
  useEffect(() => {
    let on = true;
    api<{ products: MerchProductCard[] }>("/api/merch/products")
      .then((r) => on && setItems(r.products))
      .catch(() => on && setItems([]));
    return () => { on = false; };
  }, []);
  if (!catalog) {
    return <MerchFrame catalog={null}><p className="home-dim" role="status">{failed ? "Couldn't load the shop. Reload to try again." : "Loading…"}</p></MerchFrame>;
  }
  return (
    <MerchFrame catalog={catalog}>
      <section className="merch-hero">
        <h1>Exomusica merch</h1>
        <p className="home-lede">Clothes and small collectibles from the crew. Slide through everything, or pick a category.</p>
      </section>
      {items && items.length > 0 && (
        <section className="merch-all" aria-labelledby="merch-all-h">
          <h2 id="merch-all-h" className="merch-h2">All items</h2>
          <MerchStrip items={items} cur={cur} />
        </section>
      )}
      {catalog.categories.length === 0 ? <p className="home-dim">Nothing in the shop yet.</p> : (
        <ul className="merch-tiles">
          {catalog.categories.map((c) => (
            <li key={c.slug}>
              <Link to={`/merch/${c.slug}`} className="merch-tile">
                <b>{c.name}</b>
                <span className="home-dim">{c.count} {c.count === 1 ? "item" : "items"}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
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

type Sort = "featured" | "price-asc" | "price-desc";
interface CategoryData { category: { slug: string; name: string; intro: string }; products: MerchProductCard[] }

/** A category: its designed top section, its items (featured first, or by price), and the other categories to switch to. */
export function MerchCategoryPage() {
  const { slug = "" } = useParams();
  const { catalog } = useCatalog();
  const [data, setData] = useState<CategoryData | null>(null);
  const [missing, setMissing] = useState(false);
  const [sort, setSort] = useState<Sort>("featured");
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

  const products = useMemo(() => {
    if (!data) return [];
    const list = [...data.products];
    if (sort === "price-asc") list.sort((a, b) => a.priceCents - b.priceCents);
    if (sort === "price-desc") list.sort((a, b) => b.priceCents - a.priceCents);
    return list;
  }, [data, sort]);

  if (missing) {
    return <MerchFrame catalog={catalog}><p>That category isn't in the shop.</p><Link to="/merch">Back to the shop</Link></MerchFrame>;
  }
  if (!data) return <MerchFrame catalog={catalog}><p className="home-dim" role="status">Loading…</p></MerchFrame>;

  return (
    <MerchFrame catalog={catalog}>
      <nav className="merch-crumbs" aria-label="Breadcrumb"><Link to="/merch">Merch</Link> / <span>{data.category.name}</span></nav>
      <h1 className="merch-title">{data.category.name}</h1>
      {data.category.intro && <MerchMarkdown source={data.category.intro} />}
      <div className="merch-toolbar">
        <nav className="merch-chips" aria-label="Filter by category">
          {catalog?.categories.map((c) => (
            <Link key={c.slug} to={`/merch/${c.slug}`} className={`merch-chip${c.slug === slug ? " is-on" : ""}`} aria-current={c.slug === slug ? "page" : undefined}>{c.name}</Link>
          ))}
        </nav>
        <label className="merch-sort">
          <span>Sort</span>
          <select value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
            <option value="featured">Featured first</option>
            <option value="price-asc">Price: low to high</option>
            <option value="price-desc">Price: high to low</option>
          </select>
        </label>
      </div>
      {products.length === 0 ? <p className="home-dim">Nothing here yet.</p> : (
        <ul className="merch-grid">{products.map((p) => <ProductCard key={p.slug} p={p} cur={cur} />)}</ul>
      )}
    </MerchFrame>
  );
}

/** One item: its pictures, price, stock, the add-to-cart row, and its designed page. */
export function MerchProductPage() {
  const { slug = "" } = useParams();
  const { catalog } = useCatalog();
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
    </MerchFrame>
  );
}

