import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { api, ApiError } from "../../lib/api";
import { useDocumentTitle } from "../../lib/useDocumentTitle";
import { MAX_QTY, isResourceLine, money, pickCurrency, resourceIdOf, shipToOptions, useCatalog, useMerchCart, useMerchCountry, useMerchCurrency, useProducts, weightLabel } from "../../lib/merch";
import { donateHref } from "../../lib/siteActions";
import { MerchFrame, useQuote, type QuoteBody } from "../../components/merch/MerchShell";

/** The cart and checkout, for the shop's items and the Workshop's resources alike. Every number shown is the server's. An order is recorded now and paid through the link on its confirmation; a resource's code is switched on once it is paid. */
export function MerchCartPage() {
  useDocumentTitle("Cart");
  const { catalog } = useCatalog();
  const products = useProducts();
  const lines = useMerchCart((s) => s.lines);
  const setQty = useMerchCart((s) => s.setQty);
  const remove = useMerchCart((s) => s.remove);
  const cur = pickCurrency(catalog, useMerchCurrency((s) => s.code));
  const country = useMerchCountry((s) => s.code);
  const setCountry = useMerchCountry((s) => s.set);
  const options = shipToOptions(catalog);
  const selected = options.some((o) => o.code === country) ? country : "";
  const pictures = new Map((products ?? []).map((p) => [p.slug, p.images[0] ?? null]));
  const hasItems = lines.some((l) => !isResourceLine(l.slug)); // postage and an address are only needed for these

  const [codeInput, setCodeInput] = useState("");
  const [codes, setCodes] = useState<{ discountCode?: string }>({});
  const [form, setForm] = useState({ name: "", email: "", address: "" });
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [placed, setPlaced] = useState<{ number: string; email: string; totalCents: number; withResources: boolean } | null>(null);

  const body: QuoteBody | null = lines.length && (selected || !hasItems) ? { lines, country: selected, currency: cur.code, ...codes } : null;
  const { quote, error, busy } = useQuote(body);

  // One box for both kinds of code: the server finds out which one it is (a discount, or a gift card with a balance).
  function applyCode() {
    const c = codeInput.trim().toUpperCase().replace(/\s+/g, "");
    setCodes(c ? { discountCode: c } : {});
  }

  async function place(e: FormEvent) {
    e.preventDefault();
    if (!body) return;
    setSending(true);
    setSendError(null);
    try {
      const r = await api<{ number: string; totalCents: number; withResources: boolean }>("/api/merch/orders", { method: "POST", body: JSON.stringify({ ...body, ...form }) });
      useMerchCart.getState().clear();
      setPlaced({ number: r.number, email: form.email.trim(), totalCents: r.totalCents, withResources: r.withResources });
    } catch (err) {
      setSendError(err instanceof ApiError ? err.message : "Couldn't place the order. Try again.");
    } finally {
      setSending(false);
    }
  }

  if (placed) {
    return (
      <MerchFrame catalog={catalog}>
        <section className="merch-placed" role="status" data-testid="merch-placed">
          <h1 className="merch-title">Order {placed.number}</h1>
          <p>We've recorded your order and will write to <b>{placed.email}</b> to confirm it.</p>
          <p>To pay {money(placed.totalCents, cur)}, use the PayPal link and put <b>{placed.number}</b> in its note, so the payment finds the order.</p>
          <p><a className="btn btn-primary" href={donateHref(`Order ${placed.number}`)} target="_blank" rel="noreferrer" data-testid="merch-pay">Pay with PayPal</a></p>
          {placed.withResources && <p className="home-dim">Each resource in the order has its own code. Once the payment is in, we send the codes to {placed.email}; enter one on the resource's page to open it.</p>}
          <p><Link to="/workshop" className="btn">Back to the workshop</Link></p>
        </section>
      </MerchFrame>
    );
  }

  const lineCents = (slug: string) => quote?.lines.find((l) => l.slug === slug)?.lineCents;
  return (
    <MerchFrame catalog={catalog}>
      <nav className="merch-crumbs" aria-label="Breadcrumb"><Link to="/workshop">Workshop</Link> / <span>Cart</span></nav>
      <h1 className="merch-title">Cart</h1>
      {lines.length === 0 ? (
        <p className="home-dim">Your cart is empty. <Link to="/workshop">Browse the workshop</Link>.</p>
      ) : (
        <div className="merch-cart">
          <ul className="merch-lines">
            {lines.map((l) => {
              const resource = isResourceLine(l.slug);
              const q = quote?.lines.find((x) => x.slug === l.slug);
              const name = q?.name ?? (resource ? "Resource" : l.slug);
              const picture = q?.image ?? pictures.get(l.slug) ?? null;
              const to = resource ? `/resource/${resourceIdOf(l.slug)}` : `/merch/product/${l.slug}`;
              return (
                <li key={l.slug} className="merch-line">
                  <Link to={to} className="merch-line-pic" tabIndex={-1} aria-hidden="true">
                    {picture ? <img src={picture} alt="" loading="lazy" decoding="async" /> : <span className="merch-card-blank">{name.slice(0, 1)}</span>}
                  </Link>
                  <Link to={to} className="merch-line-name">{name}</Link>
                  {resource ? <span className="home-dim">1 copy</span> : (
                    <label className="merch-field">
                      <span className="sr-only">Quantity</span>
                      <select value={l.qty} onChange={(e) => setQty(l.slug, Number(e.target.value))}>
                        {Array.from({ length: MAX_QTY }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n}</option>)}
                      </select>
                    </label>
                  )}
                  <span className="merch-line-price">{lineCents(l.slug) !== undefined ? money(lineCents(l.slug) as number, cur) : busy ? "…" : ""}</span>
                  <button type="button" className="btn" onClick={() => remove(l.slug)}>Remove</button>
                </li>
              );
            })}
          </ul>

          {hasItems && (
            <section className="merch-ship-to">
              <label className="merch-field">
                <span>Ship to</span>
                <select value={selected} onChange={(e) => setCountry(e.target.value)} data-testid="merch-country">
                  <option value="">Choose a country</option>
                  {options.map((o) => <option key={o.code} value={o.code}>{o.name}</option>)}
                </select>
              </label>
              {options.length === 0 && <p className="home-dim">Shipping destinations aren't set up in the shop yet.</p>}
            </section>
          )}

          <div className="merch-codes">
            <div className="merch-code-row">
              <input value={codeInput} onChange={(e) => setCodeInput(e.target.value)} placeholder="Discount or gift card code" aria-label="Discount or gift card code" />
              <button type="button" className="btn" onClick={applyCode}>Apply</button>
            </div>
            {quote?.discountCode && <p className="home-dim">Discount {quote.discountCode} applied.</p>}
            {quote?.giftApplied && <p className="home-dim">Gift card applied.</p>}
          </div>

          {hasItems && !selected && <p className="home-dim">Choose a country to see the total.</p>}
          {error && <p className="an-err" role="alert">{error}</p>}

          {quote && (
            <dl className="merch-totals" data-testid="merch-totals">
              <div><dt>Items</dt><dd>{quote.itemCount}</dd></div>
              <div><dt>Subtotal</dt><dd>{money(quote.subtotalCents, cur)}</dd></div>
              {quote.discountCents > 0 && <div><dt>Discount</dt><dd>−{money(quote.discountCents, cur)}</dd></div>}
              {hasItems && <div><dt>Shipping</dt><dd>{quote.shippingCents === 0 ? "Free" : money(quote.shippingCents, cur)}</dd></div>}
              {quote.parcelGrams > 0 && <div><dt>Parcel</dt><dd>{weightLabel(quote.parcelGrams)}</dd></div>}
              {quote.giftCents > 0 && <div><dt>Gift card</dt><dd>−{money(quote.giftCents, cur)}</dd></div>}
              <div className="merch-grand"><dt>Total</dt><dd>{money(quote.totalCents, cur)}</dd></div>
            </dl>
          )}

          {quote && (
            <form className="merch-checkout" onSubmit={(e) => void place(e)}>
              <h2 className="merch-h2">Your details</h2>
              <label className="merch-field"><span>Name</span><input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required autoComplete="name" /></label>
              <label className="merch-field"><span>Email</span><input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required autoComplete="email" /></label>
              {hasItems && <label className="merch-field"><span>Shipping address</span><textarea rows={4} value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} required autoComplete="street-address" /></label>}
              {sendError && <p className="an-err" role="alert">{sendError}</p>}
              <button type="submit" className="btn btn-primary" disabled={sending || busy || !quote}>{sending ? "Placing…" : "Place order"}</button>
            </form>
          )}
        </div>
      )}
    </MerchFrame>
  );
}
