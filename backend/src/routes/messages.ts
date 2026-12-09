import { PUBLIC_CHANNEL_FILTER, isPublicChannel, plainExcerpt, attachmentOnlyLabel } from "../lib/publicChannels.js";
import { canRestore } from "../lib/trash.js";
import type { FastifyInstance } from "fastify";
import { prisma } from "../lib/prisma.js";
import { requireAuth, verifyToken } from "../lib/auth.js";
import { toDayKey } from "../lib/dayKey.js";
import { toMessageDTO, toMessageDTOs } from "../lib/messageDto.js";
import { broadcast } from "../lib/chatHub.js";
import { sendTemplatedMail } from "../lib/emailTemplates.js";
import { createNotification } from "../lib/notify.js";
import { resolveMentions, toDiscordMentions } from "../lib/mentions.js";
import { parseSearchQuery } from "../lib/searchQuery.js";
import { walkChannelHistoryInChunks } from "../lib/messageChunking.js";
import { cleanKind, optionCountOf, pollTally } from "../lib/chatKinds.js";
import { fillDiscordIds, forwardMessageToDiscord, sendDiscordDM, triggerDiscordTyping } from "../lib/discordBot.js";

const messageInclude = {
  author: { select: { username: true, avatarUrl: true, signature: true, isGhost: true, discordUsername: true, discordUserId: true, linkedUserId: true, linkedUser: { select: { username: true, avatarUrl: true, signature: true } } } },
  reactions: { include: { emoji: true, user: { select: { username: true } } } },
  attachments: true,
  replyTo: { select: { id: true, contentRaw: true, discordMessageId: true, author: { select: { username: true } } } },
} as const;

interface MessageQuery {
  day?: string; // YYYY-MM-DD - archived-day view
  around?: string; // unix seconds - a window of messages either side of that moment (the time slider)
  olderThan?: string; // unix seconds - the page of messages before that moment, for scrolling up in a window
  newerThan?: string; // unix seconds - the page of messages after that moment, for scrolling down in a window
  before?: string; // message id cursor - live feed pagination
  q?: string; // search string - scoped to this channel
  limit?: string;
}

