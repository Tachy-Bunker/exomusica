import { useEffect, useState } from "react";
import { create } from "zustand";
import { api } from "./api";

// The merch store on the client: the public catalog, money in the shopper's currency, and the cart and currency kept on this device.
// Prices come from the server; the client only converts USD cents into the chosen currency for display.

export interface MerchCurrency { code: string; symbol: string; rate: number }
export interface MerchZone { name: string; countries: string[]; bands: { upToG: number; cents: number }[]; packagingG: number; freeOverCents: number | null }
export interface MerchCatalog {
  currencies: MerchCurrency[];
  categories: { slug: string; name: string; intro: string; count: number }[];
  shipCountries: string[];
  anywhereElse: boolean;
  zones: MerchZone[];
  faq: { question: string; answer: string }[];
}
export interface MerchProductCard { slug: string; name: string; summary: string; priceCents: number; images: string[]; stock: number | null; featured: boolean; soldOut: boolean; category?: { slug: string; name: string } }
export interface MerchProductDetail extends MerchProductCard { body: string; category: { slug: string; name: string } }
export interface MerchQuoteLine { slug: string; name: string; qty: number; unitCents: number; lineCents: number; image: string | null }
export interface MerchQuote {
  lines: MerchQuoteLine[];
  itemCount: number;
  subtotalCents: number;
  shippingCents: number;
  parcelGrams: number;
  discountCents: number;
  giftCents: number;
  totalCents: number;
  currency: MerchCurrency;
  discountCode: string | null;
  giftApplied: boolean;
}

export const MAX_QTY = 20;
export const ELSEWHERE = "ZZ"; // what the country list sends for "everywhere else": the server's "*" zone

// A paid resource in the cart has the key "resource:<id>" (the server reads the id after the colon).
const RESOURCE_PREFIX = "resource:";
export const resourceCartKey = (id: number) => `${RESOURCE_PREFIX}${id}`;
export const isResourceLine = (slug: string) => slug.startsWith(RESOURCE_PREFIX);
export const resourceIdOf = (slug: string) => Number(slug.slice(RESOURCE_PREFIX.length));

const KEY_CART = "exo-merch-cart";
const KEY_CURRENCY = "exo-merch-currency";
const KEY_COUNTRY = "exo-merch-country";
const USD: MerchCurrency = { code: "USD", symbol: "$", rate: 1 };

function read<T>(key: string, fallback: T): T {
  try { const raw = localStorage.getItem(key); return raw ? (JSON.parse(raw) as T) : fallback; } catch { return fallback; }
}
function write(key: string, value: unknown) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* private window: the cart lasts this visit only */ }
}

export interface CartLine { slug: string; qty: number }
interface CartState {
  lines: CartLine[];
  add: (slug: string, qty?: number) => void;
  setQty: (slug: string, qty: number) => void;
  remove: (slug: string) => void;
  clear: () => void;
}
export const useMerchCart = create<CartState>((set, get) => {
  const save = (lines: CartLine[]) => { write(KEY_CART, lines); set({ lines }); };
  return {
    lines: read<CartLine[]>(KEY_CART, []).filter((l) => l && typeof l.slug === "string" && Number.isInteger(l.qty) && l.qty > 0).slice(0, 50),
    add: (slug, qty = 1) => {
      const cur = get().lines;
      const has = cur.some((l) => l.slug === slug);
      save(has ? cur.map((l) => (l.slug === slug ? { ...l, qty: Math.min(MAX_QTY, l.qty + qty) } : l)) : [...cur, { slug, qty: Math.min(MAX_QTY, qty) }]);
    },
    setQty: (slug, qty) => save(qty < 1 ? get().lines.filter((l) => l.slug !== slug) : get().lines.map((l) => (l.slug === slug ? { ...l, qty: Math.min(MAX_QTY, qty) } : l))),
    remove: (slug) => save(get().lines.filter((l) => l.slug !== slug)),
    clear: () => save([]),
  };
});

