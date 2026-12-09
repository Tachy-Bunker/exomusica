import { cleanRoles } from "../lib/creditRoles.js";
import { shapeTrackHits } from "../lib/trackSearch.js";
import { probeAudioTags, titleFor } from "../lib/audioTags.js";
import type { FastifyInstance } from "fastify";
import { prisma } from "../lib/prisma.js";
import { requireAdmin } from "../lib/auth.js";
import { trackToDTO } from "../lib/embeds.js";
import { saveSiteImage, saveGalleryFile, saveTrackFile } from "../lib/storage.js";
import { isWaveProfile } from "../lib/waveProfile.js";
import { probeAudioDuration, probeAudioDurationOfBuffer } from "../lib/audioProbe.js";
import { artLookOf, coverOf, spiralSvg } from "../lib/albumArt.js";
import { releaseFormat } from "../lib/homeFeed.js";
import { stripSource, unpackPoints } from "../lib/specStrip.js";
import { drawStrip, readCachedStrip } from "../lib/stripJobs.js";
import { UPLOADS_DIR } from "../lib/storage.js";

export async function albumRoutes(app: FastifyInstance): Promise<void> {
  // Every track site-wide, shuffled server-side - powers the homepage's
  // "Shuffle play" button. Capped well above any realistic catalog size,
  // just as a sanity limit rather than a real constraint.
  app.get("/api/tracks/shuffle", async () => {
    const tracks = await prisma.track.findMany({
      include: { album: { include: { branch: true } }, bookmarks: true, collaborators: { include: { collaborator: true } } },
      take: 500,
    });
    const shuffled = [...tracks];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    return shuffled.map(trackToDTO);
  });

  // One branch's tracks, shuffled - powers the reticle lock-on "F" action
  // in the space map (distinct from /api/tracks/shuffle, which is sitewide).
  app.get<{ Params: { slug: string } }>("/api/branches/:slug/tracks/shuffle", async (req, reply) => {
    const branch = await prisma.branch.findUnique({ where: { slug: req.params.slug } });
    if (!branch) return reply.code(404).send({ error: "no such branch" });
    const albums = await prisma.album.findMany({ where: { branchId: branch.id }, select: { id: true } });
    const tracks = await prisma.track.findMany({
      where: { albumId: { in: albums.map((a) => a.id) } },
      include: { album: { include: { branch: true } }, bookmarks: true, collaborators: { include: { collaborator: true } } },
    });
    const shuffled = [...tracks];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    return shuffled.map(trackToDTO);
  });

  // How an album's tracks join in the player (set by its author). Tiny and cacheable: the player asks once per album.
  app.get<{ Params: { slug: string } }>("/api/albums/:slug/transition", async (req, reply) => {
    const a = await prisma.album.findUnique({ where: { slug: req.params.slug }, select: { transition: true, crossfadeMs: true } });
    if (!a) return reply.code(404).send({ error: "no such album" });
    reply.header("Cache-Control", "public, max-age=300");
    return { mode: a.transition, ms: a.crossfadeMs };
  });

  // Where a track came from: study -> sketch -> branch -> album. Stages that were never recorded are null.
  app.get<{ Params: { id: string } }>("/api/tracks/:id/provenance", async (req, reply) => {
    const t = await prisma.track.findUnique({
      where: { id: Number(req.params.id) },
      select: {
        album: { select: { slug: true, title: true, branch: { select: { slug: true, name: true } } } },
        fromStudy: { select: { slug: true, title: true } },
        fromSketch: { select: { id: true, attachment: { select: { filename: true } }, branch: { select: { slug: true, name: true } } } },
      },
    });
    if (!t) return reply.code(404).send({ error: "no such track" });
    reply.header("Cache-Control", "public, max-age=120");
    return {
      study: t.fromStudy,
      sketch: t.fromSketch ? { id: t.fromSketch.id, label: t.fromSketch.attachment.filename, branchSlug: t.fromSketch.branch.slug } : null,
      branch: t.album.branch,
      album: { slug: t.album.slug, title: t.album.title },
    };
  });

  // The Releases page: every official album, grouped by branch. Each group lists its albums newest release first. Words and dates only (no pictures),
  // so the page is light to load. The number is the album's place in the branch's Soundbay order, the same number Soundbay shows.
  app.get("/api/releases", async (_req, reply) => {
    const rows = await prisma.album.findMany({
      where: { branch: { visibility: { not: "HIDDEN" }, hidden: false } },
      select: { slug: true, title: true, composer: true, releasedOn: true, orderNo: true, numberLabel: true, createdAt: true, coverArtUrl: true, releasePage: { select: { id: true } }, branch: { select: { slug: true, name: true } }, _count: { select: { tracks: true } } },
      orderBy: [{ branch: { name: "asc" } }, { releasedOn: { sort: "desc", nulls: "last" } }, { createdAt: "desc" }],
    });
    const soundbayOrder = [...rows].sort((a, b) => (a.orderNo ?? Infinity) - (b.orderNo ?? Infinity) || b.createdAt.getTime() - a.createdAt.getTime());
    const number = new Map(soundbayOrder.map((a, i) => [a.slug, i + 1]));
    const groups = new Map<string, { branch: { slug: string; name: string }; albums: { slug: string; title: string; composer: string; releasedOn: string | null; number: number; numberLabel: string | null; tracks: number; format: string; coverArtUrl: string; hasArticle: boolean }[] }>();
    for (const a of rows) {
      let g = groups.get(a.branch.slug);
      if (!g) groups.set(a.branch.slug, (g = { branch: { slug: a.branch.slug, name: a.branch.name }, albums: [] }));
      g.albums.push({
        slug: a.slug, title: a.title, composer: a.composer, releasedOn: a.releasedOn ? a.releasedOn.toISOString() : null, number: number.get(a.slug) ?? 0, numberLabel: a.numberLabel,
        tracks: a._count.tracks, format: releaseFormat(a._count.tracks), coverArtUrl: coverOf(a), hasArticle: !!a.releasePage,
      });
    }
    return reply.header("cache-control", "public, max-age=120").send({ groups: [...groups.values()] });
  });

  // The picture of an album with no cover: a spiral of its first track's measured spectrum (lib/albumArt.ts). The measurement is
  // made in the background on first need, so a page never waits for it; until it is there, the picture is a plain spiral.
  app.get<{ Params: { slug: string }; Querystring: { c?: string; o?: string; t?: string } }>("/api/albums/:slug/art.svg", async (req, reply) => {
    const album = await prisma.album.findUnique({
      where: { slug: req.params.slug },
      select: {
        slug: true,
        title: true,
        branch: { select: { slug: true, identityColor: true, artColor: true, artOpacity: true, artTheme: true } },
        tracks: { orderBy: [{ position: "asc" }, { id: "asc" }], take: 1, select: { id: true, fileUrl: true } },
      },
    });
    if (!album) return reply.code(404).type("text/plain").send("no such album");
    const track = album.tracks[0];
    const packed = track ? await readCachedStrip(track.id, track.fileUrl, 0) : null;
    if (!packed && track && stripSource(track.fileUrl, UPLOADS_DIR)) drawStrip(track.id, track.fileUrl, 0).catch(() => {}); // measured in the background
    const points = packed ? unpackPoints(packed) : null;
    const svg = spiralSvg(points, artLookOf(album.branch, req.query), album.title);
    return reply.header("cache-control", points ? "public, max-age=600" : "public, max-age=60").type("image/svg+xml; charset=utf-8").send(svg);
  });

  app.get<{ Params: { slug: string } }>("/api/albums/:slug", async (req, reply) => {
    const album = await prisma.album.findUnique({
      where: { slug: req.params.slug },
      include: {
        branch: { select: { id: true, slug: true, name: true, identityColor: true, channel: { select: { slug: true } } } },
        collaborators: { orderBy: { position: "asc" }, include: { collaborator: true } },
        releasePage: { select: { id: true, slug: true, title: true, contentMarkdown: true, updatedAt: true, credits: { orderBy: { position: "asc" }, select: { role: true, collaborator: { select: { id: true, slug: true, name: true, role: true, pictureUrl: true } } } } } },
        links: { orderBy: { position: "asc" }, include: { linkIcon: true } },
        galleryImages: { orderBy: { position: "asc" } },
        tracks: {
          orderBy: { position: "asc" },
          include: {
            album: { include: { branch: true } },
            bookmarks: true,
            collaborators: { include: { collaborator: true } },
            fromStudy: { select: { slug: true } },
          },
        },
      },
    });
    if (!album) return reply.code(404).send({ error: "no such album" });
    // A track with no length yet gets one now, read once from its own file; the album page shows it next to the track number.
    const unknown = album.tracks.filter((t) => t.durationSeconds === null && t.fileUrl.startsWith("/uploads/")); // our own files only: an outside address is not fetched from a page view
    if (unknown.length > 0) {
      const found = await Promise.all(unknown.map((t) => probeAudioDuration(t.fileUrl).catch(() => null)));
      await Promise.all(unknown.map((t, i) => {
        const d = found[i];
        if (d === null) return null;
        t.durationSeconds = d;
        return prisma.track.update({ where: { id: t.id }, data: { durationSeconds: d } }).catch(() => null);
      }));
    }
    // The album's credit order is the order the player names a multi-collaborator track's authors in.
    const creditOrder = new Map(album.collaborators.map((c, i) => [c.collaboratorId, i]));
    return {
      id: album.id,
      slug: album.slug,
      title: album.title,
      composer: album.composer,
      coverArtUrl: coverOf(album),
      description: album.description,
      contentMarkdown: album.contentMarkdown,
      ogTitle: album.ogTitle,
      ogDescription: album.ogDescription,
      ogImageUrl: album.ogImageUrl,
      transition: album.transition,
      crossfadeMs: album.crossfadeMs,
      releasedOn: album.releasedOn,
      orderNo: album.orderNo,
      numberLabel: album.numberLabel,
      branch: { id: album.branch.id, slug: album.branch.slug, name: album.branch.name, identityColor: album.branch.identityColor, chatSlug: album.branch.channel?.slug ?? null }, // chatSlug: the branch's chat, for the phone chat bars
      links: album.links,
      gallery: album.galleryImages,
      // role is the credit this album gives them (its own override, else their default); defaultRole and creditOverride let the admin see both
      collaborators: album.collaborators.map((c) => ({ ...c.collaborator, role: c.role ?? c.collaborator.role, defaultRole: c.collaborator.role, creditOverride: c.role })),
      releasePage: album.releasePage,
      tracks: album.tracks.map((t) => ({
        ...trackToDTO(t),
        // The authors named in the album's credit order (the player and the track list show this string).
        composer: t.collaborators.length
          ? [...t.collaborators]
              .sort((a, b) => (creditOrder.get(a.collaboratorId) ?? 1e6) - (creditOrder.get(b.collaboratorId) ?? 1e6))
              .map((tc) => tc.collaborator.name)
              .join(", ")
          : t.album.composer,
        fromStudySlug: t.fromStudy?.slug ?? null,
        fromSketchId: t.fromSketchId,
        composers: t.collaborators
          .map((tc) => ({ id: tc.collaborator.id, name: tc.collaborator.name, slug: tc.collaborator.slug, roles: tc.roles }))
          .sort((a, b) => (creditOrder.get(a.id) ?? 1e6) - (creditOrder.get(b.id) ?? 1e6)),
      })),
    };
  });

  app.post<{ Params: { id: string }; Body: { gainDb: number } }>("/api/tracks/:id/replay-gain", async (req, reply) => {
    const gainDb = req.body?.gainDb;
    if (typeof gainDb !== "number" || !Number.isFinite(gainDb)) return reply.code(400).send({ error: "gainDb is required" });
    const clamped = Math.max(-24, Math.min(24, gainDb));
    const track = await prisma.track.findUnique({ where: { id: Number(req.params.id) }, select: { replayGainDb: true } });
    if (!track) return reply.code(404).send({ error: "no such track" });
    if (track.replayGainDb !== null) return { status: "already-set" }; // first analysis wins, avoids concurrent-listener races
    await prisma.track.update({ where: { id: Number(req.params.id) }, data: { replayGainDb: clamped } });
    return { status: "ok" };
  });

  app.get<{ Params: { id: string } }>("/api/tracks/:id/wave-profile", async (req, reply) => {
    const track = await prisma.track.findUnique({ where: { id: Number(req.params.id) }, select: { waveProfile: true } });
    if (!track) return reply.code(404).send({ error: "no such track" });
    return { profile: track.waveProfile };
  });
  app.post<{ Params: { id: string }; Body: { profile: string } }>("/api/tracks/:id/wave-profile", async (req, reply) => {
    if (!isWaveProfile(req.body?.profile)) return reply.code(400).send({ error: "profile is not valid" });
    const track = await prisma.track.findUnique({ where: { id: Number(req.params.id) }, select: { waveProfile: true } });
    if (!track) return reply.code(404).send({ error: "no such track" });
    if (track.waveProfile !== null) return { status: "already-set" };
    await prisma.track.update({ where: { id: Number(req.params.id) }, data: { waveProfile: req.body.profile } });
    return { status: "ok" };
  });

  app.post<{
    Body: { branchId: number; slug: string; title: string; composer: string; description?: string };
  }>("/api/admin/albums", { preHandler: requireAdmin }, async (req, reply) => {
    const { branchId, slug, title, composer, description } = req.body ?? {};
    if (!branchId || !slug || !title || !composer) {
      return reply.code(400).send({ error: "branchId, slug, title, and composer are required" });
    }
    const album = await prisma.album.create({ data: { branchId, slug, title, composer, description } });
    return reply.code(201).send(album);
  });

  app.post<{ Params: { id: string }; Body: { branchId: number } }>(
    "/api/admin/community-albums/:id/duplicate-to-branch",
    { preHandler: requireAdmin },
    async (req, reply) => {
      const { branchId } = req.body ?? {};
      if (!branchId) return reply.code(400).send({ error: "branchId is required" });

      const source = await prisma.communityAlbum.findUnique({
        where: { id: Number(req.params.id) },
        include: { tracks: { orderBy: { position: "asc" }, include: { attachment: true } } },
      });
      if (!source) return reply.code(404).send({ error: "no such community album" });

      const branch = await prisma.branch.findUnique({ where: { id: branchId } });
      if (!branch) return reply.code(404).send({ error: "no such branch" });

      // Auto-generate a unique slug - unlike the manual create endpoint
      // above, this is a duplication action, not something the admin
      // types a slug in for.
      const base = source.title.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "album";
      let slug = base;
      let n = 1;
      while (await prisma.album.findUnique({ where: { slug } })) {
        slug = `${base}-${++n}`;
      }

      const album = await prisma.album.create({
        data: {
          branchId,
          slug,
          title: source.title,
          composer: source.composer,
          description: source.description,
          coverArtUrl: source.coverArtUrl,
        },
      });

      for (const t of source.tracks) {
        await prisma.track.create({
          data: {
            albumId: album.id,
            title: t.title,
            fileUrl: t.attachment?.storagePath ?? t.externalUrl ?? "",
            format: t.format,
            durationSeconds: t.durationSeconds,
            position: t.position,
          },
        });
      }

      return reply.code(201).send(album);
    },
  );

  app.patch<{ Params: { id: string }; Body: Partial<{ title: string; composer: string; description: string; contentMarkdown: string; ogTitle: string | null; ogDescription: string | null; ogImageUrl: string | null; transition: string; crossfadeMs: number; releasedOn: string | null; orderNo: number | null; numberLabel: string | null }> }>(
    "/api/admin/albums/:id",
    { preHandler: requireAdmin },
    async (req, reply) => {
      const { releasedOn, orderNo, numberLabel, ...rest } = req.body ?? {};
      const data: typeof rest & { releasedOn?: Date | null; orderNo?: number | null; numberLabel?: string | null } = { ...rest };
      if (orderNo !== undefined) {
        if (orderNo !== null && (!Number.isInteger(orderNo) || orderNo < 1 || orderNo > 999)) return reply.code(400).send({ error: "The album's number must be a whole number from 1 to 999, or blank." });
        data.orderNo = orderNo;
      }
      if (numberLabel !== undefined) data.numberLabel = typeof numberLabel === "string" && numberLabel.trim() ? numberLabel.trim().slice(0, 40) : null;
      if (data.transition !== undefined && !["none", "gapless", "crossfade"].includes(data.transition)) return reply.code(400).send({ error: "transition must be none, gapless or crossfade" });
      if (data.crossfadeMs !== undefined) data.crossfadeMs = Math.max(500, Math.min(12000, Math.round(Number(data.crossfadeMs)) || 3000));
      if (releasedOn !== undefined) {
        // A date from the admin's date box (yyyy-mm-dd) is kept at noon UTC, so no time zone moves it to the day before. Empty means WIP.
        const text = typeof releasedOn === "string" ? releasedOn.trim() : "";
        const when = text ? new Date(/^\d{4}-\d{2}-\d{2}$/.test(text) ? `${text}T12:00:00Z` : text) : null;
        if (when && Number.isNaN(when.getTime())) return reply.code(400).send({ error: "The release date isn't a date." });
        data.releasedOn = when;
      }
      return prisma.album.update({ where: { id: Number(req.params.id) }, data });
    },
  );

  app.delete<{ Params: { id: string } }>("/api/admin/albums/:id", { preHandler: requireAdmin }, async (req, reply) => {
    await prisma.album.delete({ where: { id: Number(req.params.id) } });
    return reply.code(204).send();
  });

  // --- Cover art + gallery ---------------------------------------------
  app.post<{ Params: { id: string } }>(
    "/api/admin/albums/:id/cover",
    { preHandler: requireAdmin },
    async (req, reply) => {
      const file = await req.file();
      if (!file) return reply.code(400).send({ error: "no file uploaded" });
      const buffer = await file.toBuffer();
      const { url } = await saveSiteImage(file.filename, file.mimetype, buffer, "albums");
      const album = await prisma.album.update({ where: { id: Number(req.params.id) }, data: { coverArtUrl: url } });
      return { coverArtUrl: album.coverArtUrl };
    },
  );

  app.post<{ Params: { id: string } }>(
    "/api/admin/albums/:id/gallery",
    { preHandler: requireAdmin },
    async (req, reply) => {
      const albumId = Number(req.params.id);
      const created = [];
      let position = await prisma.albumGalleryImage.count({ where: { albumId } });
      for await (const file of req.files()) {
        const buffer = await file.toBuffer();
        const { url } = await saveGalleryFile(file.filename, file.mimetype, buffer);
        created.push(await prisma.albumGalleryImage.create({ data: { albumId, url, position: position++ } }));
      }
      if (created.length === 0) return reply.code(400).send({ error: "no files uploaded" });
      return reply.code(201).send(created);
    },
  );

  app.delete<{ Params: { id: string } }>(
    "/api/admin/gallery-images/:id",
    { preHandler: requireAdmin },
    async (req, reply) => {
      await prisma.albumGalleryImage.delete({ where: { id: Number(req.params.id) } });
      return reply.code(204).send();
    },
  );

  // --- Streaming/download links (named, unlimited) -----------------------
  app.post<{ Params: { id: string }; Body: { label: string; url: string; linkIconId?: number | null } }>(
    "/api/admin/albums/:id/links",
    { preHandler: requireAdmin },
    async (req, reply) => {
      const { label, url, linkIconId } = req.body ?? {};
      if (!label || !url) return reply.code(400).send({ error: "label and url are required" });
      const albumId = Number(req.params.id);
      const position = await prisma.albumLink.count({ where: { albumId } });
      const link = await prisma.albumLink.create({ data: { albumId, label, url, linkIconId: linkIconId ?? null, position } });
      return reply.code(201).send(link);
    },
  );

  app.patch<{ Params: { id: string }; Body: { linkIconId: number | null } }>(
    "/api/admin/album-links/:id/icon-choice",
    { preHandler: requireAdmin },
    async (req) => {
      return prisma.albumLink.update({ where: { id: Number(req.params.id) }, data: { linkIconId: req.body.linkIconId, iconUrl: null } });
    },
  );

  app.delete<{ Params: { id: string } }>("/api/admin/album-links/:id", { preHandler: requireAdmin }, async (req, reply) => {
    await prisma.albumLink.delete({ where: { id: Number(req.params.id) } });
    return reply.code(204).send();
  });

  app.post<{ Params: { id: string } }>("/api/admin/album-links/:id/icon", { preHandler: requireAdmin }, async (req, reply) => {
    const file = await req.file();
    if (!file) return reply.code(400).send({ error: "no file uploaded" });
    if (!["image/svg+xml", "image/png"].includes(file.mimetype)) return reply.code(400).send({ error: "only SVG or PNG icons are supported" });
    const buffer = await file.toBuffer();
    try {
      const { url } = await saveSiteImage(file.filename, file.mimetype, buffer, "link-icons");
      const link = await prisma.albumLink.update({ where: { id: Number(req.params.id) }, data: { iconUrl: url } });
      return { iconUrl: link.iconUrl };
    } catch (err) {
      return reply.code(400).send({ error: err instanceof Error ? err.message : "upload failed" });
    }
  });

  // --- Tracks -------------------------------------------------------------
  // Upload an audio file from the admin's own computer (for when an external host such as Archive.org doesn't work).
  app.post("/api/admin/track-upload", { preHandler: requireAdmin }, async (req, reply) => {
    const file = await req.file();
    if (!file) return reply.code(400).send({ error: "no file uploaded" });
    const buffer = await file.toBuffer();
    try {
      const { url, format } = await saveTrackFile(file.filename, file.mimetype, buffer);
      const durationSeconds = await probeAudioDurationOfBuffer(buffer);
      const tags = await probeAudioTags(buffer);
      return reply.code(201).send({ url, format, title: titleFor(tags, file.filename), artist: tags.artist, album: tags.album, trackNo: tags.trackNo, year: tags.year, genre: tags.genre, durationSeconds: durationSeconds ?? null });
    } catch (err) {
      return reply.code(400).send({ error: err instanceof Error ? err.message : "upload failed" });
    }
  });

  // Find a track that is already on the server: on another album, an uploaded attachment, or a community track.
  app.get<{ Querystring: { q?: string } }>("/api/admin/track-search", { preHandler: requireAdmin }, async (req) => {
    const q = (req.query.q ?? "").trim();
    if (q.length < 2) return [];
    const [tracks, attachments, community] = await Promise.all([
      prisma.track.findMany({ where: { title: { contains: q, mode: "insensitive" } }, take: 15, orderBy: { id: "desc" }, select: { id: true, title: true, fileUrl: true, format: true, durationSeconds: true, album: { select: { title: true } } } }),
      prisma.attachment.findMany({ where: { filename: { contains: q, mode: "insensitive" }, mimeType: { startsWith: "audio/" } }, take: 15, orderBy: { id: "desc" }, select: { id: true, filename: true, storagePath: true, mimeType: true } }),
      prisma.communityTrack.findMany({ where: { title: { contains: q, mode: "insensitive" } }, take: 15, orderBy: { id: "desc" }, select: { id: true, title: true, externalUrl: true, attachment: { select: { storagePath: true, filename: true } }, album: { select: { title: true } } } }),
    ]);
    return shapeTrackHits({ tracks, attachments, community });
  });

  app.post<{
    Params: { id: string };
    Body: { title: string; fileUrl: string; format: string; durationSeconds?: number; position?: number };
  }>("/api/admin/albums/:id/tracks", { preHandler: requireAdmin }, async (req, reply) => {
    const { title, fileUrl, format, position } = req.body ?? {};
    let { durationSeconds } = req.body ?? {};
    if (!title || !fileUrl || !format) {
      return reply.code(400).send({ error: "title, fileUrl, and format are required" });
    }
    if (durationSeconds === undefined) {
      durationSeconds = (await probeAudioDuration(fileUrl)) ?? undefined;
    }
    const albumId = Number(req.params.id);
    const resolvedPosition = position ?? (await prisma.track.count({ where: { albumId } }));
    const track = await prisma.track.create({
      data: {
        albumId,
        title,
        fileUrl,
        format: format as never, // validated against the AudioFormat enum by Prisma at the DB layer
        durationSeconds,
        position: resolvedPosition,
      },
    });
    return reply.code(201).send(track);
  });

  app.patch<{
    Params: { id: string };
    Body: Partial<{ title: string; fileUrl: string; format: string; durationSeconds: number; genres: string[]; lyrics: string | null; fromStudySlug: string | null; fromSketchId: number | null }>;
  }>("/api/admin/tracks/:id", { preHandler: requireAdmin }, async (req) => {
    const { fromStudySlug, ...rest } = req.body ?? {};
    const data: Record<string, unknown> = { ...rest };
    if (fromStudySlug !== undefined) {
      data.fromStudyId = fromStudySlug ? ((await prisma.study.findUnique({ where: { slug: fromStudySlug }, select: { id: true } }))?.id ?? null) : null;
    }
    // If the fileUrl is changing and no explicit duration was given,
    // re-probe - the old duration would belong to the previous file.
    if (rest.fileUrl && rest.durationSeconds === undefined) {
      data.durationSeconds = (await probeAudioDuration(rest.fileUrl)) ?? undefined;
    }
    // A different recording is a different loudness: measure it afresh. Bookmarks and notes stay on the track.
    if (rest.fileUrl) {
      const before = await prisma.track.findUnique({ where: { id: Number(req.params.id) }, select: { fileUrl: true } });
      if (before && before.fileUrl !== rest.fileUrl) { data.replayGainDb = null; data.waveProfile = null; }
    }
    return prisma.track.update({
      where: { id: Number(req.params.id) },
      data: data as never, // format, if present, is validated against the AudioFormat enum at the DB layer
    });
  });

  // Swaps two tracks' positions - same pattern as About-feature reordering:
  // move one item up/down at a time rather than sending a full reordered list.
  app.post<{ Body: { idA: number; idB: number } }>(
    "/api/admin/tracks/swap",
    { preHandler: requireAdmin },
    async (req, reply) => {
      const { idA, idB } = req.body ?? {};
      const [a, b] = await Promise.all([
        prisma.track.findUnique({ where: { id: idA } }),
        prisma.track.findUnique({ where: { id: idB } }),
      ]);
      if (!a || !b) return reply.code(404).send({ error: "track not found" });
      await prisma.$transaction([
        prisma.track.update({ where: { id: a.id }, data: { position: b.position } }),
        prisma.track.update({ where: { id: b.id }, data: { position: a.position } }),
      ]);
      return reply.code(204).send();
    },
  );

  app.delete<{ Params: { id: string } }>("/api/admin/tracks/:id", { preHandler: requireAdmin }, async (req, reply) => {
    await prisma.track.delete({ where: { id: Number(req.params.id) } });
    return reply.code(204).send();
  });

  // Full replace, not incremental add/remove - the admin UI sends the
  // complete checked set each time, simpler than diffing on both ends.
  app.put<{ Params: { id: string }; Body: { collaboratorIds: number[]; roles?: Record<string, string[]> } }>(
    "/api/admin/tracks/:id/composers",
    { preHandler: requireAdmin },
    async (req, reply) => {
      const trackId = Number(req.params.id);
      const { collaboratorIds, roles } = req.body ?? {};
      await prisma.$transaction([
        prisma.trackCollaborator.deleteMany({ where: { trackId } }),
        prisma.trackCollaborator.createMany({
          data: (collaboratorIds ?? []).map((collaboratorId) => ({ trackId, collaboratorId, roles: cleanRoles(roles?.[String(collaboratorId)]) })),
        }),
      ]);
      return reply.code(204).send();
    },
  );

  app.post<{ Params: { id: string }; Body: { label: string; timestampSeconds: number } }>(
    "/api/admin/tracks/:id/bookmarks",
    { preHandler: requireAdmin },
    async (req, reply) => {
      const { label, timestampSeconds } = req.body ?? {};
      if (!label || timestampSeconds === undefined) {
        return reply.code(400).send({ error: "label and timestampSeconds are required" });
      }
      const bookmark = await prisma.audioBookmark.create({
        data: { trackId: Number(req.params.id), label, timestampSeconds },
      });
      return reply.code(201).send(bookmark);
    },
  );

  // --- Collaborators --------------------------------------------------------
  // Collaborator creation/management now lives entirely in collaborators.ts
  // (it also generates a slug, which this older version never did) - this
  // duplicate registration at the same path was crashing the server on
  // every boot with FST_ERR_DUPLICATED_ROUTE.

  app.post<{ Params: { id: string }; Body: { collaboratorId: number } }>(
    "/api/admin/albums/:id/collaborators",
    { preHandler: requireAdmin },
    async (req, reply) => {
      const albumId = Number(req.params.id);
      const { collaboratorId } = req.body ?? {};
      if (!collaboratorId) return reply.code(400).send({ error: "collaboratorId is required" });
      await prisma.albumCollaborator.upsert({
        where: { albumId_collaboratorId: { albumId, collaboratorId } },
        create: { albumId, collaboratorId, position: await prisma.albumCollaborator.count({ where: { albumId } }) },
        update: {},
      });
      return reply.code(204).send();
    },
  );

  // Credit order for the album: the album page and the player name collaborators in this order.
  app.put<{ Params: { id: string }; Body: { collaboratorIds: number[] } }>(
    "/api/admin/albums/:id/collaborators/order",
    { preHandler: requireAdmin },
    async (req, reply) => {
      const albumId = Number(req.params.id);
      const ids = Array.isArray(req.body?.collaboratorIds) ? req.body.collaboratorIds.map(Number).filter(Number.isInteger) : [];
      if (!ids.length) return reply.code(400).send({ error: "collaboratorIds is required" });
      await prisma.$transaction(ids.map((collaboratorId, position) =>
        prisma.albumCollaborator.updateMany({ where: { albumId, collaboratorId }, data: { position } }),
      ));
      return reply.code(204).send();
    },
  );

  // The Album Release article: a wiki page the album owns. Created on first use; edited afterwards through the wiki editor.
  app.post<{ Params: { id: string } }>("/api/admin/albums/:id/release", { preHandler: requireAdmin }, async (req, reply) => {
    const album = await prisma.album.findUnique({ where: { id: Number(req.params.id) }, select: { id: true, slug: true, title: true, releasePage: { select: { id: true, slug: true, title: true, contentMarkdown: true, updatedAt: true } } } });
    if (!album) return reply.code(404).send({ error: "no such album" });
    if (album.releasePage) return album.releasePage;
    const slug = `release-${album.slug}`;
    if (await prisma.wikiPage.findUnique({ where: { slug }, select: { id: true } })) {
      return reply.code(409).send({ error: "a wiki page already uses the slug " + slug });
    }
    const parentId = (await prisma.siteSettings.findUnique({ where: { id: 1 }, select: { albumReleaseParentId: true } }))?.albumReleaseParentId ?? null;
    const page = await prisma.wikiPage.create({
      data: { slug, title: `${album.title} - Album Release`, contentMarkdown: "", updatedById: req.user!.id, parentId },
    });
    await prisma.album.update({ where: { id: album.id }, data: { releasePageId: page.id } });
    return reply.code(201).send(page);
  });

  // This album's own credit for a collaborator (e.g. "Artist" here, whatever their default role is). Blank clears it back to the default.
  app.patch<{ Params: { id: string; collaboratorId: string }; Body: { role?: string | null } }>(
    "/api/admin/albums/:id/collaborators/:collaboratorId",
    { preHandler: requireAdmin },
    async (req, reply) => {
      const albumId = Number(req.params.id);
      const collaboratorId = Number(req.params.collaboratorId);
      const raw = req.body?.role;
      const role = typeof raw === "string" ? raw.trim().slice(0, 80) || null : null;
      const key = { albumId_collaboratorId: { albumId, collaboratorId } };
      if (!(await prisma.albumCollaborator.findUnique({ where: key, select: { albumId: true } }))) {
        return reply.code(404).send({ error: "that collaborator is not on this album" });
      }
      await prisma.albumCollaborator.update({ where: key, data: { role } });
      return reply.code(204).send();
    },
  );

  app.delete<{ Params: { id: string; collaboratorId: string } }>(
    "/api/admin/albums/:id/collaborators/:collaboratorId",
    { preHandler: requireAdmin },
    async (req, reply) => {
      const albumId = Number(req.params.id);
      const collaboratorId = Number(req.params.collaboratorId);
      // Clean up per-track composer credits for this collaborator on this
      // album's tracks too - otherwise a track could still credit someone
      // no longer listed as an album collaborator at all.
      await prisma.trackCollaborator.deleteMany({
        where: { collaboratorId, track: { albumId } },
      });
      await prisma.albumCollaborator.delete({
        where: { albumId_collaboratorId: { albumId, collaboratorId } },
      });
      return reply.code(204).send();
    },
  );
}
