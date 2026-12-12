import type { FastifyInstance, FastifyReply } from "fastify";
import { randomBytes } from "node:crypto";
import { Prisma, type MerchDiscount, type MerchGiftCard } from "@prisma/client";
import { prisma } from "../lib/prisma.js";
import { requireAdmin } from "../lib/auth.js";
import { MAX_LINES, MerchError, RESOURCE_KEY, discountProblem, priceCart, zoneBands, zoneCodes, zoneFor, type PriceProduct, type PriceResource, type PricedLine } from "../lib/merchPricing.js";

// The Exomusica merch store. Public: the catalog, a category, a product, a quote and an order. Admin: everything that is edited.
// Orders are recorded as "awaiting-payment": no payment provider is connected yet. A paid resource can be in the cart too (its key is "resource:<id>"):
// it gets a one-use code with the order, switched on when the order is paid.

type B = Record<string, unknown>;
const SLUG = /^[a-z0-9][a-z0-9-]{0,80}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const STATUSES = ["awaiting-payment", "paid", "shipped", "cancelled"] as const;

const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const text = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");
const int = (v: unknown): number | null => {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN;
  return Number.isFinite(n) ? Math.round(n) : null;
};
const slugify = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80);
const codeFrom = (v: unknown) => str(v, 40).toUpperCase().replace(/\s+/g, "");
const orderNumber = () => `EX-${randomBytes(3).toString("hex").toUpperCase()}${Date.now().toString(36).toUpperCase().slice(-3)}`;
const cardCode = () => {
  const A = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const part = () => Array.from(randomBytes(4), (b) => A[b % A.length]).join("");
  return `EXO-${part()}-${part()}`;
};

/** A cart from the request: lines of { slug, qty }. Anything else in it is ignored. */
function cartLines(v: unknown): { slug: string; qty: number }[] {
  if (!Array.isArray(v)) return [];
  return v.slice(0, MAX_LINES + 1).map((l) => {
    const o = (l ?? {}) as { slug?: unknown; qty?: unknown };
    return { slug: str(o.slug, 100), qty: Number(o.qty) };
  });
}

/** Prices a cart from the database. The browser's numbers are never trusted. */
async function priceRequest(b: B, now: number) {
  const lines = cartLines(b.lines);
  const isResource = (slug: string) => slug.startsWith(RESOURCE_KEY);
  const slugs = [...new Set(lines.filter((l) => !isResource(l.slug)).map((l) => l.slug))];
  const rows = slugs.length ? await prisma.merchProduct.findMany({ where: { slug: { in: slugs } }, select: { slug: true, name: true, priceCents: true, stock: true, active: true, weightG: true, lengthMm: true, widthMm: true, heightMm: true, images: true } }) : [];
  const products = new Map<string, PriceProduct>(rows.map((r) => [r.slug, r]));
  // Only paid resources with a shop price can be bought; the id is the number after "resource:".
  const resourceIds = [...new Set(lines.filter((l) => isResource(l.slug)).map((l) => Number(l.slug.slice(RESOURCE_KEY.length))))].filter((n) => Number.isInteger(n));
  const resourceRows = resourceIds.length ? await prisma.sampleBankItem.findMany({ where: { id: { in: resourceIds }, paid: true, priceCents: { gt: 0 } }, select: { id: true, title: true, priceCents: true, imageUrls: true } }) : [];
  const resources = new Map<number, PriceResource>(resourceRows.map((r) => [r.id, { id: r.id, title: r.title, priceCents: r.priceCents ?? 0, image: r.imageUrls[0] ?? null }]));
  const hasItems = lines.some((l) => !isResource(l.slug));
  const zones = await prisma.merchShippingZone.findMany();
  const zone = hasItems ? zoneFor(zones, str(b.country, 4)) : null;
  const plain = priceCart(lines, products, zone, null, null, resources); // checks the lines, stock and the zone first

  // One code box for both kinds: a discount code, or a gift card code when no discount has that code.
  let discount: MerchDiscount | null = null;
  let gift: MerchGiftCard | null = null;
  const code = codeFrom(b.discountCode) || codeFrom(b.giftCode);
  if (code) {
    discount = await prisma.merchDiscount.findUnique({ where: { code } });
    if (discount) {
      const problem = discountProblem(discount, plain.subtotalCents, now);
      if (problem) throw new MerchError(problem);
    } else {
      gift = await prisma.merchGiftCard.findUnique({ where: { code } });
      if (!gift || !gift.active || gift.balanceCents <= 0) throw new MerchError("That isn't a discount code, or a gift card with a balance left.");
    }
  }
  return { priced: priceCart(lines, products, zone, discount, gift, resources), discount, gift, products };
}

