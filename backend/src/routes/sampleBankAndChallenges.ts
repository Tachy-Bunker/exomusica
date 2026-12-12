import type { FastifyInstance } from "fastify";
import type { SampleBankItem } from "@prisma/client";
import { prisma } from "../lib/prisma.js";
import { requireAuth, requireAdmin, verifyToken, type AuthedUser } from "../lib/auth.js";
import { canEditResource, canHaveFile, couponProblem, galleryLinkProblem, generateCode, isValidCode, makeLimiter, normalizeCode, normalizeTags, previewWindowProblem } from "../lib/resourceAccess.js";
import { isPreviewLink, previewProblem } from "../lib/rewards.js";
import { acceptsSubmissions, parseCloses } from "../lib/callDeadline.js";
import { deleteAttachmentAndReclaim, saveCommunityAlbumCover, saveSampleBankFile } from "../lib/storage.js";

function kindFromMime(mimeType: string): "AUDIO" | "PATCH" | "SCRIPT" | "OTHER" {
  if (mimeType.startsWith("audio/")) return "AUDIO";
  if (mimeType.includes("json") || mimeType.includes("xml")) return "PATCH";
  if (mimeType.startsWith("text/")) return "SCRIPT";
  return "OTHER";
}

const redeemLimiter = makeLimiter(8, 10 * 60 * 1000); // guessing codes: 8 tries per 10 minutes per person / address
const cleanText = (v: unknown, max: number): string | null | undefined => (v === undefined ? undefined : v === null || (typeof v === "string" && !v.trim()) ? null : typeof v === "string" ? v.trim().slice(0, max) : undefined);
const cleanUrl = (v: unknown): string | null | undefined => {
  const t = cleanText(v, 1000);
  if (t === undefined || t === null) return t;
  return /^(https?:\/\/|\/uploads\/)\S+$/i.test(t) ? t : undefined;
};
function viewerOf(header: string | undefined): AuthedUser | null {
  return header?.startsWith("Bearer ") ? verifyToken(header.slice(7)) : null;
}

const PREVIEW_MAX_BYTES = 20 * 1024 * 1024;
/** Stores an author's preview listen. Audio only and short enough to be a preview; throws a readable message otherwise. */
async function savePreviewFile(userId: number, f: { filename: string; mimetype: string; buffer: Buffer }) {
  if (!f.mimetype.startsWith("audio/")) throw new Error("A preview must be an audio file (or give a link instead).");
  if (f.buffer.length > PREVIEW_MAX_BYTES) throw new Error("A preview is a short listen: keep the file under 20 MB.");
  return saveSampleBankFile(userId, f.filename, f.mimetype, f.buffer);
}

/** The rows a resource is shown from: its file, its owner, its preview track (if any), its pictures and videos. */
interface ResourceRow {
  id: number;
  ownerId: number;
  title: string;
  description: string | null;
  tags: string[];
  kind: string;
  paid: boolean;
  price: string | null;
  priceCents: number | null;
  payNote: string | null;
  paypalUrl: string | null;
  donationware: boolean;
  article: string | null;
  previewUrl: string | null;
  previewStart: number | null;
  previewEnd: number | null;
  previewTrack: { title: string; fileUrl: string } | null;
  imageUrls: string[];
  createdAt: Date;
  attachment: { storagePath: string; filename: string } | null;
  externalUrl: string | null;
  owner: { username: string };
}

/** Where a resource's download goes: the link that replaced the upload, or the uploaded file. */
const fileAddressOf = (i: { externalUrl: string | null; attachment: { storagePath: string } | null }): string | null => i.externalUrl ?? i.attachment?.storagePath ?? null;

/** What a page or a card is given for one resource. The file's address is only sent to someone who may have the file. */
function resourceView(i: ResourceRow, viewer: AuthedUser | null, unlocked: boolean, withArticle: boolean) {
  const open = canHaveFile(i, viewer, unlocked);
  const clip = i.previewTrack && i.previewStart !== null && i.previewEnd !== null ? { title: i.previewTrack.title, url: i.previewTrack.fileUrl, start: i.previewStart, end: i.previewEnd } : null;
  return {
    id: i.id,
    title: i.title,
    description: i.description,
    tags: i.tags,
    kind: i.kind,
    fileUrl: open ? fileAddressOf(i) : null, // a locked resource's file address is not sent at all
    filename: i.attachment?.filename ?? "",
    linked: !!i.externalUrl, // the download is a link (a releases page), not an uploaded file
    paid: i.paid,
    locked: !open,
    price: i.price,
    priceCents: i.paid ? i.priceCents : null, // what the Workshop cart charges (a paid resource with a price)
    payNote: i.payNote,
    paypalUrl: i.paypalUrl,
    donationware: i.donationware,
    previewUrl: clip ? null : i.previewUrl,
    previewClip: clip, // a stretch of an Exomusica track, played by timestamps
    owner: i.owner.username,
    canEdit: canEditResource(i, viewer),
    cover: i.imageUrls[0] ?? null,
    gallery: i.imageUrls.slice(1), // pictures and videos: uploaded here, or linked straight to their file
    createdAt: i.createdAt,
    ...(withArticle ? { article: i.article } : {}),
  };
}

