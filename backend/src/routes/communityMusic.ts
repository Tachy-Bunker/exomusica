import { followChannelForEveryone, followAllChannelsFor } from "../lib/follows.js";
import { playlistSlots } from "./upgrades.js";
import { parseCoverLink } from "../lib/coverLink.js";
import { probeAudioTags, titleFor } from "../lib/audioTags.js";
import type { FastifyInstance } from "fastify";
import type { Prisma } from "@prisma/client";
import { prisma } from "../lib/prisma.js";
import { requireAuth, requireAdmin, verifyToken } from "../lib/auth.js";
import { saveCommunityTrackAudio, saveCommunityAlbumCover, deleteAttachmentAndReclaim } from "../lib/storage.js";
import { slotState } from "../lib/wanted.js";
import { answeredComment, revisionsToPrune } from "../lib/trackRevisions.js";
import { resolvePlayableUrl } from "../lib/embeds.js";
import { isWaveProfile } from "../lib/waveProfile.js";
import { probeAudioDuration } from "../lib/audioProbe.js";
import { deletePlaylistPreview, regeneratePlaylistPreview } from "../lib/playlistPreview.js";
import { checkUrlShape } from "../lib/netGuard.js";

async function uniqueCommunityAlbumSlug(title: string): Promise<string> {
  const base = title.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "album";
  let slug = base;
  let n = 1;
  while (await prisma.communityAlbum.findUnique({ where: { slug } })) {
    slug = `${base}-${++n}`;
  }
  return slug;
}
async function uniqueChannelSlug(title: string): Promise<string> {
  const base = title.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "channel";
  let slug = base;
  let n = 1;
  while (await prisma.forumChannel.findUnique({ where: { slug } })) {
    slug = `${base}-${++n}`;
  }
  return slug;
}
async function uniquePlaylistSlug(title: string): Promise<string> {
  const base = title.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "playlist";
  let slug = base;
  let n = 1;
  while (await prisma.playlist.findUnique({ where: { slug } })) {
    slug = `${base}-${++n}`;
  }
  return slug;
}

function formatFromMime(mimeType: string): "MP3" | "WAV" | "FLAC" | "OGG" | "AAC" | "M4A" | "OPUS" {
  if (mimeType.includes("wav")) return "WAV";
  if (mimeType.includes("flac")) return "FLAC";
  if (mimeType.includes("ogg")) return "OGG";
  if (mimeType.includes("m4a") || mimeType.includes("mp4")) return "M4A";
  if (mimeType.includes("opus") || mimeType.includes("webm")) return "OPUS";
  if (mimeType.includes("aac")) return "AAC";
  return "MP3";
}

function optionalUserId(req: { headers: { authorization?: string } }): number | null {
  const header = req.headers.authorization;
  if (!header?.startsWith("Bearer ")) return null;
  return verifyToken(header.slice(7))?.id ?? null;
}

async function canEditPlaylist(playlistId: number, userId: number, ownerId: number): Promise<boolean> {
  if (ownerId === userId) return true;
  const collab = await prisma.playlistCollaborator.findUnique({ where: { playlistId_userId: { playlistId, userId } } });
  return !!collab;
}

/** Before a track's file is replaced: keep the old one as a version (optionally saying which pinned comment the new one answers), and drop the oldest beyond the limit. */
async function keepOldVersion(track: { id: number; attachmentId: number | null; externalUrl: string | null }, answers: unknown): Promise<void> {
  if (!track.attachmentId && !track.externalUrl) return;
  const comments = await prisma.communityTrackComment.findMany({ where: { trackId: track.id }, select: { id: true } });
  await prisma.communityTrackRevision.create({ data: { trackId: track.id, attachmentId: track.attachmentId, externalUrl: track.externalUrl, answersCommentId: answeredComment(answers, comments.map((c) => c.id)) } });
  const all = await prisma.communityTrackRevision.findMany({ where: { trackId: track.id }, orderBy: { createdAt: "desc" }, select: { id: true, attachmentId: true } });
  const drop = new Set(revisionsToPrune(all.map((r) => r.id)));
  for (const r of all.filter((x) => drop.has(x.id))) {
    await prisma.communityTrackRevision.delete({ where: { id: r.id } });
    if (r.attachmentId) await deleteAttachmentAndReclaim(r.attachmentId).catch(() => undefined);
  }
}