async function currencyFor(code: string) {
  const c = code.trim().toUpperCase() || "USD";
  if (c === "USD") return { code: "USD", symbol: "$", rate: 1 };
  const row = await prisma.merchCurrency.findFirst({ where: { code: c, active: true } });
  if (!row) throw new MerchError("That currency isn't available.");
  return { code: row.code, symbol: row.symbol, rate: row.rate };
}

function fail(reply: FastifyReply, e: unknown) {
  if (e instanceof MerchError) return reply.code(400).send({ error: e.message });
  if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return reply.code(409).send({ error: "That address (slug or code) is already taken." });
  throw e;
}

/** Weight bands from the admin, lightest first: [{ upToG, cents }]. Null when a band lacks its grams or price, or the weights don't go up. */
function bandsFrom(v: unknown): { upToG: number; cents: number }[] | null {
  if (v === undefined || v === null) return [];
  if (!Array.isArray(v)) return null;
  const out: { upToG: number; cents: number }[] = [];
  for (const it of v) {
    const o = (it ?? {}) as B;
    const upToG = int(o.upToG);
    const cents = int(o.cents);
    if (upToG === null || upToG <= 0 || cents === null || cents < 0) return null;
    if (out.length > 0 && upToG <= out[out.length - 1].upToG) return null;
    out.push({ upToG, cents });
  }
  return out;
}

/** Country codes from a box: "us, ca gb" becomes "US,CA,GB". "*" means everywhere not listed in another zone. */
function countriesFrom(v: unknown): string | null {
  const parts = str(v, 2000).toUpperCase().split(/[\s,;]+/).filter((p) => /^[A-Z]{2}$/.test(p) || p === "*");
  const unique = [...new Set(parts)];
  return unique.length ? unique.join(",") : null;
}

type ProductFields = { name?: string; slug?: string; categoryId?: number; summary?: string; body?: string; priceCents?: number; images?: string[]; stock?: number | null; featured?: boolean; active?: boolean; weightG?: number | null; lengthMm?: number | null; widthMm?: number | null; heightMm?: number | null };
function productFields(b: B, creating: boolean): { data: ProductFields } | { error: string } {
  const d: ProductFields = {};
  if (creating || b.name !== undefined) {
    const n = str(b.name, 120);
    if (!n) return { error: "Name the product." };
    d.name = n;
  }
  if (creating || b.slug !== undefined) {
    const s = slugify(str(b.slug, 120) || str(b.name, 120));
    if (!SLUG.test(s)) return { error: "The web address (slug) can use letters, digits and dashes." };
    d.slug = s;
  }
  if (creating || b.categoryId !== undefined) {
    const c = int(b.categoryId);
    if (c === null) return { error: "Choose a category." };
    d.categoryId = c;
  }
  if (b.summary !== undefined) d.summary = str(b.summary, 300);
  if (b.body !== undefined) d.body = text(b.body, 60000);
  if (creating || b.priceUsd !== undefined) {
    const usd = Number(String(b.priceUsd ?? "").trim() || NaN);
    if (!Number.isFinite(usd) || usd < 0 || usd > 100000) return { error: "Write the price in USD, for example 24.00." };
    d.priceCents = Math.round(usd * 100);
  }
  if (b.images !== undefined) {
    d.images = Array.isArray(b.images) ? b.images.map((s) => String(s).trim()).filter((s) => /^(\/|https?:\/\/)\S+$/.test(s)).slice(0, 12) : [];
  }
  if (b.stock !== undefined) {
    if (b.stock === null || b.stock === "") d.stock = null;
    else {
      const s = int(b.stock);
      if (s === null || s < 0) return { error: "Stock is a number, or blank when it isn't tracked." };
      d.stock = s;
    }
  }
  if (typeof b.featured === "boolean") d.featured = b.featured;
  if (typeof b.active === "boolean") d.active = b.active;
  // The packed weight (grams) and size (millimetres). Blank means not set yet; checkout needs all four.
  for (const k of ["weightG", "lengthMm", "widthMm", "heightMm"] as const) {
    if (b[k] === undefined) continue;
    if (b[k] === null || b[k] === "") { d[k] = null; continue; }
    const n = int(b[k]);
    if (n === null || n <= 0 || n > 1_000_000) return { error: "Weight is in grams and the sides in millimetres, as whole numbers above zero." };
    d[k] = n;
  }
  return { data: d };
}

