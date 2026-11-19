import { useEffect, useState, type ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api, ApiError } from "../../lib/api";
import { renderArticle } from "../ArticleView";
import { ELSEWHERE, countryName, money, pickCurrency, shipToOptions, useMerchCart, useMerchCountry, useMerchCurrency, weightLabel, type CartLine, type MerchCatalog, type MerchCurrency, type MerchQuote } from "../../lib/merch";

/** The shop's frame: the bar (the brand, the category links, the cart icon, the currency choice) unless the page brings its own title (`bar={false}`). */
export function MerchFrame({ catalog, children, bar = true }: { catalog: MerchCatalog | null; children: ReactNode; bar?: boolean }) {
  return (
    <div className="merch-page" data-testid="merch">
      {bar && <MerchHeader catalog={catalog} />}
      <main className="merch-main">{children}</main>
    </div>
  );
}

export function MerchHeader({ catalog }: { catalog: MerchCatalog | null }) {
  return (
    <header className="merch-head">
      <Link to="/merch" className="merch-brand">Merch from Space</Link>
      <nav className="merch-nav" aria-label="Merch sections">
        {catalog?.categories.map((c) => <Link key={c.slug} to={`/merch/${c.slug}`}>{c.name}</Link>)}
        <MerchCartIcon />
      </nav>
      {catalog && <MerchCurrencySelect catalog={catalog} />}
    </header>
  );
}

/** The cart as a bag icon, with the number of items in it when there are some. */
export function MerchCartIcon({ className }: { className?: string }) {
  const lines = useMerchCart((s) => s.lines);
  const count = lines.reduce((n, l) => n + l.qty, 0);
  return (
    <Link to="/merch/cart" className={`merch-cart-icon${className ? ` ${className}` : ""}`} aria-label={count > 0 ? `Cart, ${count} in it` : "Cart"} title="Cart" data-testid="merch-cart-icon">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false"><path d="M5 8h14l-1.1 11.1a2 2 0 0 1-2 1.9H8.1a2 2 0 0 1-2-1.9L5 8z" /><path d="M9 8V6.5a3 3 0 0 1 6 0V8" /></svg>
      {count > 0 && <em aria-hidden="true">{count}</em>}
    </Link>
  );
}

/** The currency choice. Shown only when the shop sells in more than one. */
export function MerchCurrencySelect({ catalog }: { catalog: MerchCatalog }) {
  const code = useMerchCurrency((s) => s.code);
  const setCode = useMerchCurrency((s) => s.set);
  if (catalog.currencies.length < 2) return null;
  const cur = pickCurrency(catalog, code);
  return (
    <label className="merch-cur">
      <span className="sr-only">Currency</span>
      <select value={cur.code} onChange={(e) => setCode(e.target.value)} data-testid="merch-currency">
        {catalog.currencies.map((c) => <option key={c.code} value={c.code}>{c.code}</option>)}
      </select>
    </label>
  );
}

/** Admin-written text: the same article design as the Log. */
export function MerchMarkdown({ source }: { source: string }) {
  const navigate = useNavigate();
  return <div className="merch-prose">{renderArticle(source, (p) => navigate(p))}</div>;
}

export interface QuoteBody { lines: CartLine[]; country: string; currency: string; discountCode?: string; giftCode?: string }
/** The server's price for a cart: the browser asks, and shows what comes back. Quiet for a moment after each change. */
export function useQuote(body: QuoteBody | null): { quote: MerchQuote | null; error: string | null; busy: boolean } {
  const [state, setState] = useState<{ quote: MerchQuote | null; error: string | null; busy: boolean }>({ quote: null, error: null, busy: false });
  const key = body ? JSON.stringify(body) : "";
  useEffect(() => {
    if (!body) { setState({ quote: null, error: null, busy: false }); return; }
    let on = true;
    setState((s) => ({ ...s, busy: true }));
    const t = window.setTimeout(() => {
      api<MerchQuote>("/api/merch/quote", { method: "POST", body: key })
        .then((q) => on && setState({ quote: q, error: null, busy: false }))
        .catch((e) => on && setState({ quote: null, error: e instanceof ApiError ? e.message : "Couldn't price the order.", busy: false }));
    }, 220);
    return () => { on = false; window.clearTimeout(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the key is the body, as text
  }, [key]);
  return state;
}

/** Shipping by country. With things in the cart it is the price for them; without, the zone's rates. */
export function ShippingCalc({ catalog }: { catalog: MerchCatalog }) {
  const code = useMerchCurrency((s) => s.code);
  const cur = pickCurrency(catalog, code);
  const options = shipToOptions(catalog);
  const country = useMerchCountry((s) => s.code);
  const setCountry = useMerchCountry((s) => s.set);
  const lines = useMerchCart((s) => s.lines);
  const selected = options.some((o) => o.code === country) ? country : "";
  const zone = selected ? catalog.zones.find((z) => z.countries.includes(selected)) ?? catalog.zones.find((z) => z.countries.includes("*")) ?? null : null;
  const q = useQuote(lines.length && selected ? { lines, country: selected, currency: cur.code } : null);
  if (options.length === 0) return null;
  return (
    <section className="merch-calc" aria-labelledby="merch-calc-h" data-testid="merch-calc">
      <h2 id="merch-calc-h" className="merch-h2">Shipping</h2>
      <label className="merch-field">
        <span>Ship to</span>
        <select value={selected} onChange={(e) => setCountry(e.target.value)}>
          <option value="">Choose a country</option>
          {options.map((o) => <option key={o.code} value={o.code}>{o.name}</option>)}
        </select>
      </label>
      {!selected && <p className="home-dim">Choose a country to see the shipping price.</p>}
      {selected && lines.length === 0 && zone && (
        <p>
          {zone.bands.length > 0
            ? `Postage depends on the weight of your order: ${zone.bands.map((b) => `up to ${weightLabel(b.upToG)} ${money(b.cents, cur)}`).join(", ")}.`
            : "Postage for this zone isn't set up yet."}
          {zone.freeOverCents !== null ? ` Free over ${money(zone.freeOverCents, cur)}.` : ""}
        </p>
      )}
      {selected && lines.length > 0 && q.quote && (
        <p>Shipping to {countryName(selected)} for your cart: <b>{q.quote.shippingCents === 0 ? "Free" : money(q.quote.shippingCents, cur)}</b></p>
      )}
      {q.error && <p className="an-err" role="alert">{q.error}</p>}
    </section>
  );
}