export async function communityMusicRoutes(app: FastifyInstance): Promise<void> {
  // --- Admin spotlight -------------------------------------------------

  app.get("/api/community/spotlight", async () => {
    const settings = await prisma.siteSettings.findUnique({ where: { id: 1 }, select: { spotlightCommunityTrackId: true } });
    if (!settings?.spotlightCommunityTrackId) return null;
    const track = await prisma.communityTrack.findUnique({
      where: { id: settings.spotlightCommunityTrackId },
      include: { album: { select: { slug: true, title: true, coverArtUrl: true, owner: { select: { username: true } } } } },
    });
    if (!track) return null;
    return { id: track.id, title: track.title, albumTitle: track.album.title, albumSlug: track.album.slug, coverArtUrl: track.album.coverArtUrl, owner: track.album.owner.username };
  });

  app.put<{ Body: { trackId: number | null } }>("/api/admin/community/spotlight", { preHandler: requireAdmin }, async (req, reply) => {
    await prisma.siteSettings.upsert({
      where: { id: 1 },
      create: { id: 1, spotlightCommunityTrackId: req.body.trackId },
      update: { spotlightCommunityTrackId: req.body.trackId },
    });
    return { status: "ok" };
  });

  app.get("/api/genres", async () => {
    const rows = await prisma.$queryRaw<{ genre: string }[]>`
      SELECT DISTINCT genre FROM (
        SELECT unnest(genres) AS genre FROM "CommunityTrack"
        UNION
        SELECT unnest(genres) AS genre FROM "Track"
      ) all_genres
      ORDER BY genre ASC
    `;
    return rows.map((r) => r.genre);
  });

  app.get<{ Querystring: { q?: string } }>("/api/community-tracks/search", async (req) => {
    const q = req.query.q?.trim();
    if (!q) return [];
    const tracks = await prisma.communityTrack.findMany({
      where: { OR: [{ title: { contains: q, mode: "insensitive" } }, { album: { title: { contains: q, mode: "insensitive" } } }] },
      select: { id: true, title: true, album: { select: { title: true } } },
      take: 20,
    });
    return tracks.map((t) => ({ id: t.id, title: t.title, albumTitle: t.album.title }));
  });

  app.get<{ Params: { id: string } }>("/api/community-tracks/:id/wave-profile", async (req, reply) => {
    const track = await prisma.communityTrack.findUnique({ where: { id: Number(req.params.id) }, select: { waveProfile: true } });
    if (!track) return reply.code(404).send({ error: "no such track" });
    return { profile: track.waveProfile };
  });
  app.post<{ Params: { id: string }; Body: { profile: string } }>("/api/community-tracks/:id/wave-profile", async (req, reply) => {
    if (!isWaveProfile(req.body?.profile)) return reply.code(400).send({ error: "profile is not valid" });
    const track = await prisma.communityTrack.findUnique({ where: { id: Number(req.params.id) }, select: { waveProfile: true } });
    if (!track) return reply.code(404).send({ error: "no such track" });
    if (track.waveProfile !== null) return { status: "already-set" };
    await prisma.communityTrack.update({ where: { id: Number(req.params.id) }, data: { waveProfile: req.body.profile } });
    return { status: "ok" };
  });

  app.post<{ Params: { id: string }; Body: { gainDb: number } }>("/api/community-tracks/:id/replay-gain", async (req, reply) => {
    const gainDb = req.body?.gainDb;
    if (typeof gainDb !== "number" || !Number.isFinite(gainDb)) return reply.code(400).send({ error: "gainDb is required" });
    const clamped = Math.max(-24, Math.min(24, gainDb));
    const track = await prisma.communityTrack.findUnique({ where: { id: Number(req.params.id) }, select: { replayGainDb: true } });
    if (!track) return reply.code(404).send({ error: "no such track" });
    if (track.replayGainDb !== null) return { status: "already-set" };
    await prisma.communityTrack.update({ where: { id: Number(req.params.id) }, data: { replayGainDb: clamped } });
    return { status: "ok" };
  });

  // --- Search for adding official tracks to a playlist ---------------------

  app.get<{ Querystring: { q?: string } }>("/api/tracks/search", async (req) => {
    const q = req.query.q?.trim();
    if (!q) return [];
    const tracks = await prisma.track.findMany({
      where: { OR: [{ title: { contains: q, mode: "insensitive" } }, { album: { title: { contains: q, mode: "insensitive" } } }] },
      select: { id: true, title: true, album: { select: { title: true, coverArtUrl: true } } },
      take: 20,
    });
    return tracks.map((t) => ({ id: t.id, title: t.title, albumTitle: t.album.title, coverArtUrl: t.album.coverArtUrl }));
  });

  // --- Community albums ---------------------------------------------------

  app.get<{ Querystring: { mine?: string } }>("/api/community-albums", async (req) => {
    const mine = req.query.mine === "true";
    if (mine) {
      // requireAuth isn't on this route since it's also the public browse
      // endpoint - but "mine" obviously needs a logged-in user.
      const userId = optionalUserId(req);
      if (!userId) return [];
      return prisma.communityAlbum.findMany({ where: { ownerId: userId }, orderBy: { createdAt: "desc" } });
    }
    return prisma.communityAlbum.findMany({
      select: { id: true, slug: true, title: true, composer: true, coverArtUrl: true, createdAt: true, owner: { select: { username: true } } },
      orderBy: { createdAt: "desc" },
    });
  });

  app.get<{ Params: { slug: string } }>("/api/community-albums/:slug", async (req, reply) => {
    const album = await prisma.communityAlbum.findUnique({
      where: { slug: req.params.slug },
      include: {
        owner: { select: { username: true } },
        submissionChannel: { select: { slug: true } },
        tracks: {
          orderBy: { position: "asc" },
          include: { attachment: { select: { storagePath: true } }, _count: { select: { likes: true } }, remixOf: { select: { title: true, album: { select: { slug: true } } } } },
        },
      },
    });
    if (!album) return reply.code(404).send({ error: "no such album" });
    const viewerId = optionalUserId(req);
    const myLikes = viewerId
      ? new Set((await prisma.communityTrackLike.findMany({ where: { userId: viewerId, trackId: { in: album.tracks.map((t) => t.id) } }, select: { trackId: true } })).map((l) => l.trackId))
      : new Set<number>();
    return {
      ...album,
      tracks: album.tracks.map((t) => ({
        id: t.id,
        title: t.title,
        fileUrl: resolvePlayableUrl(t.attachment?.storagePath ?? t.externalUrl ?? "", "community-track", t.id),
        format: t.format,
        durationSeconds: t.durationSeconds,
        position: t.position,
        lyrics: t.lyrics,
        albumTitle: album.title,
        albumSlug: album.slug,
        coverArtUrl: album.coverArtUrl,
        composer: t.composer ?? album.composer,
        branchSlug: null,
        bookmarks: [],
        replayGainDb: t.replayGainDb,
        source: "community" as const,
        genres: t.genres,
        permission: t.permission,
        likeCount: t._count.likes,
        likedByMe: myLikes.has(t.id),
        remixOf: t.remixOf ? { title: t.remixOf.title, albumSlug: t.remixOf.album.slug } : null,
      })),
    };
  });

  app.post<{ Params: { id: string } }>("/api/community-tracks/:id/like", { preHandler: requireAuth }, async (req, reply) => {
    const trackId = Number(req.params.id);
    const existing = await prisma.communityTrackLike.findUnique({ where: { trackId_userId: { trackId, userId: req.user!.id } } });
    if (existing) {
      await prisma.communityTrackLike.delete({ where: { id: existing.id } });
      return { liked: false };
    }
    try {
      await prisma.communityTrackLike.create({ data: { trackId, userId: req.user!.id } });
      return reply.code(201).send({ liked: true });
    } catch {
      return reply.code(404).send({ error: "no such track" });
    }
  });

  app.get("/api/admin/submissions", { preHandler: requireAdmin }, async () => {
    return prisma.communityAlbum.findMany({
      where: { targetBranchId: { not: null } },
      include: {
        owner: { select: { username: true } },
        targetBranch: { select: { slug: true, name: true } },
        submissionChannel: { select: { slug: true } },
        tracks: { select: { id: true } },
      },
      orderBy: { createdAt: "desc" },
    });
  });

  app.patch<{ Params: { id: string }; Body: { submissionStatus: "APPROVED" | "REJECTED" | "PENDING" } }>(
    "/api/admin/submissions/:id",
    { preHandler: requireAdmin },
    async (req, reply) => {
      const { submissionStatus } = req.body ?? {};
      if (!submissionStatus) return reply.code(400).send({ error: "submissionStatus is required" });
      const album = await prisma.communityAlbum.findUnique({ where: { id: Number(req.params.id) } });
      if (!album || !album.targetBranchId) return reply.code(404).send({ error: "no such submission" });
      const updated = await prisma.communityAlbum.update({ where: { id: album.id }, data: { submissionStatus } });
      if (submissionStatus === "APPROVED" && album.submissionStatus !== "APPROVED") {
        await prisma.contributorPointsEntry.create({
          data: { userId: album.ownerId, points: 10, reason: `Approved submission: ${album.title}`, submissionId: album.id, awardedById: req.user!.id },
        });
      }
      return updated;
    },
  );

  app.post<{ Body: { title: string; composer: string; description?: string; targetBranchSlug?: string; wantedId?: number } }>(
    "/api/community-albums",
    { preHandler: requireAuth },
    async (req, reply) => {
      const { title, composer, description, targetBranchSlug, wantedId } = req.body ?? {};
      if (!title || !composer) return reply.code(400).send({ error: "title and composer are required" });
      const slug = await uniqueCommunityAlbumSlug(title);

      let targetBranchId: number | undefined;
      let submissionChannelId: number | undefined;
      if (targetBranchSlug) {
        const branch = await prisma.branch.findUnique({ where: { slug: targetBranchSlug }, select: { id: true, name: true } });
        if (!branch) return reply.code(404).send({ error: "no such branch" });
        targetBranchId = branch.id;
        if (wantedId) {
          const slot = await prisma.branchWanted.findUnique({ where: { id: Number(wantedId) }, include: { claimedAlbum: { select: { submissionStatus: true } } } });
          if (!slot || slot.branchId !== branch.id) return reply.code(400).send({ error: "that slot isn't on this branch" });
          if (slotState(slot) === "claimed") return reply.code(409).send({ error: "someone already claimed that slot" });
        }
        const channelSlug = await uniqueChannelSlug(`submission-${title}`);
        const channel = await prisma.forumChannel.create({
          data: { slug: channelSlug, name: `Submission: ${title}`, category: "Submissions", kind: "DISCUSSION", isUserQuestion: true, askedById: req.user!.id },
        });
        await followChannelForEveryone(prisma, channel.id);
        submissionChannelId = channel.id;
      }

      const album = await prisma.communityAlbum.create({
        data: {
          ownerId: req.user!.id,
          slug,
          title,
          composer,
          description,
          ...(targetBranchId ? { targetBranchId, submissionStatus: "PENDING" as const, submissionChannelId } : {}),
        },
      });
      if (wantedId && targetBranchId) {
        // updateMany with the slot still open keeps two simultaneous claims from both winning
        await prisma.branchWanted.updateMany({ where: { id: Number(wantedId), branchId: targetBranchId, OR: [{ claimedAlbumId: null }, { claimedAlbum: { submissionStatus: "REJECTED" } }] }, data: { claimedAlbumId: album.id, claimedAt: new Date() } });
      }
      return reply.code(201).send(album);
    },
  );

  app.patch<{ Params: { id: string }; Body: Partial<{ title: string; composer: string; description: string; coverArtUrl: string }> }>(
    "/api/community-albums/:id",
    { preHandler: requireAuth },
    async (req, reply) => {
      const album = await prisma.communityAlbum.findUnique({ where: { id: Number(req.params.id) } });
      if (!album) return reply.code(404).send({ error: "no such album" });
      if (album.ownerId !== req.user!.id) return reply.code(403).send({ error: "not your album" });
      const b = req.body ?? {};
      const data: { title?: string; composer?: string; description?: string; coverArtUrl?: string | null } = {};
      if (typeof b.title === "string") data.title = b.title;
      if (typeof b.composer === "string") data.composer = b.composer;
      if (typeof b.description === "string") data.description = b.description;
      if (b.coverArtUrl !== undefined) { const c = parseCoverLink(b.coverArtUrl); if (!c.ok) return reply.code(400).send({ error: c.error }); data.coverArtUrl = c.url; }
      return prisma.communityAlbum.update({ where: { id: album.id }, data });
    },
  );

  // A cover given as a link (an image already on the web) instead of a file. An uploaded cover it replaces is deleted; a blank link removes the cover.
  app.put<{ Params: { id: string }; Body: { url?: string | null } }>("/api/community-albums/:id/cover-link", { preHandler: requireAuth }, async (req, reply) => {
    const album = await prisma.communityAlbum.findUnique({ where: { id: Number(req.params.id) } });
    if (!album) return reply.code(404).send({ error: "no such album" });
    if (album.ownerId !== req.user!.id) return reply.code(403).send({ error: "not your album" });
    const c = parseCoverLink(req.body?.url);
    if (!c.ok) return reply.code(400).send({ error: c.error });
    const previous = album.coverAttachmentId;
    const updated = await prisma.communityAlbum.update({ where: { id: album.id }, data: { coverArtUrl: c.url, coverAttachmentId: null } });
    if (previous) await deleteAttachmentAndReclaim(previous).catch((err) => req.log.warn({ err, previous }, "cover link: failed to reclaim the previous uploaded cover"));
    return updated;
  });

  app.post<{ Params: { id: string } }>("/api/community-albums/:id/cover", { preHandler: requireAuth }, async (req, reply) => {
    const album = await prisma.communityAlbum.findUnique({ where: { id: Number(req.params.id) } });
    if (!album) return reply.code(404).send({ error: "no such album" });
    if (album.ownerId !== req.user!.id) return reply.code(403).send({ error: "not your album" });
    const file = await req.file();
    if (!file) return reply.code(400).send({ error: "no file uploaded" });
    const buffer = await file.toBuffer();
    try {
      const attachment = await saveCommunityAlbumCover(req.user!.id, file.filename, file.mimetype, buffer);
      const previousCoverAttachmentId = album.coverAttachmentId;
      const updated = await prisma.communityAlbum.update({
        where: { id: album.id },
        data: { coverArtUrl: attachment.storagePath, coverAttachmentId: attachment.id },
      });
      if (previousCoverAttachmentId) {
        await deleteAttachmentAndReclaim(previousCoverAttachmentId).catch((err) => req.log.warn({ err, previousCoverAttachmentId }, "cover: failed to reclaim previous cover's storage"));
      }
      return updated;
    } catch (err) {
      return reply.code(400).send({ error: err instanceof Error ? err.message : "upload failed" });
    }
  });

  app.delete<{ Params: { id: string } }>("/api/community-albums/:id", { preHandler: requireAuth }, async (req, reply) => {
    const album = await prisma.communityAlbum.findUnique({ where: { id: Number(req.params.id) } });
    if (!album) return reply.code(404).send({ error: "no such album" });
    if (album.ownerId !== req.user!.id) return reply.code(403).send({ error: "not your album" });
    await prisma.communityAlbum.delete({ where: { id: album.id } });
    return { status: "ok" };
  });

  // --- Community tracks ----------------------------------------------------

  // Multipart: either a "file" field (uploaded audio) OR a "url" field
  // (linking an already-hosted file) - exactly one, not both.
  app.post<{ Params: { id: string } }>("/api/community-albums/:id/tracks", { preHandler: requireAuth }, async (req, reply) => {
    const album = await prisma.communityAlbum.findUnique({ where: { id: Number(req.params.id) } });
    if (!album) return reply.code(404).send({ error: "no such album" });
    if (album.ownerId !== req.user!.id) return reply.code(403).send({ error: "not your album" });

    if (req.isMultipart()) {
      const file = await req.file();
      if (!file) return reply.code(400).send({ error: "no file uploaded" });
      const titleField = file.fields.title;
      const titleTyped = titleField && "value" in titleField ? String(titleField.value).trim() : "";
      const permissionField = file.fields.permission;
      const permission = permissionField && "value" in permissionField ? String(permissionField.value) : "LISTEN_ONLY";
      const remixOfField = file.fields.remixOfId;
      const remixOfId = remixOfField && "value" in remixOfField && remixOfField.value ? Number(remixOfField.value) : null;
      const composerField = file.fields.composer;
      const composerTyped = composerField && "value" in composerField && composerField.value ? String(composerField.value) : null;
      const buffer = await file.toBuffer();
      // What the person typed wins; blanks are filled from the file's own tags, then its name.
      const tags = await probeAudioTags(buffer);
      const title = titleTyped || titleFor(tags, file.filename);
      const composer = composerTyped ?? tags.artist;
      let attachment;
      try {
        attachment = await saveCommunityTrackAudio(req.user!.id, file.filename, file.mimetype, buffer);
      } catch (err) {
        return reply.code(400).send({ error: err instanceof Error ? err.message : "upload failed" });
      }
      const position = await prisma.communityTrack.count({ where: { albumId: album.id } });
      const track = await prisma.communityTrack.create({
        data: {
          albumId: album.id,
          title,
          composer,
          attachmentId: attachment.id,
          format: formatFromMime(file.mimetype),
          position,
          permission: permission as "LISTEN_ONLY" | "CREDIT_REQUIRED" | "FREE_REMIX",
          remixOfId,
        },
      });
      void probeAudioDuration(attachment.storagePath)
        .then((seconds) => {
          if (seconds) return prisma.communityTrack.update({ where: { id: track.id }, data: { durationSeconds: seconds } });
        })
        .catch(() => {});
      return reply.code(201).send(track);
    }

    const { title, url, permission, remixOfId } = (req.body ?? {}) as { title?: string; url?: string; permission?: string; remixOfId?: number };
    if (!title || !url) return reply.code(400).send({ error: "title and url are required" });
    try { checkUrlShape(new URL(url)); } catch { return reply.code(400).send({ error: "the link must be a public http or https address" }); }
    const position = await prisma.communityTrack.count({ where: { albumId: album.id } });
    const track = await prisma.communityTrack.create({
      data: {
        albumId: album.id,
        title,
        externalUrl: url,
        format: "MP3",
        position,
        permission: (permission as "LISTEN_ONLY" | "CREDIT_REQUIRED" | "FREE_REMIX") ?? "LISTEN_ONLY",
        remixOfId: remixOfId ?? null,
      },
    });
    void probeAudioDuration(url)
      .then((seconds) => {
        if (seconds) return prisma.communityTrack.update({ where: { id: track.id }, data: { durationSeconds: seconds } });
      })
      .catch(() => {});
    return reply.code(201).send(track);
  });

  app.patch<{ Params: { id: string }; Body: Partial<{ title: string; composer: string | null; lyrics: string | null; genres: string[] }> }>(
    "/api/community-tracks/:id",
    { preHandler: requireAuth },
    async (req, reply) => {
      const track = await prisma.communityTrack.findUnique({ where: { id: Number(req.params.id) }, include: { album: true } });
      if (!track) return reply.code(404).send({ error: "no such track" });
      if (track.album.ownerId !== req.user!.id) return reply.code(403).send({ error: "not your track" });
      // Only the fields the form offers: the body used to go straight to the database (albumId, permission, attachmentId...).
      const b = (req.body ?? {}) as Record<string, unknown>;
      const data: Record<string, unknown> = {};
      for (const k of ["title"] as const) if (typeof b[k] === "string" && (b[k] as string).trim()) data[k] = (b[k] as string).slice(0, 200);
      for (const k of ["composer", "lyrics"] as const) if (b[k] === null || typeof b[k] === "string") data[k] = b[k] === null ? null : (b[k] as string).slice(0, k === "lyrics" ? 20000 : 200);
      if (Array.isArray(b.genres) && b.genres.length <= 40 && b.genres.every((g) => typeof g === "string" && g.length <= 60)) data.genres = b.genres;
      return prisma.communityTrack.update({ where: { id: track.id }, data });
    },
  );

  // Bulk reorder — accepts the album's full track id list in the new
  // desired order, and writes each track's position in one transaction
  // rather than requiring one PATCH request per moved track.
  app.post<{ Params: { id: string }; Body: { trackIds: number[] } }>(
    "/api/community-albums/:id/tracks/reorder",
    { preHandler: requireAuth },
    async (req, reply) => {
      const album = await prisma.communityAlbum.findUnique({ where: { id: Number(req.params.id) }, include: { tracks: { select: { id: true } } } });
      if (!album) return reply.code(404).send({ error: "no such album" });
      if (album.ownerId !== req.user!.id) return reply.code(403).send({ error: "not your album" });
      const { trackIds } = req.body ?? { trackIds: [] };
      const albumTrackIds = new Set(album.tracks.map((t) => t.id));
      if (trackIds.length !== albumTrackIds.size || !trackIds.every((id) => albumTrackIds.has(id))) {
        return reply.code(400).send({ error: "trackIds must include exactly this album's tracks" });
      }
      await prisma.$transaction(trackIds.map((id, position) => prisma.communityTrack.update({ where: { id }, data: { position } })));
      return reply.code(204).send();
    },
  );

  app.post<{ Params: { id: string }; Querystring: { answers?: string } }>("/api/community-tracks/:id/replace-file", { preHandler: requireAuth }, async (req, reply) => {
    const track = await prisma.communityTrack.findUnique({ where: { id: Number(req.params.id) }, include: { album: true } });
    if (!track) return reply.code(404).send({ error: "no such track" });
    if (track.album.ownerId !== req.user!.id) return reply.code(403).send({ error: "not your track" });

    if (req.isMultipart()) {
      const file = await req.file();
      if (!file) return reply.code(400).send({ error: "no file uploaded" });
      const buffer = await file.toBuffer();
      let attachment;
      try {
        attachment = await saveCommunityTrackAudio(req.user!.id, file.filename, file.mimetype, buffer);
      } catch (err) {
        return reply.code(400).send({ error: err instanceof Error ? err.message : "upload failed" });
      }
      await keepOldVersion(track, req.query.answers);
      const updated = await prisma.communityTrack.update({
        where: { id: track.id },
        data: { attachmentId: attachment.id, externalUrl: null, format: formatFromMime(file.mimetype), durationSeconds: null, replayGainDb: null, waveProfile: null },
      });
      void probeAudioDuration(attachment.storagePath)
        .then((seconds) => {
          if (seconds) return prisma.communityTrack.update({ where: { id: track.id }, data: { durationSeconds: seconds } });
        })
        .catch(() => {});
      return updated;
    }

    const { url } = (req.body ?? {}) as { url?: string };
    if (!url) return reply.code(400).send({ error: "url is required" });
    await keepOldVersion(track, req.query.answers);
    const updated = await prisma.communityTrack.update({
      where: { id: track.id },
      data: { externalUrl: url, attachmentId: null, durationSeconds: null, replayGainDb: null, waveProfile: null },
    });
    void probeAudioDuration(url)
      .then((seconds) => {
        if (seconds) return prisma.communityTrack.update({ where: { id: track.id }, data: { durationSeconds: seconds } });
      })
      .catch(() => {});
    return updated;
  });

  // Public: the earlier versions of a track, newest first, with the pinned comment each one answers.
  app.get<{ Params: { id: string } }>("/api/community-tracks/:id/revisions", async (req, reply) => {
    const track = await prisma.communityTrack.findUnique({ where: { id: Number(req.params.id) || 0 }, select: { id: true, album: { select: { owner: { select: { username: true } } } } } });
    if (!track) return reply.code(404).send({ error: "no such track" });
    const rows = await prisma.communityTrackRevision.findMany({
      where: { trackId: track.id }, orderBy: { createdAt: "desc" },
      select: { id: true, createdAt: true, externalUrl: true, attachment: { select: { storagePath: true } }, answersComment: { select: { id: true, atSeconds: true, endSeconds: true, body: true, user: { select: { username: true } } } } },
    });
    return {
      owner: track.album.owner.username,
      revisions: rows.map((r) => ({ id: r.id, at: r.createdAt.getTime(), url: r.attachment?.storagePath ?? r.externalUrl, answers: r.answersComment ? { id: r.answersComment.id, atSeconds: r.answersComment.atSeconds, body: r.answersComment.body, user: r.answersComment.user.username } : null })),
    };
  });

  app.delete<{ Params: { id: string; rid: string } }>("/api/community-tracks/:id/revisions/:rid", { preHandler: requireAuth }, async (req, reply) => {
    const rev = await prisma.communityTrackRevision.findUnique({ where: { id: Number(req.params.rid) || 0 }, include: { track: { include: { album: true } } } });
    if (!rev || rev.trackId !== (Number(req.params.id) || 0)) return reply.code(404).send({ error: "no such version" });
    if (rev.track.album.ownerId !== req.user!.id) return reply.code(403).send({ error: "not your track" });
    await prisma.communityTrackRevision.delete({ where: { id: rev.id } });
    if (rev.attachmentId) await deleteAttachmentAndReclaim(rev.attachmentId).catch(() => undefined);
    return { ok: true };
  });

  app.delete<{ Params: { id: string } }>("/api/community-tracks/:id", { preHandler: requireAuth }, async (req, reply) => {
    const track = await prisma.communityTrack.findUnique({ where: { id: Number(req.params.id) }, include: { album: true } });
    if (!track) return reply.code(404).send({ error: "no such track" });
    if (track.album.ownerId !== req.user!.id) return reply.code(403).send({ error: "not your track" });
    const oldFiles = await prisma.communityTrackRevision.findMany({ where: { trackId: track.id, attachmentId: { not: null } }, select: { attachmentId: true } });
    await prisma.communityTrack.delete({ where: { id: track.id } });
    for (const f of oldFiles) if (f.attachmentId) await deleteAttachmentAndReclaim(f.attachmentId).catch(() => undefined); // earlier versions go with the track
    return { status: "ok" };
  });

  // --- Playlists ------------------------------------------------------------

  app.get<{ Querystring: { mine?: string } }>("/api/playlists", async (req) => {
    if (req.query.mine === "true") {
      const userId = optionalUserId(req);
      if (!userId) return [];
      return prisma.playlist.findMany({
        where: { OR: [{ ownerId: userId }, { collaborators: { some: { userId } } }] },
        orderBy: { createdAt: "desc" },
      });
    }
    const playlists = await prisma.playlist.findMany({
      select: {
        id: true,
        slug: true,
        title: true,
        description: true,
        createdAt: true,
        previewImageUrl: true,
        owner: { select: { username: true } },
        items: {
          select: {
            track: { select: { albumId: true } },
            communityTrack: { select: { albumId: true } },
          },
        },
      },
      orderBy: { createdAt: "desc" },
    });
    for (const p of playlists) {
      if (!p.previewImageUrl) regeneratePlaylistPreview(p.id).catch(() => {});
    }
    return playlists.map((p) => {
      const albumKeys = new Set(p.items.map((i) => (i.track ? `o:${i.track.albumId}` : `c:${i.communityTrack!.albumId}`)));
      return {
        id: p.id,
        slug: p.slug,
        title: p.title,
        description: p.description,
        createdAt: p.createdAt,
        previewImageUrl: p.previewImageUrl,
        owner: p.owner.username,
        trackCount: p.items.length,
        albumCount: albumKeys.size,
      };
    });
  });

  app.get<{ Params: { slug: string } }>("/api/playlists/:slug", async (req, reply) => {
    const playlist = await prisma.playlist.findUnique({
      where: { slug: req.params.slug },
      include: {
        owner: { select: { username: true } },
        collaborators: { include: { user: { select: { id: true, username: true } } } },
        items: {
          orderBy: [{ position: "asc" }, { id: "asc" }],
          include: {
            track: { include: { album: { select: { slug: true, title: true, coverArtUrl: true, composer: true, branch: { select: { slug: true } } } } } },
            communityTrack: { include: { album: { select: { slug: true, title: true, coverArtUrl: true, composer: true } }, attachment: { select: { storagePath: true } } } },
          },
        },
      },
    });
    if (!playlist) return reply.code(404).send({ error: "no such playlist" });
    const items = playlist.items.map((item) => {
      if (item.track) {
        return {
          id: item.id,
          source: "official" as const,
          trackId: item.track.id,
          title: item.track.title,
          fileUrl: resolvePlayableUrl(item.track.fileUrl, "track", item.track.id),
          durationSeconds: item.track.durationSeconds,
          albumTitle: item.track.album.title,
          albumSlug: item.track.album.slug,
          coverArtUrl: item.track.album.coverArtUrl,
          composer: item.track.album.composer,
          branchSlug: item.track.album.branch?.slug ?? null,
          replayGainDb: item.track.replayGainDb,
          genres: item.track.genres,
          lyrics: item.track.lyrics,
          trackPosition: item.track.position,
        };
      }
      const ct = item.communityTrack!;
      return {
        id: item.id,
        source: "community" as const,
        trackId: ct.id,
        title: ct.title,
        fileUrl: resolvePlayableUrl(ct.attachment?.storagePath ?? ct.externalUrl ?? "", "community-track", ct.id),
        durationSeconds: ct.durationSeconds,
        albumTitle: ct.album.title,
        albumSlug: ct.album.slug,
        coverArtUrl: ct.album.coverArtUrl,
        composer: ct.composer ?? ct.album.composer,
        branchSlug: null,
        genres: ct.genres,
        lyrics: ct.lyrics,
        replayGainDb: ct.replayGainDb,
        trackPosition: ct.position,
      };
    });
    // Distinct albums referenced by this playlist's tracks - the
    // node-equivalent for the spacemap view (an album here plays the same
    // role a branch plays on the main map).
    const albumsBySlug = new Map<string, { slug: string; title: string; coverArtUrl: string | null; source: "official" | "community" }>();
    for (const item of items) {
      const key = `${item.source}:${item.albumSlug}`;
      if (!albumsBySlug.has(key)) {
        albumsBySlug.set(key, { slug: item.albumSlug, title: item.albumTitle, coverArtUrl: item.coverArtUrl, source: item.source });
      }
    }
    return {
      id: playlist.id,
      slug: playlist.slug,
      title: playlist.title,
      description: playlist.description,
      owner: playlist.owner.username,
      ownerId: playlist.ownerId,
      collaborators: playlist.collaborators.map((c) => ({ id: c.user.id, username: c.user.username })),
      fxSettings: playlist.fxSettingsJson,
      albums: [...albumsBySlug.values()],
      items,
    };
  });

  app.patch<{ Params: { id: string }; Body: Record<string, unknown> }>(
    "/api/playlists/:id/fx-settings",
    { preHandler: requireAuth },
    async (req, reply) => {
      const playlist = await prisma.playlist.findUnique({ where: { id: Number(req.params.id) } });
      if (!playlist) return reply.code(404).send({ error: "no such playlist" });
      if (playlist.ownerId !== req.user!.id && !req.user!.isAdmin) return reply.code(403).send({ error: "not your playlist" });
      const updated = await prisma.playlist.update({ where: { id: playlist.id }, data: { fxSettingsJson: (req.body ?? {}) as Prisma.InputJsonValue } });
      return { fxSettings: updated.fxSettingsJson };
    },
  );

  app.post<{ Body: { title: string; description?: string } }>("/api/playlists", { preHandler: requireAuth }, async (req, reply) => {
    const { title, description } = req.body ?? {};
    if (!title) return reply.code(400).send({ error: "title is required" });
    const slots = await playlistSlots(req.user!.id);
    if (slots.used >= slots.cap && !req.user!.isAdmin) return reply.code(403).send({ error: `You have ${slots.used} playlists, the most you can own right now is ${slots.cap}. The Suit tab in the Field Log shows how to get more room.` });
    const slug = await uniquePlaylistSlug(title);
    const playlist = await prisma.playlist.create({ data: { ownerId: req.user!.id, slug, title, description } });
    return reply.code(201).send(playlist);
  });

  app.patch<{ Params: { id: string }; Body: Partial<{ title: string; description: string | null }> }>(
    "/api/playlists/:id",
    { preHandler: requireAuth },
    async (req, reply) => {
      const playlist = await prisma.playlist.findUnique({ where: { id: Number(req.params.id) } });
      if (!playlist) return reply.code(404).send({ error: "no such playlist" });
      if (playlist.ownerId !== req.user!.id) return reply.code(403).send({ error: "not your playlist" });
      const { title, description } = req.body ?? {};
      if (title !== undefined && !title.trim()) return reply.code(400).send({ error: "title cannot be empty" });
      const updated = await prisma.playlist.update({ where: { id: playlist.id }, data: { ...(title !== undefined ? { title: title.trim() } : {}), ...(description !== undefined ? { description } : {}) } });
      return updated;
    },
  );

  app.delete<{ Params: { id: string } }>("/api/playlists/:id", { preHandler: requireAuth }, async (req, reply) => {
    const playlist = await prisma.playlist.findUnique({ where: { id: Number(req.params.id) } });
    if (!playlist) return reply.code(404).send({ error: "no such playlist" });
    if (playlist.ownerId !== req.user!.id) return reply.code(403).send({ error: "not your playlist" });
    await prisma.playlist.delete({ where: { id: playlist.id } });
    await deletePlaylistPreview(playlist.slug); // its generated preview image goes with it
    return { status: "ok" };
  });

  app.post<{ Params: { id: string }; Body: { trackId?: number; communityTrackId?: number } }>(
    "/api/playlists/:id/items",
    { preHandler: requireAuth },
    async (req, reply) => {
      const playlist = await prisma.playlist.findUnique({ where: { id: Number(req.params.id) } });
      if (!playlist) return reply.code(404).send({ error: "no such playlist" });
      if (!(await canEditPlaylist(playlist.id, req.user!.id, playlist.ownerId))) return reply.code(403).send({ error: "not your playlist" });
      const { trackId, communityTrackId } = req.body ?? {};
      if (!trackId && !communityTrackId) return reply.code(400).send({ error: "trackId or communityTrackId is required" });
      // After a delete the count can equal a position still in use, so the new item goes after the highest one.
      const last = await prisma.playlistItem.aggregate({ where: { playlistId: playlist.id }, _max: { position: true } });
      const position = (last._max.position ?? -1) + 1;
      const item = await prisma.playlistItem.create({
        data: { playlistId: playlist.id, trackId: trackId ?? null, communityTrackId: communityTrackId ?? null, position },
      });
      regeneratePlaylistPreview(playlist.id).catch((err) => req.log.warn({ err, playlistId: playlist.id }, "failed to regenerate playlist preview"));
      return reply.code(201).send(item);
    },
  );

  app.delete<{ Params: { id: string } }>("/api/playlist-items/:id", { preHandler: requireAuth }, async (req, reply) => {
    const item = await prisma.playlistItem.findUnique({ where: { id: Number(req.params.id) }, include: { playlist: true } });
    if (!item) return reply.code(404).send({ error: "no such item" });
    if (!(await canEditPlaylist(item.playlist.id, req.user!.id, item.playlist.ownerId))) return reply.code(403).send({ error: "not your playlist" });
    await prisma.playlistItem.delete({ where: { id: item.id } });
    regeneratePlaylistPreview(item.playlist.id).catch((err) => req.log.warn({ err, playlistId: item.playlist.id }, "failed to regenerate playlist preview"));
    return { status: "ok" };
  });

  // Bulk reorder - accepts the playlist's full item id list in the new order and writes each item's position in one transaction.
  // The preview's album layout follows the order too, so it is regenerated.
  app.post<{ Params: { id: string }; Body: { itemIds: number[] } }>(
    "/api/playlists/:id/items/reorder",
    { preHandler: requireAuth },
    async (req, reply) => {
      const playlist = await prisma.playlist.findUnique({ where: { id: Number(req.params.id) }, include: { items: { select: { id: true } } } });
      if (!playlist) return reply.code(404).send({ error: "no such playlist" });
      if (!(await canEditPlaylist(playlist.id, req.user!.id, playlist.ownerId))) return reply.code(403).send({ error: "not your playlist" });
      const itemIds = req.body?.itemIds;
      const current = new Set(playlist.items.map((i) => i.id));
      if (!Array.isArray(itemIds) || itemIds.length !== current.size || new Set(itemIds).size !== current.size || !itemIds.every((id) => current.has(id))) {
        return reply.code(400).send({ error: "itemIds must include exactly this playlist's items, once each" });
      }
      await prisma.$transaction(itemIds.map((id, position) => prisma.playlistItem.update({ where: { id }, data: { position } })));
      regeneratePlaylistPreview(playlist.id).catch((err) => req.log.warn({ err, playlistId: playlist.id }, "failed to regenerate playlist preview"));
      return reply.code(204).send();
    },
  );

  // --- Playlist collaborators (owner-only to manage) ------------------------

  app.post<{ Params: { id: string }; Body: { username: string } }>("/api/playlists/:id/collaborators", { preHandler: requireAuth }, async (req, reply) => {
    const playlist = await prisma.playlist.findUnique({ where: { id: Number(req.params.id) } });
    if (!playlist) return reply.code(404).send({ error: "no such playlist" });
    if (playlist.ownerId !== req.user!.id) return reply.code(403).send({ error: "only the owner can add collaborators" });
    const target = await prisma.user.findFirst({ where: { username: { equals: req.body?.username, mode: "insensitive" }, isGhost: false } });
    if (!target) return reply.code(404).send({ error: "no such user" });
    if (target.id === playlist.ownerId) return reply.code(400).send({ error: "already the owner" });
    try {
      await prisma.playlistCollaborator.create({ data: { playlistId: playlist.id, userId: target.id } });
    } catch {
      return reply.code(409).send({ error: "already a collaborator" });
    }
    return reply.code(201).send({ status: "ok" });
  });

  app.delete<{ Params: { id: string; userId: string } }>("/api/playlists/:id/collaborators/:userId", { preHandler: requireAuth }, async (req, reply) => {
    const playlist = await prisma.playlist.findUnique({ where: { id: Number(req.params.id) } });
    if (!playlist) return reply.code(404).send({ error: "no such playlist" });
    if (playlist.ownerId !== req.user!.id) return reply.code(403).send({ error: "only the owner can remove collaborators" });
    await prisma.playlistCollaborator.deleteMany({ where: { playlistId: playlist.id, userId: Number(req.params.userId) } });
    return { status: "ok" };
  });
}
