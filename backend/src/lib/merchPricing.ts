import type { MerchDiscount, MerchGiftCard, MerchShippingZone } from "@prisma/client";

// The merch arithmetic lives here, on the server only: the browser shows a quote, but the order is priced from these numbers.
// All money is USD cents. Shipping: a zone's base price, plus its per-item price for every item after the first. Free above a subtotal if the zone says so.

export const MAX_QTY = 20;
export const MAX_LINES = 50;
const ANYWHERE = "*";

export interface PriceProduct { slug: string; name: string; priceCents: number; stock: number | null; active: boolean }
export interface PricedLine { slug: string; name: string; qty: number; unitCents: number; lineCents: number }
export interface Priced {
  lines: PricedLine[];
  itemCount: number;
  subtotalCents: number;
  shippingCents: number;
  discountCents: number;
  giftCents: number;
  totalCents: number;
}
export class MerchError extends Error {}

export function zoneCodes(z: MerchShippingZone): string[] {
  return z.countries.split(",").map((s) => s.trim().toUpperCase()).filter(Boolean);
}

/** The zone a country ships from: its own zone first, then the "*" zone for everywhere else. */
export function zoneFor(zones: MerchShippingZone[], country: string): MerchShippingZone | null {
  const c = country.trim().toUpperCase();
  const ordered = [...zones].sort((a, b) => a.position - b.position);
  return ordered.find((z) => zoneCodes(z).includes(c)) ?? ordered.find((z) => zoneCodes(z).includes(ANYWHERE)) ?? null;
}

export function discountAmount(d: MerchDiscount, subtotalCents: number): number {
  if (d.kind === "percent") return Math.min(subtotalCents, Math.round((subtotalCents * d.value) / 100));
  return Math.min(subtotalCents, d.value);
}

/** Why a discount code can't be used for this cart, or null when it can. */
export function discountProblem(d: MerchDiscount, subtotalCents: number, now: number): string | null {
  if (!d.active) return "That discount code is switched off.";
  if (d.expiresAt && d.expiresAt.getTime() < now) return "That discount code has expired.";
  if (d.maxUses !== null && d.uses >= d.maxUses) return "That discount code has been used up.";
  if (subtotalCents < d.minSubtotalCents) return `That code needs at least $${(d.minSubtotalCents / 100).toFixed(2)} in the cart.`;
  return null;
}

/** Prices a cart. Duplicate lines are merged. Throws MerchError with a sentence the customer can read. */
export function priceCart(
  request: { slug: string; qty: number }[],
  products: Map<string, PriceProduct>,
  zone: MerchShippingZone | null,
  discount: MerchDiscount | null,
  gift: MerchGiftCard | null,
): Priced {
  const merged = new Map<string, number>();
  for (const r of request) merged.set(r.slug, (merged.get(r.slug) ?? 0) + Math.trunc(Number(r.qty)));
  if (merged.size === 0) throw new MerchError("The cart is empty.");
  if (merged.size > MAX_LINES) throw new MerchError("That's more different things than one order can hold.");

  const lines: PricedLine[] = [];
  for (const [slug, qty] of merged) {
    const p = products.get(slug);
    if (!p || !p.active) throw new MerchError("One of the things in the cart isn't on sale any more.");
    if (!Number.isInteger(qty) || qty < 1 || qty > MAX_QTY) throw new MerchError(`Choose between 1 and ${MAX_QTY} of ${p.name}.`);
    if (p.stock !== null && qty > p.stock) throw new MerchError(p.stock === 0 ? `${p.name} is sold out.` : `Only ${p.stock} of ${p.name} left.`);
    lines.push({ slug, name: p.name, qty, unitCents: p.priceCents, lineCents: p.priceCents * qty });
  }

  const itemCount = lines.reduce((n, l) => n + l.qty, 0);
  const subtotalCents = lines.reduce((n, l) => n + l.lineCents, 0);
  if (!zone) throw new MerchError("We don't ship to that country yet.");
  const shippingCents = zone.freeOverCents !== null && subtotalCents >= zone.freeOverCents
    ? 0
    : zone.baseCents + zone.perItemCents * Math.max(0, itemCount - 1);
  const discountCents = discount ? discountAmount(discount, subtotalCents) : 0;
  const beforeGift = subtotalCents - discountCents + shippingCents;
  const giftCents = gift && gift.active ? Math.min(gift.balanceCents, beforeGift) : 0;
  return { lines, itemCount, subtotalCents, shippingCents, discountCents, giftCents, totalCents: beforeGift - giftCents };
}