/** The cheapest way to open a paid resource with contributor points, if the team set one (only for a resource that is paid). */
function pointsOf(i: { paid: boolean; rewards: { id: number; cost: number; stock: number | null }[] }) {
  return i.paid ? (i.rewards.filter((r) => r.stock === null || r.stock > 0).sort((a, b) => a.cost - b.cost)[0] ?? null) : null;
}

/** Loads a resource for an edit: the row, or the status and message to reply with (missing, or not the caller's). */
async function editable(id: string, user: AuthedUser | undefined): Promise<{ ok: true; item: SampleBankItem } | { ok: false; status: 403 | 404; message: string }> {
  const item = await prisma.sampleBankItem.findUnique({ where: { id: Number(id) } });
  if (!item) return { ok: false, status: 404, message: "no such resource" };
  if (!canEditResource(item, user ?? null)) return { ok: false, status: 403, message: "not yours" };
  return { ok: true, item };
}

export async function sampleBankAndChallengesRoutes(app: FastifyInstance): Promise<void> {
  // --- Sample bank ----------------------------------------------------------

  app.get<{ Querystring: { tag?: string } }>("/api/sample-bank", async (req) => {
    const viewer = viewerOf(req.headers.authorization);
    const items = await prisma.sampleBankItem.findMany({
      where: req.query.tag ? { tags: { has: req.query.tag } } : undefined,
      include: { owner: { select: { username: true } }, attachment: { select: { storagePath: true, filename: true } }, previewTrack: { select: { title: true, fileUrl: true } }, rewards: { where: { active: true }, select: { id: true, cost: true, stock: true } } },
      orderBy: { createdAt: "desc" },
    });
    const unlocked = new Set(viewer ? (await prisma.resourceUnlock.findMany({ where: { userId: viewer.id }, select: { itemId: true } })).map((u) => u.itemId) : []);
    return items.map((i) => ({ ...resourceView(i, viewer, unlocked.has(i.id), false), pointsReward: pointsOf(i) }));
  });

  // One resource, with its article (the resource's own page reads this).
  app.get<{ Params: { id: string } }>("/api/sample-bank/:id", async (req, reply) => {
    const viewer = viewerOf(req.headers.authorization);
    const i = await prisma.sampleBankItem.findUnique({
      where: { id: Number(req.params.id) },
      include: { owner: { select: { username: true } }, attachment: { select: { storagePath: true, filename: true } }, previewTrack: { select: { title: true, fileUrl: true } }, rewards: { where: { active: true }, select: { id: true, cost: true, stock: true } } },
    });
    if (!i) return reply.code(404).send({ error: "no such resource" });
    const unlocked = viewer ? !!(await prisma.resourceUnlock.findUnique({ where: { userId_itemId: { userId: viewer.id, itemId: i.id } } })) : false;
    return { ...resourceView(i, viewer, unlocked, true), pointsReward: pointsOf(i) };
  });

  // Tracks of the site to take a preview from (signed-in people only; a track in a hidden branch is never offered).
  app.get<{ Querystring: { q?: string } }>("/api/sample-bank/search-tracks", { preHandler: requireAuth }, async (req) => {
    const q = String(req.query.q ?? "").trim().slice(0, 80);
    if (q.length < 2) return [];
    const tracks = await prisma.track.findMany({
      where: { title: { contains: q, mode: "insensitive" }, album: { branch: { visibility: { not: "HIDDEN" }, hidden: false } } },
      select: { id: true, title: true, fileUrl: true, durationSeconds: true, album: { select: { title: true, slug: true, branch: { select: { name: true } } } } },
      orderBy: { title: "asc" },
      take: 15,
    });
    return tracks.map((t) => ({ id: t.id, title: t.title, fileUrl: t.fileUrl, durationSeconds: t.durationSeconds, albumTitle: t.album.title, albumSlug: t.album.slug, branchName: t.album.branch.name }));
  });

  // The author (or an admin) edits the words: title, description, tags, the article, donationware, and the donate link.
  app.patch<{ Params: { id: string }; Body: Record<string, unknown> }>("/api/sample-bank/:id", { preHandler: requireAuth }, async (req, reply) => {
    const found = await editable(req.params.id, req.user);
    if (!found.ok) return reply.code(found.status).send({ error: found.message });
    const b = req.body ?? {};
    const data: Record<string, unknown> = {};
    if (b.title !== undefined) {
      const t = cleanText(b.title, 200);
      if (!t) return reply.code(400).send({ error: "A resource needs a title." });
      data.title = t;
    }
    if (b.description !== undefined) data.description = cleanText(b.description, 2000) ?? null;
    if (b.tags !== undefined) data.tags = normalizeTags(b.tags);
    if (b.article !== undefined) {
      const a = typeof b.article === "string" ? b.article : "";
      if (a.length > 60000) return reply.code(400).send({ error: "The article is longer than 60,000 characters." });
      data.article = a.trim() ? a : null;
    }
    if (b.donationware !== undefined) data.donationware = b.donationware === true;
    if (b.paypalUrl !== undefined) {
      const v = cleanUrl(b.paypalUrl);
      if (v === undefined) return reply.code(400).send({ error: "The donate link must be a web address (https://...)." });
      data.paypalUrl = v;
    }
    await prisma.sampleBankItem.update({ where: { id: found.item.id }, data });
    await prisma.auditLog.create({ data: { actorId: req.user!.id, action: "resource.edit", targetType: "SampleBankItem", targetId: found.item.id, meta: { fields: Object.keys(data) } } });
    return { status: "ok" };
  });

  // Replaces the resource's file. The previous file is deleted from the server straight away (there is no undo).
  app.post<{ Params: { id: string } }>("/api/sample-bank/:id/file", { preHandler: requireAuth }, async (req, reply) => {
    const found = await editable(req.params.id, req.user);
    if (!found.ok) return reply.code(found.status).send({ error: found.message });
    const item = found.item;
    let sound: { filename: string; mimetype: string; buffer: Buffer } | null = null;
    for await (const part of req.parts()) {
      if (part.type !== "file") continue;
      const buffer = await part.toBuffer();
      if (part.fieldname === "file") sound = { filename: part.filename, mimetype: part.mimetype, buffer };
    }
    if (!sound) return reply.code(400).send({ error: "Choose the new file." });
    let attachment;
    try {
      attachment = await saveSampleBankFile(item.ownerId, sound.filename, sound.mimetype, sound.buffer);
    } catch (err) {
      return reply.code(400).send({ error: err instanceof Error ? err.message : "upload failed" });
    }
    await prisma.sampleBankItem.update({ where: { id: item.id }, data: { attachmentId: attachment.id, kind: kindFromMime(sound.mimetype), externalUrl: null } });
    if (item.attachmentId !== null) await deleteAttachmentAndReclaim(item.attachmentId).catch(() => {});
    return { status: "ok" };
  });

  // Makes a link the download (a GitHub releases page, for one). Any uploaded file is deleted from the server straight away.
  app.post<{ Params: { id: string }; Body: { url?: unknown } }>("/api/sample-bank/:id/link", { preHandler: requireAuth }, async (req, reply) => {
    const found = await editable(req.params.id, req.user);
    if (!found.ok) return reply.code(found.status).send({ error: found.message });
    const url = cleanText(req.body?.url, 1000);
    if (!url || !/^https?:\/\/\S+$/i.test(url)) return reply.code(400).send({ error: "The download link must be a web address (https://...)." });
    const previous = found.item.attachmentId;
    await prisma.sampleBankItem.update({ where: { id: found.item.id }, data: { externalUrl: url, attachmentId: null } });
    if (previous !== null) await deleteAttachmentAndReclaim(previous).catch(() => {});
    await prisma.auditLog.create({ data: { actorId: req.user!.id, action: "resource.link", targetType: "SampleBankItem", targetId: found.item.id, meta: { url } } });
    return { status: "ok" };
  });

  // Replaces the cover picture (the first picture). The previous one is deleted from the server.
  app.post<{ Params: { id: string } }>("/api/sample-bank/:id/cover", { preHandler: requireAuth }, async (req, reply) => {
    const found = await editable(req.params.id, req.user);
    if (!found.ok) return reply.code(found.status).send({ error: found.message });
    const item = found.item;
    let image: { filename: string; mimetype: string; buffer: Buffer } | null = null;
    for await (const part of req.parts()) {
      if (part.type !== "file") continue;
      const buffer = await part.toBuffer();
      if (part.fieldname === "cover") image = { filename: part.filename, mimetype: part.mimetype, buffer };
    }
    if (!image) return reply.code(400).send({ error: "Choose a picture." });
    if (!image.mimetype.startsWith("image/")) return reply.code(400).send({ error: "A cover must be a picture." });
    let saved;
    try {
      saved = await saveCommunityAlbumCover(item.ownerId, image.filename, image.mimetype, image.buffer);
    } catch (err) {
      return reply.code(400).send({ error: err instanceof Error ? err.message : "upload failed" });
    }
    const urls = [...item.imageUrls];
    const ids = [...item.imageAttachmentIds];
    const hadCover = urls.length > 0;
    const oldId = ids[0] ?? 0;
    if (hadCover) { urls[0] = saved.storagePath; ids[0] = saved.id; } else { urls.push(saved.storagePath); ids.push(saved.id); }
    await prisma.sampleBankItem.update({ where: { id: item.id }, data: { imageUrls: urls, imageAttachmentIds: ids } });
    if (hadCover && oldId > 0) await deleteAttachmentAndReclaim(oldId).catch(() => {});
    return { status: "ok" };
  });

  // Adds pictures (uploads) and/or links to a picture or video file. A resource holds a cover and up to three more.
  app.post<{ Params: { id: string } }>("/api/sample-bank/:id/gallery", { preHandler: requireAuth }, async (req, reply) => {
    const found = await editable(req.params.id, req.user);
    if (!found.ok) return reply.code(found.status).send({ error: found.message });
    const item = found.item;
    const uploads: { filename: string; mimetype: string; buffer: Buffer }[] = [];
    const links: string[] = [];
    for await (const part of req.parts()) {
      if (part.type === "field") {
        if (part.fieldname === "link") { const v = String(part.value ?? "").trim(); if (v) links.push(v); }
        continue;
      }
      const buffer = await part.toBuffer();
      if (part.fieldname === "gallery") uploads.push({ filename: part.filename, mimetype: part.mimetype, buffer });
    }
    if (uploads.length === 0 && links.length === 0) return reply.code(400).send({ error: "Add a picture, or a link to a picture or video file." });
    for (const l of links) { const problem = galleryLinkProblem(l); if (problem) return reply.code(400).send({ error: problem }); }
    if (uploads.some((u) => !u.mimetype.startsWith("image/"))) return reply.code(400).send({ error: "Uploads must be pictures. For a video, paste a link to the file." });
    const room = 4 - item.imageUrls.length;
    if (uploads.length + links.length > room) return reply.code(400).send({ error: room <= 0 ? "This resource already has a cover and three more pictures or videos." : `There is room for ${room} more here (a cover and three more pictures or videos).` });
    const urls = [...item.imageUrls];
    const ids = [...item.imageAttachmentIds];
    const savedIds: number[] = [];
    try {
      for (const u of uploads) {
        const a = await saveCommunityAlbumCover(item.ownerId, u.filename, u.mimetype, u.buffer);
        urls.push(a.storagePath); ids.push(a.id); savedIds.push(a.id);
      }
    } catch (err) {
      for (const id of savedIds) await deleteAttachmentAndReclaim(id).catch(() => {});
      return reply.code(400).send({ error: err instanceof Error ? err.message : "upload failed" });
    }
    for (const l of links) { urls.push(l); ids.push(0); } // a link has no file of ours to delete (0)
    await prisma.sampleBankItem.update({ where: { id: item.id }, data: { imageUrls: urls, imageAttachmentIds: ids } });
    return { status: "ok" };
  });

  // Takes one picture or video out of the resource (by its address). An uploaded one is deleted from the server.
  app.delete<{ Params: { id: string }; Querystring: { url?: string } }>("/api/sample-bank/:id/gallery", { preHandler: requireAuth }, async (req, reply) => {
    const found = await editable(req.params.id, req.user);
    if (!found.ok) return reply.code(found.status).send({ error: found.message });
    const item = found.item;
    const at = item.imageUrls.indexOf(String(req.query.url ?? ""));
    if (at < 0) return reply.code(404).send({ error: "That picture isn't in this resource." });
    const urls = item.imageUrls.filter((_, n) => n !== at);
    if (item.paid && urls.length === 0 && !item.previewUrl && item.previewTrackId === null) return reply.code(400).send({ error: "A paid resource needs a preview or a picture, so this one stays until another is added." });
    const ids = item.imageAttachmentIds.filter((_, n) => n !== at);
    await prisma.sampleBankItem.update({ where: { id: item.id }, data: { imageUrls: urls, imageAttachmentIds: ids } });
    const gone = item.imageAttachmentIds[at] ?? 0;
    if (gone > 0) await deleteAttachmentAndReclaim(gone).catch(() => {});
    return reply.code(204).send();
  });

  // A coupon opens a paid resource. Members keep it unlocked; a visitor just gets the file this once.
  app.post<{ Params: { id: string }; Body: { code?: string } }>("/api/sample-bank/:id/redeem", async (req, reply) => {
    const viewer = viewerOf(req.headers.authorization);
    if (!redeemLimiter.hit(viewer ? `u${viewer.id}` : `ip${req.ip}`)) return reply.code(429).send({ error: "Too many tries. Wait a few minutes and try again." });
    const item = await prisma.sampleBankItem.findUnique({ where: { id: Number(req.params.id) }, include: { attachment: { select: { storagePath: true, filename: true } } } });
    if (!item) return reply.code(404).send({ error: "no such resource" });
    if (!item.paid) return reply.send({ fileUrl: fileAddressOf(item), filename: item.attachment?.filename ?? "" });
    const code = normalizeCode(req.body?.code);
    const coupon = code ? await prisma.resourceCoupon.findUnique({ where: { code } }) : null;
    if (!coupon) return reply.code(400).send({ error: "That code isn't valid." });
    const problem = couponProblem(coupon, item.id);
    if (problem) return reply.code(400).send({ error: problem });
    const already = viewer ? await prisma.resourceUnlock.findUnique({ where: { userId_itemId: { userId: viewer.id, itemId: item.id } } }) : null;
    if (!already) {
      // count the use only if one is still left (two people redeeming the last use at once can't both succeed)
      const used = await prisma.resourceCoupon.updateMany({ where: { id: coupon.id, ...(coupon.maxUses !== null ? { uses: { lt: coupon.maxUses } } : {}) }, data: { uses: { increment: 1 } } });
      if (used.count === 0) return reply.code(400).send({ error: "That code has been used up." });
      if (viewer) await prisma.resourceUnlock.create({ data: { userId: viewer.id, itemId: item.id, couponId: coupon.id } }).catch(() => {});
    }
    return reply.send({ fileUrl: fileAddressOf(item), filename: item.attachment?.filename ?? "", kept: !!viewer });
  });

  // --- Admin: pricing, SEO and coupons of resources -------------------------

  app.get("/api/admin/resources", { preHandler: requireAdmin }, async () => {
    const items = await prisma.sampleBankItem.findMany({ include: { owner: { select: { username: true } }, _count: { select: { coupons: true, unlocks: true } } }, orderBy: { createdAt: "desc" } });
    return items.map((i) => ({ id: i.id, title: i.title, description: i.description, owner: i.owner.username, kind: i.kind, cover: i.imageUrls[0] ?? null, previewUrl: i.previewUrl, paid: i.paid, price: i.price, priceUsd: i.priceCents === null ? "" : (i.priceCents / 100).toFixed(2), payNote: i.payNote, paypalUrl: i.paypalUrl, ogTitle: i.ogTitle, ogDescription: i.ogDescription, ogImageUrl: i.ogImageUrl, couponCount: i._count.coupons, unlockCount: i._count.unlocks }));
  });

  app.patch<{ Params: { id: string }; Body: Record<string, unknown> }>("/api/admin/resources/:id", { preHandler: requireAdmin }, async (req, reply) => {
    const b = req.body ?? {};
    const data: Record<string, unknown> = {};
    if (b.paid !== undefined) data.paid = b.paid === true;
    if (b.priceUsd !== undefined) {
      const raw = String(b.priceUsd ?? "").trim();
      if (raw === "") data.priceCents = null;
      else {
        const usd = Number(raw);
        if (!Number.isFinite(usd) || usd <= 0 || usd > 100000) return reply.code(400).send({ error: "The shop price is in USD, for example 5.00. Leave it blank to keep the resource out of the cart." });
        data.priceCents = Math.round(usd * 100);
      }
    }
    if (data.paid === true) {
      const cur = await prisma.sampleBankItem.findUnique({ where: { id: Number(req.params.id) }, select: { previewUrl: true, imageUrls: true, previewTrackId: true } });
      if (!cur) return reply.code(404).send({ error: "no such resource" });
      const problem = previewProblem({ previewUrl: cur.previewUrl || (cur.previewTrackId !== null ? "track" : null), imageUrls: cur.imageUrls });
      if (problem) return reply.code(400).send({ error: problem });
    }
    for (const [key, max] of [["price", 60], ["payNote", 2000], ["ogTitle", 200], ["ogDescription", 400]] as const) {
      const v = cleanText(b[key], max);
      if (v !== undefined) data[key] = v;
    }
    for (const key of ["paypalUrl", "ogImageUrl"] as const) {
      if (b[key] === undefined) continue;
      const v = cleanUrl(b[key]);
      if (v === undefined) return reply.code(400).send({ error: `${key} must be a web address (https://...)` });
      data[key] = v;
    }
    if (b.donationware !== undefined) data.donationware = b.donationware === true;
    const item = await prisma.sampleBankItem.update({ where: { id: Number(req.params.id) }, data });
    await prisma.auditLog.create({ data: { actorId: req.user!.id, action: "resource.update", targetType: "SampleBankItem", targetId: item.id, meta: b as object } });
    return item;
  });

  app.get("/api/admin/resource-coupons", { preHandler: requireAdmin }, async () => {
    const coupons = await prisma.resourceCoupon.findMany({ include: { item: { select: { id: true, title: true } } }, orderBy: { createdAt: "desc" } });
    return coupons.map((c) => ({ id: c.id, code: c.code, itemId: c.itemId, itemTitle: c.item?.title ?? null, note: c.note, maxUses: c.maxUses, uses: c.uses, expiresAt: c.expiresAt, active: c.active, createdAt: c.createdAt }));
  });

  app.post<{ Body: { code?: string; itemId?: number | null; note?: string; maxUses?: number | null; expiresAt?: string | null } }>("/api/admin/resource-coupons", { preHandler: requireAdmin }, async (req, reply) => {
    const b = req.body ?? {};
    const code = b.code ? normalizeCode(b.code) : generateCode();
    if (!isValidCode(code)) return reply.code(400).send({ error: "A code is 4-32 letters, digits, - or _." });
    if (b.itemId != null && !(await prisma.sampleBankItem.findUnique({ where: { id: Number(b.itemId) }, select: { id: true } }))) return reply.code(400).send({ error: "no such resource" });
    const maxUses = b.maxUses == null || b.maxUses === ("" as unknown) ? null : Math.floor(Number(b.maxUses));
    if (maxUses !== null && (!Number.isFinite(maxUses) || maxUses < 1)) return reply.code(400).send({ error: "uses must be 1 or more (or blank for unlimited)" });
    const expiresAt = b.expiresAt ? new Date(b.expiresAt) : null;
    if (expiresAt && Number.isNaN(expiresAt.getTime())) return reply.code(400).send({ error: "that expiry date isn't a date" });
    try {
      const c = await prisma.resourceCoupon.create({ data: { code, itemId: b.itemId == null ? null : Number(b.itemId), note: cleanText(b.note, 200) ?? null, maxUses, expiresAt } });
      return reply.code(201).send(c);
    } catch {
      return reply.code(409).send({ error: "That code already exists." });
    }
  });

  app.patch<{ Params: { id: string }; Body: { active?: boolean; note?: string | null; maxUses?: number | null; expiresAt?: string | null } }>("/api/admin/resource-coupons/:id", { preHandler: requireAdmin }, async (req, reply) => {
    const b = req.body ?? {};
    const data: Record<string, unknown> = {};
    if (b.active !== undefined) data.active = b.active === true;
    if (b.note !== undefined) data.note = cleanText(b.note, 200) ?? null;
    if (b.maxUses !== undefined) { const n = b.maxUses === null ? null : Math.floor(Number(b.maxUses)); if (n !== null && (!Number.isFinite(n) || n < 1)) return reply.code(400).send({ error: "uses must be 1 or more" }); data.maxUses = n; }
    if (b.expiresAt !== undefined) { const d = b.expiresAt ? new Date(b.expiresAt) : null; if (d && Number.isNaN(d.getTime())) return reply.code(400).send({ error: "that expiry date isn't a date" }); data.expiresAt = d; }
    return prisma.resourceCoupon.update({ where: { id: Number(req.params.id) }, data });
  });

  app.delete<{ Params: { id: string } }>("/api/admin/resource-coupons/:id", { preHandler: requireAdmin }, async (req, reply) => {
    await prisma.resourceCoupon.delete({ where: { id: Number(req.params.id) } });
    return reply.code(204).send();
  });

  app.post("/api/sample-bank", { preHandler: requireAuth }, async (req, reply) => {
    // Fields and files arrive in any order: the sound itself ("file"), an optional "cover" image and up to three "gallery" images.
    const fields: Record<string, string> = {};
    let sound: { filename: string; mimetype: string; buffer: Buffer } | null = null;
    let cover: { filename: string; mimetype: string; buffer: Buffer } | null = null;
    const gallery: { filename: string; mimetype: string; buffer: Buffer }[] = [];
    let preview: { filename: string; mimetype: string; buffer: Buffer } | null = null;
    for await (const part of req.parts()) {
      if (part.type === "field") { fields[part.fieldname] = String(part.value ?? ""); continue; }
      const buffer = await part.toBuffer();
      const entry = { filename: part.filename, mimetype: part.mimetype, buffer };
      if (part.fieldname === "file") sound = entry;
      else if (part.fieldname === "cover") cover = entry;
      else if (part.fieldname === "preview") preview = entry;
      else if (part.fieldname === "gallery") { if (gallery.length < 3) gallery.push(entry); }
    }
    if (!sound) return reply.code(400).send({ error: "no file uploaded" });
    const title = fields.title?.trim();
    if (!title) return reply.code(400).send({ error: "title is required" });
    const description = fields.description?.trim() || null;
    const tags = normalizeTags(fields.tags ?? "");

    const previewLink = fields.previewLink?.trim() || null;
    if (previewLink && !isPreviewLink(previewLink)) return reply.code(400).send({ error: "The preview link must be a web address (https://...)." });
    const savedImages: { id: number; url: string }[] = [];
    let attachment;
    let previewAtt: { id: number; storagePath: string } | null = null;
    try {
      attachment = await saveSampleBankFile(req.user!.id, sound.filename, sound.mimetype, sound.buffer);
      if (preview) previewAtt = await savePreviewFile(req.user!.id, preview);
      for (const img of [...(cover ? [cover] : []), ...gallery]) {
        const a = await saveCommunityAlbumCover(req.user!.id, img.filename, img.mimetype, img.buffer);
        savedImages.push({ id: a.id, url: a.storagePath });
      }
    } catch (err) {
      for (const img of savedImages) await deleteAttachmentAndReclaim(img.id).catch(() => {});
      if (attachment) await deleteAttachmentAndReclaim(attachment.id).catch(() => {});
      if (previewAtt) await deleteAttachmentAndReclaim(previewAtt.id).catch(() => {});
      return reply.code(400).send({ error: err instanceof Error ? err.message : "upload failed" });
    }
    const item = await prisma.sampleBankItem.create({
      data: { ownerId: req.user!.id, title, description, tags, kind: kindFromMime(sound.mimetype), attachmentId: attachment.id, imageUrls: savedImages.map((i) => i.url), imageAttachmentIds: savedImages.map((i) => i.id), previewUrl: previewAtt?.storagePath ?? previewLink, previewAttachmentId: previewAtt?.id ?? null, donationware: fields.donationware === "true" },
    });
    return reply.code(201).send(item);
  });

  app.delete<{ Params: { id: string } }>("/api/sample-bank/:id", { preHandler: requireAuth }, async (req, reply) => {
    const item = await prisma.sampleBankItem.findUnique({ where: { id: Number(req.params.id) } });
    if (!item) return reply.code(404).send({ error: "no such item" });
    if (item.ownerId !== req.user!.id && !req.user!.isAdmin) return reply.code(403).send({ error: "not yours" });
    await prisma.sampleBankItem.delete({ where: { id: item.id } });
    if (item.attachmentId !== null) await deleteAttachmentAndReclaim(item.attachmentId).catch(() => {});
    for (const id of item.imageAttachmentIds) if (id > 0) await deleteAttachmentAndReclaim(id).catch(() => {});
    if (item.previewAttachmentId) await deleteAttachmentAndReclaim(item.previewAttachmentId).catch(() => {});
    return { status: "ok" };
  });

  // The author (or an admin) adds, replaces or removes the preview: an audio file, a link to one, or a stretch of an Exomusica track by its timestamps.
  app.post<{ Params: { id: string } }>("/api/sample-bank/:id/preview", { preHandler: requireAuth }, async (req, reply) => {
    const found = await editable(req.params.id, req.user);
    if (!found.ok) return reply.code(found.status).send({ error: found.message });
    const item = found.item;
    let link: string | null = null;
    let file: { filename: string; mimetype: string; buffer: Buffer } | null = null;
    let trackId: number | null = null;
    let start: number | null = null;
    let end: number | null = null;
    for await (const part of req.parts()) {
      if (part.type === "field") {
        const v = String(part.value ?? "").trim();
        if (part.fieldname === "link") link = v || null;
        else if (part.fieldname === "trackId") trackId = Number(v) || null;
        else if (part.fieldname === "start") start = v === "" ? null : Number(v);
        else if (part.fieldname === "end") end = v === "" ? null : Number(v);
        continue;
      }
      const buffer = await part.toBuffer();
      if (part.fieldname === "preview") file = { filename: part.filename, mimetype: part.mimetype, buffer };
    }
    if (trackId !== null) {
      const problem = previewWindowProblem(start, end);
      if (problem) return reply.code(400).send({ error: problem });
      const track = await prisma.track.findUnique({ where: { id: trackId }, select: { id: true } });
      if (!track) return reply.code(400).send({ error: "That track isn't on the site any more." });
      await prisma.sampleBankItem.update({ where: { id: item.id }, data: { previewTrackId: track.id, previewStart: start, previewEnd: end, previewUrl: null, previewAttachmentId: null } });
      if (item.previewAttachmentId) await deleteAttachmentAndReclaim(item.previewAttachmentId).catch(() => {});
      return { status: "ok" };
    }
    if (!file && !link) return reply.code(400).send({ error: "Add an audio file, a link, or a track with its start and end." });
    if (!file && !isPreviewLink(link)) return reply.code(400).send({ error: "The preview link must be a web address (https://...)." });
    let saved: { id: number; storagePath: string } | null = null;
    if (file) {
      try { saved = await savePreviewFile(item.ownerId, file); } catch (err) { return reply.code(400).send({ error: err instanceof Error ? err.message : "upload failed" }); }
    }
    await prisma.sampleBankItem.update({ where: { id: item.id }, data: { previewUrl: saved?.storagePath ?? link, previewAttachmentId: saved?.id ?? null, previewTrackId: null, previewStart: null, previewEnd: null } });
    if (item.previewAttachmentId) await deleteAttachmentAndReclaim(item.previewAttachmentId).catch(() => {});
    return { status: "ok" };
  });

  app.delete<{ Params: { id: string } }>("/api/sample-bank/:id/preview", { preHandler: requireAuth }, async (req, reply) => {
    const found = await editable(req.params.id, req.user);
    if (!found.ok) return reply.code(found.status).send({ error: found.message });
    const item = found.item;
    if (item.paid && item.imageUrls.length === 0 && item.previewTrackId === null) return reply.code(400).send({ error: "A paid resource needs a preview or a picture, so this one stays until another is added." });
    await prisma.sampleBankItem.update({ where: { id: item.id }, data: { previewUrl: null, previewAttachmentId: null, previewTrackId: null, previewStart: null, previewEnd: null } });
    if (item.previewAttachmentId) await deleteAttachmentAndReclaim(item.previewAttachmentId).catch(() => {});
    return reply.code(204).send();
  });

  // --- Challenges -------------------------------------------------------

  app.get("/api/challenges", async () => {
    const challenges = await prisma.challenge.findMany({
      include: { _count: { select: { submissions: true } } },
      orderBy: [{ active: "desc" }, { createdAt: "desc" }],
    });
    return challenges.map((c) => ({ id: c.id, title: c.title, prompt: c.prompt, active: c.active, closesAt: c.closesAt, submissionCount: c._count.submissions, createdAt: c.createdAt, ogTitle: c.ogTitle, ogDescription: c.ogDescription, ogImageUrl: c.ogImageUrl }));
  });

  app.get<{ Params: { id: string } }>("/api/challenges/:id", async (req, reply) => {
    const challenge = await prisma.challenge.findUnique({
      where: { id: Number(req.params.id) },
      include: {
        submissions: {
          include: {
            user: { select: { username: true } },
            track: { include: { album: { select: { title: true, slug: true, coverArtUrl: true } }, attachment: { select: { storagePath: true } } } },
          },
          orderBy: { createdAt: "desc" },
        },
      },
    });
    if (!challenge) return reply.code(404).send({ error: "no such challenge" });
    return {
      id: challenge.id,
      title: challenge.title,
      prompt: challenge.prompt,
      active: challenge.active,
      closesAt: challenge.closesAt,
      submissions: challenge.submissions.map((s) => ({
        id: s.id,
        username: s.user.username,
        trackTitle: s.track.title,
        albumTitle: s.track.album.title,
        albumSlug: s.track.album.slug,
        coverArtUrl: s.track.album.coverArtUrl,
        fileUrl: s.track.attachment?.storagePath ?? s.track.externalUrl ?? "",
      })),
    };
  });

  app.post<{ Body: { title: string; prompt: string } }>("/api/admin/challenges", { preHandler: requireAdmin }, async (req, reply) => {
    const { title, prompt, closesAt } = (req.body ?? {}) as { title?: string; prompt?: string; closesAt?: unknown };
    if (!title || !prompt) return reply.code(400).send({ error: "title and prompt are required" });
    const deadline = parseCloses(closesAt);
    if (deadline === "invalid") return reply.code(400).send({ error: "closesAt must be a date" });
    const challenge = await prisma.challenge.create({ data: { title, prompt, closesAt: deadline } });
    return reply.code(201).send(challenge);
  });

  app.patch<{ Params: { id: string }; Body: { active?: boolean; title?: string; prompt?: string; closesAt?: string | null; ogTitle?: string | null; ogDescription?: string | null; ogImageUrl?: string | null } }>("/api/admin/challenges/:id", { preHandler: requireAdmin }, async (req, reply) => {
    const b = req.body ?? {};
    const data: Record<string, unknown> = {};
    if (b.active !== undefined) data.active = b.active === true;
    if (b.closesAt !== undefined) { const d = parseCloses(b.closesAt); if (d === "invalid") return reply.code(400).send({ error: "closesAt must be a date" }); data.closesAt = d; }
    if (typeof b.title === "string" && b.title.trim()) data.title = b.title.trim().slice(0, 200);
    if (typeof b.prompt === "string" && b.prompt.trim()) data.prompt = b.prompt.trim();
    for (const [key, max] of [["ogTitle", 200], ["ogDescription", 400]] as const) { const v = cleanText(b[key], max); if (v !== undefined) data[key] = v; }
    if (b.ogImageUrl !== undefined) { const v = cleanUrl(b.ogImageUrl); if (v === undefined) return reply.code(400).send({ error: "ogImageUrl must be a web address (https://...)" }); data.ogImageUrl = v; }
    return prisma.challenge.update({ where: { id: Number(req.params.id) }, data });
  });

  app.post<{ Params: { id: string }; Body: { trackId: number } }>("/api/challenges/:id/submit", { preHandler: requireAuth }, async (req, reply) => {
    const challenge = await prisma.challenge.findUnique({ where: { id: Number(req.params.id) } });
    if (!challenge) return reply.code(404).send({ error: "no such challenge" });
    if (!acceptsSubmissions(challenge)) return reply.code(400).send({ error: "this challenge is no longer accepting submissions" });
    const track = await prisma.communityTrack.findUnique({ where: { id: req.body.trackId }, include: { album: true } });
    if (!track || track.album.ownerId !== req.user!.id) return reply.code(403).send({ error: "you can only submit your own tracks" });
    try {
      const submission = await prisma.challengeSubmission.create({
        data: { challengeId: challenge.id, trackId: track.id, userId: req.user!.id },
      });
      return reply.code(201).send(submission);
    } catch {
      return reply.code(409).send({ error: "already submitted this track to this challenge" });
    }
  });

  app.delete<{ Params: { id: string } }>("/api/challenge-submissions/:id", { preHandler: requireAuth }, async (req, reply) => {
    const submission = await prisma.challengeSubmission.findUnique({ where: { id: Number(req.params.id) } });
    if (!submission) return reply.code(404).send({ error: "no such submission" });
    if (submission.userId !== req.user!.id) return reply.code(403).send({ error: "not yours" });
    await prisma.challengeSubmission.delete({ where: { id: submission.id } });
    return { status: "ok" };
  });
}
