import type { FastifyInstance } from "fastify";
import { prisma } from "../lib/prisma.js";
import { requireAdmin } from "../lib/auth.js";
import { isPublicChannel, plainExcerpt } from "../lib/publicChannels.js";

// The admin's homepage settings: which releases the Releases block shows (and in what order), and the Echo pool.

const RELEASE_KINDS = ["album", "member", "playlist"] as const;
type ReleaseKind = (typeof RELEASE_KINDS)[number];
const isKind = (k: unknown): k is ReleaseKind => typeof k === "string" && (RELEASE_KINDS as readonly string[]).includes(k);
const MAX_PINNED = 24;
const utcDay = (d: Date) => d.toISOString().slice(0, 10);

export async function homepageRoutes(app: FastifyInstance): Promise<void> {
  // ---- Releases: what can be picked, and what is picked now (in order)
  app.get("/api/admin/home/releases", { preHandler: requireAdmin }, async () => {
    const [rows, albums, members, playlists] = await Promise.all([
      prisma.homeRelease.findMany({ orderBy: { position: "asc" } }),
      prisma.album.findMany({ orderBy: { createdAt: "desc" }, take: 200, select: { id: true, slug: true, title: true, coverArtUrl: true, branch: { select: { name: true } }, _count: { select: { tracks: true } } } }),
      prisma.communityAlbum.findMany({ where: { submissionStatus: null }, orderBy: { createdAt: "desc" }, take: 200, select: { id: true, slug: true, title: true, coverArtUrl: true, owner: { select: { username: true } }, _count: { select: { tracks: true } } } }),
      prisma.playlist.findMany({ orderBy: { createdAt: "desc" }, take: 200, select: { id: true, slug: true, title: true, previewImageUrl: true, owner: { select: { username: true } } } }),
    ]);
    const candidates = {
      album: albums.map((a) => ({ id: a.id, slug: a.slug, title: a.title, sub: a.branch.name, image: a.coverArtUrl, tracks: a._count.tracks })),
      member: members.map((a) => ({ id: a.id, slug: a.slug, title: a.title, sub: a.owner.username, image: a.coverArtUrl, tracks: a._count.tracks })),
      playlist: playlists.map((p) => ({ id: p.id, slug: p.slug, title: p.title, sub: p.owner.username, image: p.previewImageUrl, tracks: 0 })),
    };
    const byKind: Record<ReleaseKind, Map<number, (typeof candidates.album)[number]>> = {
      album: new Map(candidates.album.map((c) => [c.id, c])),
      member: new Map(candidates.member.map((c) => [c.id, c])),
      playlist: new Map(candidates.playlist.map((c) => [c.id, c])),
    };
    const selected = rows.map((r) => {
      const hit = isKind(r.kind) ? byKind[r.kind].get(r.refId) : undefined;
      return { kind: r.kind, refId: r.refId, title: hit?.title ?? "(no longer there)", sub: hit?.sub ?? "", image: hit?.image ?? null, missing: !hit };
    });
    return { selected, candidates };
  });

  // Replaces the whole list: the order sent is the order shown. An empty list goes back to the automatic newest releases.
  app.put<{ Body: { items?: { kind?: string; refId?: number }[] } }>("/api/admin/home/releases", { preHandler: requireAdmin }, async (req, reply) => {
    if (!Array.isArray(req.body?.items)) return reply.code(400).send({ error: "items are required" });
    const seen = new Set<string>();
    const items: { kind: ReleaseKind; refId: number }[] = [];
    for (const it of req.body.items.slice(0, MAX_PINNED)) {
      if (!isKind(it?.kind) || !Number.isInteger(it?.refId)) return reply.code(400).send({ error: "each release needs a kind and an id" });
      const key = `${it.kind}:${it.refId}`;
      if (seen.has(key)) continue;
      seen.add(key);
      items.push({ kind: it.kind, refId: Number(it.refId) });
    }
    await prisma.$transaction([
      prisma.homeRelease.deleteMany({}),
      ...(items.length ? [prisma.homeRelease.createMany({ data: items.map((it, i) => ({ ...it, position: i + 1 })) })] : []),
    ]);
    return { status: "ok", count: items.length };
  });

  // ---- Echo: the pool the homepage cycles through
  app.get("/api/admin/echo", { preHandler: requireAdmin }, async () => prisma.echoEntry.findMany({ orderBy: [{ position: "asc" }, { id: "asc" }] }));

  // The chat messages that are in Echo already (the chat's menu asks this to show Add or Remove).
  app.get("/api/admin/echo/message-ids", { preHandler: requireAdmin }, async () => {
    const rows = await prisma.echoEntry.findMany({ where: { messageId: { not: null } }, select: { messageId: true } });
    return rows.map((r) => r.messageId);
  });

  // Add a chat message (by its id), or write one by hand (text and who said it).
  app.post<{ Body: { messageId?: number; text?: string; author?: string; channelName?: string; href?: string } }>("/api/admin/echo", { preHandler: requireAdmin }, async (req, reply) => {
    const b = req.body ?? {};
    const last = await prisma.echoEntry.aggregate({ _max: { position: true } });
    const position = (last._max.position ?? 0) + 1;
    if (b.messageId !== undefined) {
      const m = await prisma.message.findUnique({
        where: { id: Number(b.messageId) },
        select: { id: true, contentRaw: true, createdAt: true, isDeleted: true, kind: true, author: { select: { username: true } }, channel: { select: { slug: true, name: true, branchId: true, branch: { select: { visibility: true } } } } },
      });
      if (!m || m.isDeleted || m.kind !== "text" || !isPublicChannel(m.channel)) return reply.code(400).send({ error: "only a text message from a public chat can go to Echo" });
      const text = plainExcerpt(m.contentRaw, 400);
      if (text.length < 10) return reply.code(400).send({ error: "that message is too short to stand alone in Echo" });
      const exists = await prisma.echoEntry.findUnique({ where: { messageId: m.id }, select: { id: true } });
      if (exists) return reply.code(409).send({ error: "That message is already in Echo." });
      const entry = await prisma.echoEntry.create({
        data: { messageId: m.id, text, author: m.author.username, channelName: m.channel.name, href: `/topic/${m.channel.slug}?day=${utcDay(m.createdAt)}#m-${m.id}`, messageAt: m.createdAt, position },
      });
      return reply.code(201).send(entry);
    }
    const text = typeof b.text === "string" ? b.text.trim().slice(0, 600) : "";
    const author = typeof b.author === "string" ? b.author.trim().slice(0, 60) : "";
    if (text.length < 10 || !author) return reply.code(400).send({ error: "write the words, and who said them" });
    const href = typeof b.href === "string" && /^(\/|https?:\/\/)\S+$/.test(b.href.trim()) ? b.href.trim().slice(0, 300) : "/telemetry";
    const channelName = typeof b.channelName === "string" && b.channelName.trim() ? b.channelName.trim().slice(0, 80) : "Exomusica";
    return reply.code(201).send(await prisma.echoEntry.create({ data: { text, author, channelName, href, position } }));
  });

  app.patch<{ Params: { id: string }; Body: { text?: string; author?: string; href?: string } }>("/api/admin/echo/:id", { preHandler: requireAdmin }, async (req, reply) => {
    const b = req.body ?? {};
    const data: { text?: string; author?: string; href?: string } = {};
    if (typeof b.text === "string") data.text = b.text.trim().slice(0, 600);
    if (typeof b.author === "string") data.author = b.author.trim().slice(0, 60);
    if (typeof b.href === "string") {
      if (!/^(\/|https?:\/\/)\S+$/.test(b.href.trim())) return reply.code(400).send({ error: "the link must start with / or https://" });
      data.href = b.href.trim().slice(0, 300);
    }
    if (data.text !== undefined && data.text.length < 10) return reply.code(400).send({ error: "a message needs a few more words" });
    return prisma.echoEntry.update({ where: { id: Number(req.params.id) }, data });
  });

  app.put<{ Body: { ids?: number[] } }>("/api/admin/echo/order", { preHandler: requireAdmin }, async (req, reply) => {
    const ids = Array.isArray(req.body?.ids) ? req.body.ids.filter((n) => Number.isInteger(n)) : [];
    if (ids.length === 0) return reply.code(400).send({ error: "ids are required" });
    await prisma.$transaction(ids.map((id, i) => prisma.echoEntry.updateMany({ where: { id }, data: { position: i + 1 } })));
    return { status: "ok" };
  });

  app.delete<{ Params: { id: string } }>("/api/admin/echo/:id", { preHandler: requireAdmin }, async (req, reply) => {
    await prisma.echoEntry.deleteMany({ where: { id: Number(req.params.id) } });
    return reply.code(204).send();
  });

  app.delete<{ Params: { messageId: string } }>("/api/admin/echo/by-message/:messageId", { preHandler: requireAdmin }, async (req, reply) => {
    await prisma.echoEntry.deleteMany({ where: { messageId: Number(req.params.messageId) } });
    return reply.code(204).send();
  });
}
