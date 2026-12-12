import type { MerchDiscount, MerchGiftCard, MerchShippingZone } from "@prisma/client";

// The merch arithmetic lives here, on the server only: the browser shows a quote, but the order is priced from these numbers.
// All money is USD cents. Shipping is by weight: the parcel is the items' packed weights (times quantity) plus the zone's packaging. It is billed at the
// larger of that and its volumetric weight (the items' sizes, times quantity). The zone's first weight band that holds the billed weight sets the price.
// Free above a subtotal if the zone says so.

export const MAX_QTY = 20;
export const MAX_LINES = 50;
const ANYWHERE = "*";
/** Volumetric weight: mm³ ÷ 5000 is grams (the same as cm³ ÷ 5000 is kg). Check this divisor against La Poste's rule before relying on it. */
export const MM3_PER_VOLUMETRIC_GRAM = 5000;

export interface PriceProduct { slug: string; name: string; priceCents: number; stock: number | null; active: boolean; weightG: number | null; lengthMm: number | null; widthMm: number | null; heightMm: number | null; images?: string[] }
/** A paid resource sold in the cart. Its cart key is `resource:<id>`; it has no weight, no stock and no postage. */
export interface PriceResource { id: number; title: string; priceCents: number; image: string | null }
export const RESOURCE_KEY = "resource:";
/** One line of a priced cart. `resourceId` is set for a resource (its line is one copy, and the order gives it a code). */
export interface PricedLine { slug: string; name: string; qty: number; unitCents: number; lineCents: number; image: string | null; resourceId?: number; couponCode?: string }
export interface Priced {
  lines: PricedLine[];
  itemCount: number;
  subtotalCents: number;
  shippingCents: number;
  parcelGrams: number; // the weight the postage was worked out from (0 when shipping is free)
  discountCents: number;
  giftCents: number;
  totalCents: number;
}
export interface WeightBand { upToG: number; cents: number }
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

/** A zone's weight bands, lightest first. Anything in the stored list that isn't a band is ignored. */
export function zoneBands(z: MerchShippingZone): WeightBand[] {
  const raw: unknown = z.bands;
  if (!Array.isArray(raw)) return [];
  const whole = (v: unknown) => (typeof v === "number" && Number.isInteger(v) ? v : NaN);
  return raw
    .map((b) => {
      const o = (b ?? {}) as Record<string, unknown>;
      return { upToG: whole(o.upToG), cents: whole(o.cents) };
    })
    .filter((b) => b.upToG > 0 && b.cents >= 0)
    .sort((a, b) => a.upToG - b.upToG);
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

/** The weight a cart is billed at: its packed weight plus the zone's packaging, or its volumetric weight if that is more. Every item needs a weight and a size. */
export function billableGrams(lines: PricedLine[], products: Map<string, PriceProduct>, zone: MerchShippingZone): { grams: number; billable: number } {
  let grams = 0;
  let mm3 = 0;
  for (const l of lines) {
    const p = products.get(l.slug);
    if (!p || p.weightG === null || p.lengthMm === null || p.widthMm === null || p.heightMm === null) {
      throw new MerchError(`We're still working out the postage for ${l.name}. Try again later, or write to us.`);
    }
    grams += p.weightG * l.qty;
    mm3 += p.lengthMm * p.widthMm * p.heightMm * l.qty;
  }
  const packed = grams + zone.packagingG;
  return { grams: packed, billable: Math.max(packed, Math.ceil(mm3 / MM3_PER_VOLUMETRIC_GRAM)) };
}

/** What the cart's shipping costs to this zone: free above the zone's threshold, otherwise the first band that holds the billed weight. */
export function shippingFor(zone: MerchShippingZone, lines: PricedLine[], products: Map<string, PriceProduct>, subtotalCents: number): { cents: number; parcelGrams: number } {
  if (zone.freeOverCents !== null && subtotalCents >= zone.freeOverCents) return { cents: 0, parcelGrams: 0 };
  const bands = zoneBands(zone);
  if (bands.length === 0) throw new MerchError(`We don't have postage for ${zone.name} yet.`);
  const parcel = billableGrams(lines, products, zone);
  const band = bands.find((b) => b.upToG >= parcel.billable);
  if (!band) throw new MerchError(`That order is too heavy or too big for one parcel to ${zone.name}. Write to us and we'll sort it out.`);
  return { cents: band.cents, parcelGrams: parcel.billable };
}

/** Prices a cart: shop items (postage by weight) and resources (no postage). Duplicate lines are merged. Throws MerchError with a sentence the customer can read. */
export function priceCart(
  request: { slug: string; qty: number }[],
  products: Map<string, PriceProduct>,
  zone: MerchShippingZone | null,
  discount: MerchDiscount | null,
  gift: MerchGiftCard | null,
  resources: Map<number, PriceResource> = new Map(),
): Priced {
  const merged = new Map<string, number>();
  for (const r of request) merged.set(r.slug, (merged.get(r.slug) ?? 0) + Math.trunc(Number(r.qty)));
  if (merged.size === 0) throw new MerchError("The cart is empty.");
  if (merged.size > MAX_LINES) throw new MerchError("That's more different things than one order can hold.");

  const lines: PricedLine[] = [];
  for (const [slug, qty] of merged) {
    if (slug.startsWith(RESOURCE_KEY)) {
      const r = resources.get(Number(slug.slice(RESOURCE_KEY.length)));
      if (!r) throw new MerchError("One of the things in the cart isn't on sale any more.");
      if (qty !== 1) throw new MerchError(`Only one copy of ${r.title} can be bought.`);
      lines.push({ slug, name: r.title, qty: 1, unitCents: r.priceCents, lineCents: r.priceCents, image: r.image, resourceId: r.id });
      continue;
    }
    const p = products.get(slug);
    if (!p || !p.active) throw new MerchError("One of the things in the cart isn't on sale any more.");
    if (!Number.isInteger(qty) || qty < 1 || qty > MAX_QTY) throw new MerchError(`Choose between 1 and ${MAX_QTY} of ${p.name}.`);
    if (p.stock !== null && qty > p.stock) throw new MerchError(p.stock === 0 ? `${p.name} is sold out.` : `Only ${p.stock} of ${p.name} left.`);
    lines.push({ slug, name: p.name, qty, unitCents: p.priceCents, lineCents: p.priceCents * qty, image: p.images?.[0] ?? null });
  }

  const itemCount = lines.reduce((n, l) => n + l.qty, 0);
  const subtotalCents = lines.reduce((n, l) => n + l.lineCents, 0);
  // Postage is for the shop items only; a cart of resources has none, so it needs no country.
  const items = lines.filter((l) => l.resourceId === undefined);
  const itemsCents = items.reduce((n, l) => n + l.lineCents, 0);
  let shipping = { cents: 0, parcelGrams: 0 };
  if (items.length > 0) {
    if (!zone) throw new MerchError("We don't ship to that country yet.");
    shipping = shippingFor(zone, items, products, itemsCents);
  }
  const discountCents = discount ? discountAmount(discount, subtotalCents) : 0;
  const beforeGift = subtotalCents - discountCents + shipping.cents;
  const giftCents = gift && gift.active ? Math.min(gift.balanceCents, beforeGift) : 0;
  return { lines, itemCount, subtotalCents, shippingCents: shipping.cents, parcelGrams: shipping.parcelGrams, discountCents, giftCents, totalCents: beforeGift - giftCents };
}