export async function messageRoutes(app: FastifyInstance): Promise<void> {
  app.get<{ Params: { slug: string }; Querystring: MessageQuery }>(
    "/api/channels/:slug/messages",
    async (req, reply) => {
      const channel = await prisma.forumChannel.findUnique({ where: { slug: req.params.slug } });
      if (!channel) return reply.code(404).send({ error: "no such channel" });

      const limit = Math.min(Number(req.query.limit ?? 100), 300);
      const { day, before, q, around, olderThan, newerThan } = req.query;

      // --- a window around a moment, and the pages either side of it (the time slider) ---
      if (around !== undefined || olderThan !== undefined || newerThan !== undefined) {
        const page = Math.min(Math.max(1, limit), 300);
        if (around !== undefined) {
          const at = new Date(Number(around) * 1000);
          const half = Math.max(1, Math.floor(page / 2));
          const [older, newer] = await Promise.all([
            prisma.message.findMany({ where: { channelId: channel.id, createdAt: { lte: at } }, include: messageInclude, orderBy: { createdAt: "desc" }, take: half }),
            prisma.message.findMany({ where: { channelId: channel.id, createdAt: { gt: at } }, include: messageInclude, orderBy: { createdAt: "asc" }, take: half }),
          ]);
          return toMessageDTOs([...older.reverse(), ...newer]);
        }
        if (olderThan !== undefined) {
          const rows = await prisma.message.findMany({ where: { channelId: channel.id, createdAt: { lt: new Date(Number(olderThan) * 1000) } }, include: messageInclude, orderBy: { createdAt: "desc" }, take: page });
          return (await toMessageDTOs(rows)).reverse();
        }
        const rows = await prisma.message.findMany({ where: { channelId: channel.id, createdAt: { gt: new Date(Number(newerThan) * 1000) } }, include: messageInclude, orderBy: { createdAt: "asc" }, take: page });
        return toMessageDTOs(rows);
      }

      // --- search: scoped to this channel, most recent match first --------
      if (q) {
        const parsed = parseSearchQuery(q);

        const textSearchIds = parsed.text
          ? (
              await prisma.$queryRaw<{ id: number }[]>`
                SELECT id FROM "Message"
                WHERE "channelId" = ${channel.id}
                  AND "isDeleted" = false
                  AND to_tsvector('english', "contentRaw") @@ plainto_tsquery('english', ${parsed.text})
                ORDER BY "createdAt" DESC
                LIMIT ${limit}
              `
            ).map((r) => r.id)
          : null;
        if (textSearchIds && textSearchIds.length === 0) return []; // free text matched nothing - has:/from: can't narrow further

        const author = parsed.fromUsername ? await prisma.user.findUnique({ where: { username: parsed.fromUsername } }) : null;
        if (parsed.fromUsername && !author) return []; // named user doesn't exist - no point querying

        const hasConditions = parsed.hasFilters.map((h) => {
          if (h === "link") return { contentRaw: { contains: "http" } };
          if (h === "sound") {
            return {
              OR: [{ attachments: { some: { mimeType: { startsWith: "audio/" } } } }, { contentRaw: { contains: "track:" } }],
            };
          }
          return { attachments: { some: { mimeType: { startsWith: `${h}/` } } } }; // image/ or video/
        });

        const messages = await prisma.message.findMany({
          where: {
            channelId: channel.id,
            isDeleted: false,
            ...(textSearchIds ? { id: { in: textSearchIds } } : {}),
            ...(author ? { authorId: author.id } : {}),
            ...(hasConditions.length > 0 ? { AND: hasConditions } : {}),
          },
          include: messageInclude,
          orderBy: { createdAt: "desc" },
          take: limit,
        });
        return toMessageDTOs(messages);
      }

      // --- archived day view: the whole day, chronological ----------------
      if (day) {
        const dayKey = toDayKey(new Date(day));
        const messages = await prisma.message.findMany({
          where: { channelId: channel.id, dayKey },
          include: messageInclude,
          orderBy: { createdAt: "asc" },
        });
        return toMessageDTOs(messages);
      }

      // --- live feed: most recent first, paginate backward with `before` --
      // Uses Prisma's cursor+skip pagination (paginate by *position in the
      // requested order*) rather than "WHERE id < before" - a raw id
      // comparison would silently break once a channel has Discord history
      // backfilled into it, since those imported rows get higher ids than
      // their (older) createdAt timestamps.
      const messages = await prisma.message.findMany({
        where: { channelId: channel.id },
        include: messageInclude,
        orderBy: { createdAt: "desc" },
        take: limit,
        ...(before ? { cursor: { id: Number(before) }, skip: 1 } : {}),
      });
      const dtos = await toMessageDTOs(messages);
      return dtos.reverse(); // oldest-first for display
    },
  );

  // The moments of a room's messages, oldest first, for the time slider: one per message, every nth one once a room is very long.
  app.get<{ Params: { slug: string } }>("/api/channels/:slug/timeline", async (req, reply) => {
    const channel = await prisma.forumChannel.findUnique({ where: { slug: req.params.slug }, select: { id: true } });
    if (!channel) return reply.code(404).send({ error: "no such channel" });
    const rows = await prisma.message.findMany({ where: { channelId: channel.id }, select: { createdAt: true }, orderBy: { createdAt: "asc" } });
    const MAX_STOPS = 4000;
    const stride = Math.max(1, Math.ceil(rows.length / MAX_STOPS));
    const times: number[] = [];
    for (let i = 0; i < rows.length; i += stride) times.push(Math.floor(rows[i].createdAt.getTime() / 1000));
    reply.header("cache-control", "public, max-age=60");
    return { total: rows.length, stride, times };
  });

  // Site-wide, any channel, regardless of follow status - powers the
  // notification widget's "recent activity" section and the client-side
  // check for whether an unfollowed-topic message deserves a sound.
  // Powers the notification widget. Only chats the public may read: a hidden branch's chat must not leak through here.
  app.get<{ Querystring: { limit?: string } }>("/api/recent-messages", async (req) => {
    const limit = Math.max(1, Math.min(Math.floor(Number(req.query.limit)) || 3, 20));
    const messages = await prisma.message.findMany({
      where: { isDeleted: false, channel: PUBLIC_CHANNEL_FILTER },
      orderBy: { createdAt: "desc" },
      take: limit,
      include: {
        author: { select: { username: true } },
        channel: { select: { slug: true, name: true, branchId: true, branch: { select: { visibility: true } } } },
        attachments: { select: { filename: true }, take: 3 },
      },
    });
    return messages
      .filter((m) => isPublicChannel(m.channel)) // belt and braces: never rely on the query filter alone
      .map((m) => ({
        id: m.id,
        channelSlug: m.channel.slug,
        channelName: m.channel.name,
        authorUsername: m.author.username,
        excerpt: plainExcerpt(m.contentRaw, 120) || attachmentOnlyLabel(m.attachments.map((a) => a.filename)),
        unixTimestamp: Math.floor(m.createdAt.getTime() / 1000),
      }));
  });

  // Distinct authors in this channel - powers the from: search autocomplete.
  app.get<{ Params: { slug: string } }>("/api/channels/:slug/participants", async (req, reply) => {
    const channel = await prisma.forumChannel.findUnique({ where: { slug: req.params.slug } });
    if (!channel) return reply.code(404).send({ error: "no such channel" });
    const rows = await prisma.message.findMany({
      where: { channelId: channel.id, isDeleted: false },
      select: { author: { select: { username: true } } },
      distinct: ["authorId"],
    });
    return rows.map((r) => r.author.username);
  });

  // Ephemeral - no persistence, just relayed to everyone else currently
  // watching this channel. The client is responsible for re-sending every
  // few seconds while the composer has content, and for clearing its own
  // display of this after a short timeout if no further ping arrives (so a
  // dropped connection or closed tab doesn't leave a stale "typing" shown
  // forever to everyone else).
  app.post<{ Params: { slug: string } }>("/api/channels/:slug/typing", { preHandler: requireAuth }, async (req, reply) => {
    broadcast(req.params.slug, { type: "typing", username: req.user!.username });
    const channel = await prisma.forumChannel.findUnique({ where: { slug: req.params.slug }, select: { discordChannelId: true } });
    if (channel?.discordChannelId) void triggerDiscordTyping(channel.discordChannelId);
    return reply.code(204).send();
  });

  app.get("/api/channels/:slug/archive", async (req, reply) => {
    const { slug } = req.params as { slug: string };
    const channel = await prisma.forumChannel.findUnique({ where: { slug } });
    if (!channel) return reply.code(404).send({ error: "no such channel" });

    // groupBy only returns dayKeys that actually have messages, so empty
    // days never show up in the calendar - no pruning job needed.
    const days = await prisma.message.groupBy({
      by: ["dayKey"],
      where: { channelId: channel.id, isDeleted: false },
      _count: { id: true },
      orderBy: { dayKey: "desc" },
    });
    return days.map((d) => ({ day: d.dayKey.toISOString().slice(0, 10), messageCount: d._count.id }));
  });

  app.post<{ Params: { slug: string }; Body: { contentRaw: string; replyToId?: number; attachmentIds?: number[]; kind?: string; data?: unknown } }>(
    "/api/channels/:slug/messages",
    { preHandler: requireAuth },
    async (req, reply) => {
      const { replyToId, attachmentIds } = req.body ?? {};
      let contentRaw = req.body?.contentRaw ?? "";
      let kind = "text";
      let data: object | null = null;
      if (req.body?.kind && req.body.kind !== "text") {
        // a structured message: the plain-text version is written here, never taken from the client
        const c = cleanKind(req.body.kind, req.body.data);
        if (!c.ok) return reply.code(400).send({ error: c.error });
        kind = c.kind; data = c.data; contentRaw = c.text;
      }
      if (!contentRaw?.trim() && (!attachmentIds || attachmentIds.length === 0)) {
        return reply.code(400).send({ error: "contentRaw or at least one attachment is required" });
      }

      const channel = await prisma.forumChannel.findUnique({ where: { slug: req.params.slug } });
      if (!channel) return reply.code(404).send({ error: "no such channel" });

      const now = new Date();
      const message = await prisma.message.create({
        data: {
          channelId: channel.id,
          authorId: req.user!.id,
          createdAt: now,
          dayKey: toDayKey(now),
          replyToId: replyToId ?? null,
          contentRaw,
          kind,
          ...(data ? { data } : {}),
        },
      });

      if (attachmentIds && attachmentIds.length > 0) {
        // Only attach files this user uploaded and that aren't already
        // claimed by another message - prevents linking someone else's
        // upload, or the same upload, into two messages.
        await prisma.attachment.updateMany({
          where: { id: { in: attachmentIds }, uploaderId: req.user!.id, messageId: null },
          data: { messageId: message.id },
        });
      }

      // Posting in a topic implies interest in it - auto-follow so replies
      // trigger the normal email/notification path. upsert rather than
      // create so this is a no-op if they already follow it.
      await prisma.channelFollow.upsert({
        where: { userId_channelId: { userId: req.user!.id, channelId: channel.id } },
        create: { userId: req.user!.id, channelId: channel.id },
        update: {},
      });

      const full = await prisma.message.findUniqueOrThrow({ where: { id: message.id }, include: messageInclude });
      const dto = await toMessageDTO(full);
      broadcast(channel.slug, { type: "message.create", message: dto });

      const mentioned = await resolveMentions(prisma, contentRaw, req.user!.id);
      for (const m of mentioned) {
        if (m.isGhost) continue;
        void createNotification(
          m.id,
          "mention",
          `${dto.authorUsername} mentioned you`,
          `In ${channel.name}: ${contentRaw.slice(0, 120)}`,
          { channelSlug: channel.slug, messageId: message.id },
        ).catch((err) => app.log.error(err, "mention createNotification failed"));
      }

      // @name becomes a real <@id> mention for every mentioned member whose Discord account can be found (their id, a linked account's, or by their Discord username)
      const { content: contentForDiscord, userIds: mentionUserIds } = toDiscordMentions(contentRaw, await fillDiscordIds(mentioned));
      void forwardMessageToDiscord(
        channel.slug,
        dto.authorUsername,
        contentForDiscord,
        { discordUserId: full.author.discordUserId, discordUsername: full.author.discordUsername },
        {
          attachments: dto.attachments.map((a) => ({ url: `https://exomusica.com${a.url}`, filename: a.filename })),
          mentionUserIds,
          authorUserId: req.user!.id,
          replyTo: dto.replyPreview
            ? { discordMessageId: full.replyTo?.discordMessageId ?? null, authorUsername: dto.replyPreview.authorUsername, excerpt: dto.replyPreview.excerpt }
            : null,
        },
      ).then((discordMessageId) => {
        if (discordMessageId) return prisma.message.update({ where: { id: message.id }, data: { discordMessageId } });
      }).catch((err) => app.log.error(err, "Discord forward failed"));

      // Fire-and-forget: followers who want replies on this specific topic
      // (global notifyFollowedReplies AND this follow's own notifyOnReply,
      // both default true), excluding whoever just posted.
      void (async () => {
        const followers = await prisma.channelFollow.findMany({
          where: { channelId: channel.id, notifyOnReply: true, userId: { not: req.user!.id } },
          include: { user: true },
        });
        for (const f of followers) {
          if (f.user.isGhost) continue;
          void createNotification(
            f.userId,
            "message_followed_topic",
            `New activity in ${channel.name}`,
            `${full.author.username}: ${contentRaw.slice(0, 120)}`,
            { channelSlug: channel.slug, messageId: message.id },
          ).catch((err) => app.log.error(err, "createNotification failed"));
          if (f.user.notifyFollowedReplies && f.user.email) {
            void sendTemplatedMail("TOPIC_REPLY", f.user.email, f.user.username, {
              channelName: channel.name,
              authorUsername: full.author.username,
              messageExcerpt: contentRaw.slice(0, 200),
              messageUrl: `https://exomusica.com/topic/${channel.slug}#m-${message.id}`,
            }).catch((err) => app.log.error(err, "sendTemplatedMail failed"));
          }
          if (f.user.notifyDiscordFollowedReplies && (f.user.discordUserId || f.user.discordUsername)) {
            void sendDiscordDM(
              { discordUserId: f.user.discordUserId, discordUsername: f.user.discordUsername },
              `New activity in ${channel.name} - ${full.author.username}: ${contentRaw.slice(0, 150)}\nhttps://exomusica.com/topic/${channel.slug}#m-${message.id}`,
            );
          }
        }
      })().catch((err) => app.log.error(err, "follower-notification background task failed"));

      return reply.code(201).send(dto);
    },
  );

  // Poll / A/B results for the viewer. Counts stay hidden until you have voted (or wrote it), so the numbers can't steer the vote.
  app.get<{ Params: { id: string } }>("/api/messages/:id/poll", async (req, reply) => {
    const viewer = req.headers.authorization?.startsWith("Bearer ") ? verifyToken(req.headers.authorization.slice(7)) : null;
    const m = await prisma.message.findUnique({ where: { id: Number(req.params.id) || 0 }, select: { id: true, kind: true, data: true, authorId: true, isDeleted: true } });
    const n = m ? optionCountOf(m.kind, m.data) : 0;
    if (!m || m.isDeleted || n === 0) return reply.code(404).send({ error: "no such poll" });
    const votes = await prisma.pollVote.findMany({ where: { messageId: m.id }, select: { userId: true, option: true } });
    const mine = viewer ? votes.find((v) => v.userId === viewer.id)?.option ?? null : null;
    const t = pollTally(n, votes.map((v) => v.option));
    const show = mine !== null || viewer?.id === m.authorId || !!viewer?.isAdmin;
    return { mine, total: t.total, counts: show ? t.counts : null };
  });

  app.post<{ Params: { id: string }; Body: { option?: number } }>("/api/messages/:id/vote", { preHandler: requireAuth }, async (req, reply) => {
    const m = await prisma.message.findUnique({ where: { id: Number(req.params.id) || 0 }, include: { channel: { select: { slug: true } } } });
    const n = m ? optionCountOf(m.kind, m.data) : 0;
    if (!m || m.isDeleted || n === 0) return reply.code(404).send({ error: "no such poll" });
    const option = Number(req.body?.option);
    if (!Number.isInteger(option) || option < 0 || option >= n) return reply.code(400).send({ error: "no such option" });
    await prisma.pollVote.upsert({ where: { messageId_userId: { messageId: m.id, userId: req.user!.id } }, create: { messageId: m.id, userId: req.user!.id, option }, update: { option } });
    broadcast(m.channel.slug, { type: "poll.vote", messageId: m.id });
    return reply.code(204).send();
  });

  app.patch<{ Params: { id: string }; Body: { contentRaw: string } }>(
    "/api/messages/:id",
    { preHandler: requireAuth },
    async (req, reply) => {
      const contentRaw = req.body?.contentRaw;
      if (!contentRaw?.trim()) return reply.code(400).send({ error: "contentRaw is required" });
      const id = Number(req.params.id);
      const existing = await prisma.message.findUnique({ where: { id }, include: { channel: true } });
      if (!existing || existing.isDeleted) return reply.code(404).send({ error: "no such message" });
      if (existing.authorId !== req.user!.id && !req.user!.isAdmin) {
        return reply.code(403).send({ error: "not your message" });
      }
      if (existing.kind !== "text") return reply.code(400).send({ error: "A call, report, poll or clip can't be edited: delete it and send a new one." });
      const updated = await prisma.message.update({
        where: { id },
        data: { contentRaw, editedAt: new Date() },
        include: messageInclude,
      });
      const dto = await toMessageDTO(updated);
      broadcast(existing.channel.slug, { type: "message.update", message: dto });
      return dto;
    },
  );

  // Undo a delete: the author or an admin, while the message is still in the 30-day trash.
  app.post<{ Params: { id: string } }>("/api/messages/:id/restore", { preHandler: requireAuth }, async (req, reply) => {
    const id = Number(req.params.id);
    const m = await prisma.message.findUnique({ where: { id }, include: { channel: true } });
    if (!m || !canRestore(m)) return reply.code(404).send({ error: "that message can't be restored" });
    const own = m.authorId === req.user!.id;
    if (!own && !req.user!.isAdmin) return reply.code(403).send({ error: "not your message" });
    const updated = await prisma.message.update({ where: { id }, data: { isDeleted: false, deletedAt: null }, include: messageInclude });
    if (!own) await prisma.auditLog.create({ data: { actorId: req.user!.id, action: "message.restore", targetType: "Message", targetId: id } });
    const dto = await toMessageDTO(updated);
    broadcast(m.channel.slug, { type: "message.update", message: dto });
    return dto;
  });

  app.delete<{ Params: { id: string } }>(
    "/api/messages/:id",
    { preHandler: requireAuth },
    async (req, reply) => {
      const id = Number(req.params.id);
      const existing = await prisma.message.findUnique({ where: { id }, include: { channel: true } });
      if (!existing || existing.isDeleted) return reply.code(404).send({ error: "no such message" });
      const isOwnMessage = existing.authorId === req.user!.id;
      if (!isOwnMessage && !req.user!.isAdmin) {
        return reply.code(403).send({ error: "not your message" });
      }
      // Soft delete: the text and the files stay for 30 days so it can be restored; the hourly sweep clears the files after that.
      await prisma.message.update({ where: { id }, data: { isDeleted: true, deletedAt: new Date() } });
      if (!isOwnMessage) {
        await prisma.auditLog.create({
          data: { actorId: req.user!.id, action: "message.moderate_delete", targetType: "Message", targetId: id },
        });
      }
      broadcast(existing.channel.slug, { type: "message.delete", messageId: id });
      return reply.code(204).send();
    },
  );

  // Full chat export - walks the whole channel history in chunks of 300
  // (never loads it all into memory at once) and returns a plain-text
  // file: one line per message, "YYYY-MM-DD-HH-MM-SS:username:message".
  app.get<{ Params: { slug: string } }>("/api/channels/:slug/export", { preHandler: requireAuth }, async (req, reply) => {
    const channel = await prisma.forumChannel.findUnique({ where: { slug: req.params.slug } });
    if (!channel) return reply.code(404).send({ error: "not found" });

    const lines: string[] = [];
    await walkChannelHistoryInChunks(prisma, channel.id, async (batch) => {
      const full = await prisma.message.findMany({
        where: { id: { in: batch.map((m) => m.id) } },
        orderBy: { createdAt: "asc" },
        include: { author: { select: { username: true, isGhost: true, linkedUser: { select: { username: true } } } } },
      });
      for (const m of full) {
        if (m.isDeleted) continue;
        const ts = m.createdAt.toISOString().slice(0, 19).replace("T", "-").replace(/:/g, "-");
        const text = m.contentRaw.replace(/\n/g, " ");
        const username = m.author.isGhost && m.author.linkedUser ? m.author.linkedUser.username : m.author.username;
        lines.push(`${ts}:${username}:${text}`);
      }
    });

    reply.header("Content-Type", "text/plain; charset=utf-8");
    reply.header("Content-Disposition", `attachment; filename="${req.params.slug}-export.txt"`);
    return lines.join("\n");
  });

  // Attachment list for the export - the export itself is plain text, so
  // attachments are handed back as a flat list of URLs/filenames for the
  // user to download individually rather than bundling a zip server-side.
  app.get<{ Params: { slug: string } }>("/api/channels/:slug/export/attachments", { preHandler: requireAuth }, async (req, reply) => {
    const channel = await prisma.forumChannel.findUnique({ where: { slug: req.params.slug } });
    if (!channel) return reply.code(404).send({ error: "not found" });

    const attachments: { filename: string; url: string; createdAt: string }[] = [];
    await walkChannelHistoryInChunks(prisma, channel.id, async (batch) => {
      const full = await prisma.message.findMany({
        where: { id: { in: batch.map((m) => m.id) }, isDeleted: false },
        orderBy: { createdAt: "asc" },
        include: { attachments: true },
      });
      for (const m of full) {
        for (const a of m.attachments) {
          attachments.push({ filename: a.filename, url: a.storagePath, createdAt: m.createdAt.toISOString() });
        }
      }
    });
    return attachments;
  });
}