export async function merchRoutes(app: FastifyInstance): Promise<void> {
  // ---- Public
  app.get("/api/merch/catalog", async (_req, reply) => {
    reply.header("Cache-Control", "public, max-age=60");
    const [cats, currencies, zones, faq] = await Promise.all([
      prisma.merchCategory.findMany({ where: { active: true }, orderBy: [{ position: "asc" }, { id: "asc" }], include: { _count: { select: { products: { where: { active: true } } } } } }),
      prisma.merchCurrency.findMany({ where: { active: true }, orderBy: [{ position: "asc" }] }),
      prisma.merchShippingZone.findMany(),
      prisma.merchFaq.findMany({ orderBy: [{ position: "asc" }, { id: "asc" }] }),
    ]);
    const codes = new Set<string>();
    let anywhereElse = false;
    for (const z of zones) for (const c of zoneCodes(z)) { if (c === "*") anywhereElse = true; else codes.add(c); }
    return {
      currencies: [{ code: "USD", symbol: "$", rate: 1 }, ...currencies.filter((c) => c.code !== "USD").map((c) => ({ code: c.code, symbol: c.symbol, rate: c.rate }))],
      categories: cats.map((c) => ({ slug: c.slug, name: c.name, intro: c.intro, count: c._count.products })),
      shipCountries: [...codes].sort(),
      anywhereElse,
      zones: [...zones].sort((a, b) => a.position - b.position).map((z) => ({ name: z.name, countries: zoneCodes(z), bands: zoneBands(z), packagingG: z.packagingG, freeOverCents: z.freeOverCents })),
      faq: faq.map((f) => ({ question: f.question, answer: f.answer })),
    };
  });

  app.get<{ Params: { slug: string } }>("/api/merch/categories/:slug", async (req, reply) => {
    const cat = await prisma.merchCategory.findUnique({ where: { slug: req.params.slug } });
    if (!cat || !cat.active) return reply.code(404).send({ error: "not found" });
    const products = await prisma.merchProduct.findMany({
      where: { categoryId: cat.id, active: true },
      orderBy: [{ featured: "desc" }, { position: "asc" }, { id: "asc" }],
      select: { slug: true, name: true, summary: true, priceCents: true, images: true, stock: true, featured: true },
    });
    return { category: { slug: cat.slug, name: cat.name, intro: cat.intro }, products: products.map((p) => ({ ...p, soldOut: p.stock === 0 })) };
  });

  // Every item in the shop, for the front page's sliding row. Same fields as a category's items.
  app.get("/api/merch/products", async (_req, reply) => {
    reply.header("Cache-Control", "public, max-age=60");
    const products = await prisma.merchProduct.findMany({
      where: { active: true, category: { active: true } },
      orderBy: [{ category: { position: "asc" } }, { featured: "desc" }, { position: "asc" }, { id: "asc" }],
      select: { slug: true, name: true, summary: true, priceCents: true, images: true, stock: true, featured: true, category: { select: { slug: true, name: true } } },
    });
    return { products: products.map((p) => ({ ...p, soldOut: p.stock === 0 })) };
  });

  app.get<{ Params: { slug: string } }>("/api/merch/products/:slug", async (req, reply) => {
    const p = await prisma.merchProduct.findUnique({ where: { slug: req.params.slug }, include: { category: { select: { slug: true, name: true, active: true } } } });
    if (!p || !p.active || !p.category.active) return reply.code(404).send({ error: "not found" });
    return {
      product: { slug: p.slug, name: p.name, summary: p.summary, body: p.body, priceCents: p.priceCents, images: p.images, stock: p.stock, soldOut: p.stock === 0, category: { slug: p.category.slug, name: p.category.name } },
    };
  });

  app.post<{ Body: B }>("/api/merch/quote", async (req, reply) => {
    try {
      const b = req.body ?? {};
      const { priced, discount, gift } = await priceRequest(b, Date.now());
      const currency = await currencyFor(str(b.currency, 3));
      return { ...priced, currency, discountCode: discount?.code ?? null, giftApplied: priced.giftCents > 0 && !!gift };
    } catch (e) {
      return fail(reply, e);
    }
  });

  app.post<{ Body: B }>("/api/merch/orders", async (req, reply) => {
    const b = req.body ?? {};
    const email = str(b.email, 200).toLowerCase();
    const name = str(b.name, 120);
    const address = str(b.address, 800);
    const country = str(b.country, 4).toUpperCase();
    if (!EMAIL.test(email)) return reply.code(400).send({ error: "Write an email address we can reply to." });
    if (name.length < 2) return reply.code(400).send({ error: "Write your name." });
    try {
      const { priced, discount, gift, products } = await priceRequest(b, Date.now());
      // Shop items need a postal address; an order of resources alone doesn't.
      const posted = priced.lines.some((l) => l.resourceId === undefined);
      if (posted && address.length < 5) return reply.code(400).send({ error: "Write the address to ship to." });
      const currency = await currencyFor(str(b.currency, 3));
      const number = orderNumber();
      const order = await prisma.$transaction(async (tx) => {
        for (const l of priced.lines) {
          const p = products.get(l.slug);
          if (p && p.stock !== null) {
            const r = await tx.merchProduct.updateMany({ where: { slug: l.slug, stock: { gte: l.qty } }, data: { stock: { decrement: l.qty } } });
            if (r.count !== 1) throw new MerchError(`${l.name} just sold out. Check the cart and try again.`);
          }
        }
        if (discount) {
          const r = await tx.merchDiscount.updateMany({
            where: { id: discount.id, ...(discount.maxUses !== null ? { uses: { lt: discount.maxUses } } : {}) },
            data: { uses: { increment: 1 } },
          });
          if (r.count !== 1) throw new MerchError("That discount code has just been used up.");
        }
        if (gift && priced.giftCents > 0) {
          const r = await tx.merchGiftCard.updateMany({ where: { id: gift.id, active: true, balanceCents: { gte: priced.giftCents } }, data: { balanceCents: { decrement: priced.giftCents } } });
          if (r.count !== 1) throw new MerchError("That gift card has just been used up. Check the cart and try again.");
        }
        // Each resource in the order gets its own one-use code, switched off until the order is paid (see the status route).
        const lines: PricedLine[] = [];
        for (const l of priced.lines) {
          if (l.resourceId === undefined) { lines.push(l); continue; }
          const coupon = await tx.resourceCoupon.create({ data: { code: cardCode(), itemId: l.resourceId, note: `Order ${number}`, maxUses: 1, active: false } });
          lines.push({ ...l, couponCode: coupon.code });
        }
        return tx.merchOrder.create({
          data: {
            number,
            email,
            name,
            country: posted ? country : "",
            address: posted ? address : "",
            currency: currency.code,
            rate: currency.rate,
            items: lines as unknown as Prisma.InputJsonValue,
            subtotalCents: priced.subtotalCents,
            shippingCents: priced.shippingCents,
            discountCents: priced.discountCents,
            giftCents: priced.giftCents,
            totalCents: priced.totalCents,
            discountCode: discount?.code ?? null,
            giftCode: gift && priced.giftCents > 0 ? gift.code : null,
          },
        });
      });
      return reply.code(201).send({ number: order.number, status: order.status, totalCents: order.totalCents, currency: order.currency, withResources: !!priced.lines.some((l) => l.resourceId !== undefined) });
    } catch (e) {
      return fail(reply, e);
    }
  });

  // ---- Admin: the catalog, settings, discounts, gift cards and orders
  app.get("/api/admin/merch/catalog", { preHandler: requireAdmin }, async () => {
    const [categories, currencies, zones, faq] = await Promise.all([
      prisma.merchCategory.findMany({
        orderBy: [{ position: "asc" }, { id: "asc" }],
        include: { products: { orderBy: [{ position: "asc" }, { id: "asc" }] } },
      }),
      prisma.merchCurrency.findMany({ orderBy: [{ position: "asc" }] }),
      prisma.merchShippingZone.findMany({ orderBy: [{ position: "asc" }, { id: "asc" }] }),
      prisma.merchFaq.findMany({ orderBy: [{ position: "asc" }, { id: "asc" }] }),
    ]);
    return { categories, currencies, zones, faq };
  });

  app.post<{ Body: B }>("/api/admin/merch/categories", { preHandler: requireAdmin }, async (req, reply) => {
    const b = req.body ?? {};
    const name = str(b.name, 80);
    const slug = slugify(str(b.slug, 80) || name);
    if (!name) return reply.code(400).send({ error: "Name the category." });
    if (!SLUG.test(slug)) return reply.code(400).send({ error: "The web address (slug) can use letters, digits and dashes." });
    try {
      const top = await prisma.merchCategory.aggregate({ _max: { position: true } });
      return reply.code(201).send(await prisma.merchCategory.create({ data: { name, slug, intro: text(b.intro, 20000), active: b.active !== false, position: (top._max.position ?? 0) + 1 } }));
    } catch (e) {
      return fail(reply, e);
    }
  });

  app.patch<{ Params: { id: string }; Body: B }>("/api/admin/merch/categories/:id", { preHandler: requireAdmin }, async (req, reply) => {
    const b = req.body ?? {};
    const data: Prisma.MerchCategoryUpdateInput = {};
    if (b.name !== undefined) {
      const n = str(b.name, 80);
      if (!n) return reply.code(400).send({ error: "Name the category." });
      data.name = n;
    }
    if (b.slug !== undefined) {
      const s = slugify(str(b.slug, 80));
      if (!SLUG.test(s)) return reply.code(400).send({ error: "The web address (slug) can use letters, digits and dashes." });
      data.slug = s;
    }
    if (b.intro !== undefined) data.intro = text(b.intro, 20000);
    if (typeof b.active === "boolean") data.active = b.active;
    try {
      return await prisma.merchCategory.update({ where: { id: Number(req.params.id) }, data });
    } catch (e) {
      return fail(reply, e);
    }
  });

  app.delete<{ Params: { id: string } }>("/api/admin/merch/categories/:id", { preHandler: requireAdmin }, async (req, reply) => {
    const id = Number(req.params.id);
    if ((await prisma.merchProduct.count({ where: { categoryId: id } })) > 0) return reply.code(409).send({ error: "Move or delete its products first." });
    await prisma.merchCategory.deleteMany({ where: { id } });
    return reply.code(204).send();
  });

  app.put<{ Body: { ids?: unknown } }>("/api/admin/merch/categories/order", { preHandler: requireAdmin }, async (req, reply) => {
    const ids = Array.isArray(req.body?.ids) ? req.body.ids.map((n) => int(n)).filter((n): n is number => n !== null) : [];
    if (ids.length === 0) return reply.code(400).send({ error: "ids are required" });
    await prisma.$transaction(ids.map((id, i) => prisma.merchCategory.updateMany({ where: { id }, data: { position: i + 1 } })));
    return { status: "ok" };
  });

  app.post<{ Body: B }>("/api/admin/merch/products", { preHandler: requireAdmin }, async (req, reply) => {
    const f = productFields(req.body ?? {}, true);
    if ("error" in f) return reply.code(400).send({ error: f.error });
    const categoryId = f.data.categoryId as number;
    if (!(await prisma.merchCategory.findUnique({ where: { id: categoryId } }))) return reply.code(400).send({ error: "That category doesn't exist." });
    try {
      const top = await prisma.merchProduct.aggregate({ where: { categoryId }, _max: { position: true } });
      const data = { slug: f.data.slug as string, name: f.data.name as string, categoryId, summary: f.data.summary ?? "", body: f.data.body ?? "", priceCents: f.data.priceCents as number, images: f.data.images ?? [], stock: f.data.stock ?? null, weightG: f.data.weightG ?? null, lengthMm: f.data.lengthMm ?? null, widthMm: f.data.widthMm ?? null, heightMm: f.data.heightMm ?? null, featured: f.data.featured ?? false, active: f.data.active ?? true, position: (top._max.position ?? 0) + 1 };
      return reply.code(201).send(await prisma.merchProduct.create({ data }));
    } catch (e) {
      return fail(reply, e);
    }
  });

  app.patch<{ Params: { id: string }; Body: B }>("/api/admin/merch/products/:id", { preHandler: requireAdmin }, async (req, reply) => {
    const id = Number(req.params.id);
    const f = productFields(req.body ?? {}, false);
    if ("error" in f) return reply.code(400).send({ error: f.error });
    const existing = await prisma.merchProduct.findUnique({ where: { id } });
    if (!existing) return reply.code(404).send({ error: "not found" });
    const data: Prisma.MerchProductUncheckedUpdateInput = { ...f.data };
    if (f.data.categoryId !== undefined && f.data.categoryId !== existing.categoryId) {
      if (!(await prisma.merchCategory.findUnique({ where: { id: f.data.categoryId } }))) return reply.code(400).send({ error: "That category doesn't exist." });
      const top = await prisma.merchProduct.aggregate({ where: { categoryId: f.data.categoryId }, _max: { position: true } });
      data.position = (top._max.position ?? 0) + 1;
    }
    try {
      return await prisma.merchProduct.update({ where: { id }, data });
    } catch (e) {
      return fail(reply, e);
    }
  });

  app.delete<{ Params: { id: string } }>("/api/admin/merch/products/:id", { preHandler: requireAdmin }, async (req, reply) => {
    await prisma.merchProduct.deleteMany({ where: { id: Number(req.params.id) } });
    return reply.code(204).send();
  });

  app.put<{ Body: { categoryId?: unknown; ids?: unknown } }>("/api/admin/merch/products/order", { preHandler: requireAdmin }, async (req, reply) => {
    const categoryId = int(req.body?.categoryId);
    const ids = Array.isArray(req.body?.ids) ? req.body.ids.map((n) => int(n)).filter((n): n is number => n !== null) : [];
    if (categoryId === null || ids.length === 0) return reply.code(400).send({ error: "categoryId and ids are required" });
    await prisma.$transaction(ids.map((id, i) => prisma.merchProduct.updateMany({ where: { id, categoryId }, data: { position: i + 1 } })));
    return { status: "ok" };
  });

  // The settings lists are replaced as a whole, in the order sent.
  app.put<{ Body: { items?: unknown } }>("/api/admin/merch/currencies", { preHandler: requireAdmin }, async (req, reply) => {
    const items = Array.isArray(req.body?.items) ? req.body.items : [];
    const seen = new Set<string>();
    const rows: { code: string; symbol: string; rate: number; position: number; active: boolean }[] = [];
    for (const it of items) {
      const o = (it ?? {}) as B;
      const code = str(o.code, 3).toUpperCase();
      const rate = Number(o.rate);
      if (!/^[A-Z]{3}$/.test(code) || code === "USD" || seen.has(code)) continue;
      if (!Number.isFinite(rate) || rate <= 0) return reply.code(400).send({ error: `Give ${code} a rate: how many ${code} one US dollar buys.` });
      seen.add(code);
      rows.push({ code, symbol: str(o.symbol, 8), rate, position: rows.length + 1, active: o.active !== false });
    }
    await prisma.$transaction([prisma.merchCurrency.deleteMany({}), ...(rows.length ? [prisma.merchCurrency.createMany({ data: rows })] : [])]);
    return { status: "ok", count: rows.length };
  });

  app.put<{ Body: { items?: unknown } }>("/api/admin/merch/shipping", { preHandler: requireAdmin }, async (req, reply) => {
    const items = Array.isArray(req.body?.items) ? req.body.items : [];
    const rows: { name: string; countries: string; bands: { upToG: number; cents: number }[]; packagingG: number; freeOverCents: number | null; position: number }[] = [];
    for (const it of items) {
      const o = (it ?? {}) as B;
      const name = str(o.name, 80) || "Zone";
      const countries = countriesFrom(o.countries);
      if (!countries) return reply.code(400).send({ error: `Zone "${name}" needs country codes, for example US, CA, or * for everywhere else.` });
      const bands = bandsFrom(o.bands);
      if (!bands) return reply.code(400).send({ error: `Zone "${name}": each weight band needs grams and a price, lightest first.` });
      const packagingG = int(o.packagingG) ?? 0;
      if (packagingG < 0 || packagingG > 100_000) return reply.code(400).send({ error: `Zone "${name}": the packaging is grams, zero or more.` });
      rows.push({ name, countries, bands, packagingG, freeOverCents: int(o.freeOverCents), position: rows.length + 1 });
    }
    await prisma.$transaction([prisma.merchShippingZone.deleteMany({}), ...(rows.length ? [prisma.merchShippingZone.createMany({ data: rows.map((r) => ({ ...r, bands: r.bands as unknown as Prisma.InputJsonValue })) })] : [])]);
    return { status: "ok", count: rows.length };
  });

  app.put<{ Body: { items?: unknown } }>("/api/admin/merch/faq", { preHandler: requireAdmin }, async (req) => {
    const items = Array.isArray(req.body?.items) ? req.body.items : [];
    const rows: { question: string; answer: string; position: number }[] = [];
    for (const it of items) {
      const o = (it ?? {}) as B;
      const question = str(o.question, 300);
      const answer = text(o.answer, 4000).trim();
      if (!question || !answer) continue;
      rows.push({ question, answer, position: rows.length + 1 });
    }
    await prisma.$transaction([prisma.merchFaq.deleteMany({}), ...(rows.length ? [prisma.merchFaq.createMany({ data: rows })] : [])]);
    return { status: "ok", count: rows.length };
  });

  app.get("/api/admin/merch/discounts", { preHandler: requireAdmin }, async () => {
    const [discounts, giftCards] = await Promise.all([
      prisma.merchDiscount.findMany({ orderBy: { createdAt: "desc" } }),
      prisma.merchGiftCard.findMany({ orderBy: { createdAt: "desc" }, take: 300 }),
    ]);
    return { discounts, giftCards };
  });

  app.post<{ Body: B }>("/api/admin/merch/discounts", { preHandler: requireAdmin }, async (req, reply) => {
    const b = req.body ?? {};
    const code = codeFrom(b.code);
    const kind = b.kind === "fixed" ? "fixed" : "percent";
    const value = int(b.value);
    if (!/^[A-Z0-9-]{3,40}$/.test(code)) return reply.code(400).send({ error: "A code is 3 to 40 letters, digits or dashes." });
    if (value === null || value <= 0 || (kind === "percent" && value > 100)) return reply.code(400).send({ error: kind === "percent" ? "A percentage is 1 to 100." : "A fixed amount is more than zero." });
    const expires = typeof b.expiresAt === "string" && b.expiresAt ? new Date(b.expiresAt) : null;
    try {
      return reply.code(201).send(await prisma.merchDiscount.create({
        data: { code, kind, value, minSubtotalCents: Math.max(0, int(b.minSubtotalCents) ?? 0), maxUses: int(b.maxUses), expiresAt: expires && !isNaN(expires.getTime()) ? expires : null, active: b.active !== false },
      }));
    } catch (e) {
      return fail(reply, e);
    }
  });

  app.patch<{ Params: { id: string }; Body: B }>("/api/admin/merch/discounts/:id", { preHandler: requireAdmin }, async (req, reply) => {
    const b = req.body ?? {};
    const data: Prisma.MerchDiscountUpdateInput = {};
    if (typeof b.active === "boolean") data.active = b.active;
    if (b.maxUses !== undefined) data.maxUses = int(b.maxUses);
    if (b.expiresAt !== undefined) {
      const d = typeof b.expiresAt === "string" && b.expiresAt ? new Date(b.expiresAt) : null;
      data.expiresAt = d && !isNaN(d.getTime()) ? d : null;
    }
    return prisma.merchDiscount.update({ where: { id: Number(req.params.id) }, data }).catch(() => reply.code(404).send({ error: "not found" }));
  });

  app.delete<{ Params: { id: string } }>("/api/admin/merch/discounts/:id", { preHandler: requireAdmin }, async (req, reply) => {
    await prisma.merchDiscount.deleteMany({ where: { id: Number(req.params.id) } });
    return reply.code(204).send();
  });

  app.post<{ Body: B }>("/api/admin/merch/gift-cards", { preHandler: requireAdmin }, async (req, reply) => {
    const b = req.body ?? {};
    const cents = int(b.amountCents);
    if (cents === null || cents <= 0 || cents > 1_000_000) return reply.code(400).send({ error: "A gift card is more than zero and up to 10,000 USD." });
    const note = str(b.note, 200);
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        return reply.code(201).send(await prisma.merchGiftCard.create({ data: { code: cardCode(), initialCents: cents, balanceCents: cents, note } }));
      } catch (e) {
        if (!(e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002")) throw e;
      }
    }
    return reply.code(500).send({ error: "Couldn't make a unique code, try again." });
  });

  app.patch<{ Params: { id: string }; Body: B }>("/api/admin/merch/gift-cards/:id", { preHandler: requireAdmin }, async (req, reply) => {
    const b = req.body ?? {};
    const data: Prisma.MerchGiftCardUpdateInput = {};
    if (typeof b.active === "boolean") data.active = b.active;
    if (b.balanceCents !== undefined) {
      const c = int(b.balanceCents);
      if (c === null || c < 0) return reply.code(400).send({ error: "A balance is zero or more." });
      data.balanceCents = c;
    }
    return prisma.merchGiftCard.update({ where: { id: Number(req.params.id) }, data }).catch(() => reply.code(404).send({ error: "not found" }));
  });

  app.get("/api/admin/merch/orders", { preHandler: requireAdmin }, async () => prisma.merchOrder.findMany({ orderBy: { createdAt: "desc" }, take: 300 }));

  // Cancelling gives back the stock, the discount use and the gift card balance the order took.
  app.patch<{ Params: { id: string }; Body: { status?: unknown } }>("/api/admin/merch/orders/:id", { preHandler: requireAdmin }, async (req, reply) => {
    const status = STATUSES.find((s) => s === req.body?.status);
    if (!status) return reply.code(400).send({ error: "Choose a status." });
    const id = Number(req.params.id);
    try {
      return await prisma.$transaction(async (tx) => {
        const order = await tx.merchOrder.findUnique({ where: { id } });
        if (!order) throw new MerchError("Order not found.");
        if (order.status === "cancelled") throw new MerchError("Cancelled orders stay cancelled.");
        if (status === "cancelled") {
          for (const l of (order.items as unknown as { slug: string; qty: number }[]) ?? []) {
            await tx.merchProduct.updateMany({ where: { slug: l.slug, stock: { not: null } }, data: { stock: { increment: l.qty } } });
          }
          if (order.discountCode) await tx.merchDiscount.updateMany({ where: { code: order.discountCode, uses: { gt: 0 } }, data: { uses: { decrement: 1 } } });
          if (order.giftCode && order.giftCents > 0) await tx.merchGiftCard.updateMany({ where: { code: order.giftCode }, data: { balanceCents: { increment: order.giftCents } } });
        }
        // The resources in the order: their codes work once the order is paid (or shipped), and not after it is cancelled.
        const codes = ((order.items as unknown as PricedLine[]) ?? []).map((l) => l.couponCode).filter((c): c is string => !!c);
        if (codes.length > 0) await tx.resourceCoupon.updateMany({ where: { code: { in: codes } }, data: { active: status === "paid" || status === "shipped" } });
        return tx.merchOrder.update({ where: { id }, data: { status } });
      });
    } catch (e) {
      return fail(reply, e);
    }
  });
}