export const useMerchCurrency = create<{ code: string; set: (code: string) => void }>((set) => ({
  code: read<string>(KEY_CURRENCY, "USD"),
  set: (code) => { write(KEY_CURRENCY, code); set({ code }); },
}));

export const useMerchCountry = create<{ code: string; set: (code: string) => void }>((set) => ({
  code: read<string>(KEY_COUNTRY, ""),
  set: (code) => { write(KEY_COUNTRY, code); set({ code }); },
}));

/** A parcel's weight as the shopper reads it: "850 g", "1.25 kg". */
export function weightLabel(grams: number): string {
  return grams >= 1000 ? `${Number((grams / 1000).toFixed(2))} kg` : `${grams} g`;
}

/** The currency the shopper picked, if the store still sells in it; otherwise USD. */
export function pickCurrency(catalog: MerchCatalog | null, code: string): MerchCurrency {
  return catalog?.currencies.find((c) => c.code === code) ?? catalog?.currencies[0] ?? USD;
}

/** A USD-cents amount in the given currency, as the shopper reads it. */
export function money(cents: number, cur: MerchCurrency): string {
  const amount = (cents / 100) * cur.rate;
  const digits = cur.code === "JPY" || cur.code === "KRW" ? 0 : 2;
  try {
    return new Intl.NumberFormat(undefined, { style: "currency", currency: cur.code, minimumFractionDigits: digits, maximumFractionDigits: digits }).format(amount);
  } catch {
    return `${cur.symbol}${amount.toFixed(digits)}`;
  }
}

const regionNames = typeof Intl !== "undefined" && typeof Intl.DisplayNames === "function" ? new Intl.DisplayNames(undefined, { type: "region" }) : null;
export function countryName(code: string): string {
  if (code === ELSEWHERE) return "Everywhere else";
  try { return regionNames?.of(code) ?? code; } catch { return code; }
}

let catalogOnce: Promise<MerchCatalog> | null = null;
export function loadCatalog(): Promise<MerchCatalog> {
  if (!catalogOnce) {
    catalogOnce = api<MerchCatalog>("/api/merch/catalog").catch((e) => { catalogOnce = null; throw e; });
  }
  return catalogOnce;
}

let productsOnce: Promise<MerchProductCard[]> | null = null;
/** Every item in the shop, once per visit: the front's row, an item page's row, and the cart's pictures. */
export function loadProducts(): Promise<MerchProductCard[]> {
  if (!productsOnce) {
    productsOnce = api<{ products: MerchProductCard[] }>("/api/merch/products").then((r) => r.products).catch((e) => { productsOnce = null; throw e; });
  }
  return productsOnce;
}

/** The shop's items, or null while they load (an empty list if they can't be loaded). */
export function useProducts(): MerchProductCard[] | null {
  const [items, setItems] = useState<MerchProductCard[] | null>(null);
  useEffect(() => {
    let on = true;
    loadProducts().then((p) => on && setItems(p)).catch(() => on && setItems([]));
    return () => { on = false; };
  }, []);
  return items;
}

export function useCatalog(): { catalog: MerchCatalog | null; failed: boolean } {
  const [catalog, setCatalog] = useState<MerchCatalog | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let on = true;
    loadCatalog().then((c) => on && setCatalog(c)).catch(() => on && setFailed(true));
    return () => { on = false; };
  }, []);
  return { catalog, failed };
}

/** Every country the shop ships to, as the country list shows them: its own codes, then "everywhere else" when a zone covers it. */
export function shipToOptions(catalog: MerchCatalog | null): { code: string; name: string }[] {
  if (!catalog) return [];
  const list = catalog.shipCountries.map((c) => ({ code: c, name: countryName(c) })).sort((a, b) => a.name.localeCompare(b.name));
  if (catalog.anywhereElse) list.push({ code: ELSEWHERE, name: "Everywhere else" });
  return list;
}
