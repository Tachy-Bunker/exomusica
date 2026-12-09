import type { FastifyInstance } from "fastify";
import { prisma } from "../lib/prisma.js";
import { requireAdmin } from "../lib/auth.js";
import { PUBLIC_CHANNEL_FILTER, plainExcerpt } from "../lib/publicChannels.js";

/** Admin anchors: a message an admin pins to an album. The album's page lists them as "Discussed in". */
export async function anchorRoutes(app: FastifyInstance): Promise<void> {
  // Public: the anchors of one album, newest first. Messages that were deleted or sit in a hidden room are left out.
  app.get<{ Params: { slug: string } }>("/api/albums/:slug/discussed", async (req, reply) => {
    const album = await prisma.album.findUnique({ where: { slug: req.params.slug }, select: { id: true } });
    if (!album) return reply.code(404).send({ error: "no such album" });
    const rows = await prisma.conversationAnchor.findMany({
      where: { albumId: album.id, message: { isDeleted: false, channel: PUBLIC_CHANNEL_FILTER } },
      include: { message: { select: { id: true, contentRaw: true, createdAt: true, dayKey: true, author: { select: { username: true } }, channel: { select: { slug: true, name: true } } } } },
      orderBy: { message: { createdAt: "desc" } },
      take: 12,
    });
    reply.header("cache-control", "public, max-age=30");
    return rows.map((r) => ({
      id: r.id,
      messageId: r.message.id,
      channelSlug: r.message.channel.slug,
      channelName: r.message.channel.name,
      day: r.message.dayKey.toISOString().slice(0, 10),
      unixTimestamp: Math.floor(r.message.createdAt.getTime() / 1000),
      authorUsername: r.message.author.username,
      excerpt: plainExcerpt(r.message.contentRaw, 140),
    }));
  });

  app.post<{ Body: { messageId?: number; albumSlug?: string } }>("/api/admin/anchors", { preHandler: requireAdmin }, async (req, reply) => {
    const messageId = Number(req.body?.messageId);
    const albumSlug = typeof req.body?.albumSlug === "string" ? req.body.albumSlug : "";
    if (!Number.isInteger(messageId) || messageId <= 0 || !albumSlug) return reply.code(400).send({ error: "messageId and albumSlug are required" });
    const [message, album] = await Promise.all([
      prisma.message.findUnique({ where: { id: messageId }, select: { id: true, isDeleted: true } }),
      prisma.album.findUnique({ where: { slug: albumSlug }, select: { id: true } }),
    ]);
    if (!message || message.isDeleted) return reply.code(404).send({ error: "no such message" });
    if (!album) return reply.code(404).send({ error: "no such album" });
    const row = await prisma.conversationAnchor.upsert({
      where: { messageId_albumId: { messageId: message.id, albumId: album.id } },
      create: { messageId: message.id, albumId: album.id, createdById: req.user!.id },
      update: {},
    });
    return reply.code(201).send({ id: row.id });
  });

  app.delete<{ Params: { id: string } }>("/api/admin/anchors/:id", { preHandler: requireAdmin }, async (req, reply) => {
    await prisma.conversationAnchor.deleteMany({ where: { id: Number(req.params.id) } });
    return reply.code(204).send();
  });
}
