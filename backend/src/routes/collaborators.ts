import { roleSummary } from "../lib/creditRoles.js";
import type { FastifyInstance } from "fastify";
import { prisma } from "../lib/prisma.js";
import { requireAdmin } from "../lib/auth.js";
import { saveSiteImage } from "../lib/storage.js";
import { resolvePlayableUrl } from "../lib/embeds.js";

function slugify(name: string): string {
  return (
    name
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "collaborator"
  );
}

async function uniqueSlug(base: string, excludeId?: number): Promise<string> {
  let slug = slugify(base);
  let suffix = 1;
  while (true) {
    const existing = await prisma.collaborator.findUnique({ where: { slug } });
    if (!existing || existing.id === excludeId) return slug;
    slug = `${slugify(base)}-${suffix++}`;
  }
}

export async function collaboratorRoutes(app: FastifyInstance): Promise<void> {
  app.get("/api/collaborators", async () => {
    return prisma.collaborator.findMany({
      select: { id: true, slug: true, name: true, role: true, bio: true, pictureUrl: true, position: true },
      orderBy: { position: "asc" },
    });
  });

  app.get<{ Params: { slug: string } }>("/api/collaborators/:slug", async (req, reply) => {
    const collaborator = await prisma.collaborator.findUnique({
      where: { slug: req.params.slug },
      include: {
        galleryImages: { orderBy: { position: "asc" } },
        linkedUser: { select: { username: true, avatarUrl: true } },
        links: { orderBy: { position: "asc" }, include: { linkIcon: true } },
        tracks: {
          include: {
            track: {
              include: {
                album: { select: { id: true, slug: true, title: true, coverArtUrl: true, branch: { select: { slug: true } } } },
              },
            },
          },
        },
      },
    });
    if (!collaborator) return reply.code(404).send({ error: "not found" });

    const albumMap = new Map<number, { slug: string; title: string; coverArtUrl: string | null; branchSlug: string; tracks: unknown[] }>();
    for (const tc of collaborator.tracks) {
      const album = tc.track.album;
      if (!albumMap.has(album.id)) {
        albumMap.set(album.id, { slug: album.slug, title: album.title, coverArtUrl: album.coverArtUrl, branchSlug: album.branch.slug, tracks: [] });
      }
      albumMap.get(album.id)!.tracks.push({
        id: tc.track.id,
        title: tc.track.title,
        fileUrl: resolvePlayableUrl(tc.track.fileUrl, "track", tc.track.id),
        format: tc.track.format,
        durationSeconds: tc.track.durationSeconds,
        position: tc.track.position,
        genres: tc.track.genres,
      });
    }

    return {
      slug: collaborator.slug,
      name: collaborator.name,
      role: collaborator.role,
      bio: collaborator.bio,
      pictureUrl: collaborator.pictureUrl,
      links: collaborator.links,
      linkedUsername: collaborator.linkedUser?.username ?? null,
      linkedAvatarUrl: collaborator.linkedUser?.avatarUrl ?? null,
      gallery: collaborator.galleryImages.map((g) => ({ id: g.id, url: g.url })),
      discography: [...albumMap.values()],
      credits: roleSummary(collaborator.tracks),
    };
  });

  // The collaborator's discography as a read-only, PlaylistDetail-shaped virtual
  // playlist, so the playlist views (constellation / spacemap / list) can render it.
  // Never listed anywhere: it is only reachable from the collaborator's profile.
  app.get<{ Params: { slug: string } }>("/api/collaborators/:slug/playlist", async (req, reply) => {
    const c = await prisma.collaborator.findUnique({
      where: { slug: req.params.slug },
      select: {
        slug: true,
        name: true,
        tracks: {
          select: {
            track: {
              select: {
                id: true, title: true, fileUrl: true, durationSeconds: true, replayGainDb: true, genres: true, lyrics: true, position: true,
                album: { select: { slug: true, title: true, coverArtUrl: true, composer: true, branch: { select: { slug: true } } } },
              },
            },
          },
        },
      },
    });
    if (!c) return reply.code(404).send({ error: "not found" });
    const rows = c.tracks
      .map((t) => t.track)
      .sort((a, b) => a.album.title.localeCompare(b.album.title) || a.position - b.position);
    const items = rows.map((t, i) => ({
      id: i + 1,
      source: "official" as const,
      trackId: t.id,
      title: t.title,
      fileUrl: resolvePlayableUrl(t.fileUrl, "track", t.id),
      durationSeconds: t.durationSeconds,
      albumTitle: t.album.title,
      albumSlug: t.album.slug,
      coverArtUrl: t.album.coverArtUrl,
      composer: t.album.composer,
      branchSlug: t.album.branch?.slug ?? null,
      replayGainDb: t.replayGainDb,
      genres: t.genres,
      lyrics: t.lyrics,
      trackPosition: t.position,
    }));
    const albums = new Map<string, { slug: string; title: string; coverArtUrl: string | null; source: "official" }>();
    for (const it of items) {
      if (!albums.has(it.albumSlug)) albums.set(it.albumSlug, { slug: it.albumSlug, title: it.albumTitle, coverArtUrl: it.coverArtUrl, source: "official" });
    }
    return {
      id: 0,
      slug: `collab-${c.slug}`,
      title: `${c.name} - discography`,
      description: null,
      owner: c.name,
      ownerId: 0,
      collaborators: [],
      fxSettings: null,
      albums: [...albums.values()],
      items,
    };
  });

  app.post<{ Body: { name: string; role: string } }>("/api/admin/collaborators", { preHandler: requireAdmin }, async (req, reply) => {
    const { name, role } = req.body ?? {};
    if (!name || !role) return reply.code(400).send({ error: "name and role are required" });
    const slug = await uniqueSlug(name);
    const maxPosition = await prisma.collaborator.aggregate({ _max: { position: true } });
    const collaborator = await prisma.collaborator.create({ data: { name, role, slug, position: (maxPosition._max.position ?? -1) + 1 } });
    return reply.code(201).send(collaborator);
  });

  app.post<{ Body: { orderedIds: number[] } }>("/api/admin/collaborators/reorder", { preHandler: requireAdmin }, async (req, reply) => {
    const { orderedIds } = req.body ?? {};
    if (!Array.isArray(orderedIds)) return reply.code(400).send({ error: "orderedIds must be an array" });
    await Promise.all(orderedIds.map((id, index) => prisma.collaborator.update({ where: { id }, data: { position: index } })));
    return { status: "ok" };
  });

  app.patch<{ Params: { id: string }; Body: Partial<{ name: string; role: string; bio: string; ogTitle: string | null; ogDescription: string | null; ogImageUrl: string | null }> }>(
    "/api/admin/collaborators/:id",
    { preHandler: requireAdmin },
    async (req) => {
      return prisma.collaborator.update({ where: { id: Number(req.params.id) }, data: req.body ?? {} });
    },
  );

  app.post<{ Params: { id: string }; Body: { label: string; url: string; linkIconId?: number | null } }>(
    "/api/admin/collaborators/:id/links",
    { preHandler: requireAdmin },
    async (req, reply) => {
      const { label, url, linkIconId } = req.body ?? {};
      if (!label || !url) return reply.code(400).send({ error: "label and url are required" });
      const collaboratorId = Number(req.params.id);
      const position = await prisma.collaboratorLink.count({ where: { collaboratorId } });
      const link = await prisma.collaboratorLink.create({ data: { collaboratorId, label, url, linkIconId: linkIconId ?? null, position } });
      return reply.code(201).send(link);
    },
  );

  app.patch<{ Params: { linkId: string }; Body: { linkIconId: number | null } }>(
    "/api/admin/collaborator-links/:linkId/icon-choice",
    { preHandler: requireAdmin },
    async (req) => {
      return prisma.collaboratorLink.update({ where: { id: Number(req.params.linkId) }, data: { linkIconId: req.body.linkIconId } });
    },
  );

  app.delete<{ Params: { linkId: string } }>("/api/admin/collaborator-links/:linkId", { preHandler: requireAdmin }, async (req) => {
    await prisma.collaboratorLink.delete({ where: { id: Number(req.params.linkId) } });
    return { status: "ok" };
  });

  app.post<{ Params: { id: string } }>("/api/admin/collaborators/:id/ensure-slug", { preHandler: requireAdmin }, async (req, reply) => {
    const collaborator = await prisma.collaborator.findUnique({ where: { id: Number(req.params.id) } });
    if (!collaborator) return reply.code(404).send({ error: "not found" });
    if (collaborator.slug) return { slug: collaborator.slug };
    const slug = await uniqueSlug(collaborator.name, collaborator.id);
    await prisma.collaborator.update({ where: { id: collaborator.id }, data: { slug } });
    return { slug };
  });

  app.post<{ Params: { id: string } }>("/api/admin/collaborators/:id/picture", { preHandler: requireAdmin }, async (req, reply) => {
    const file = await req.file();
    if (!file) return reply.code(400).send({ error: "no file uploaded" });
    const buffer = await file.toBuffer();
    try {
      const { url } = await saveSiteImage(file.filename, file.mimetype, buffer, "avatars");
      const collaborator = await prisma.collaborator.update({ where: { id: Number(req.params.id) }, data: { pictureUrl: url } });
      return { pictureUrl: collaborator.pictureUrl };
    } catch (err) {
      return reply.code(400).send({ error: err instanceof Error ? err.message : "upload failed" });
    }
  });

  app.post<{ Params: { id: string } }>("/api/admin/collaborators/:id/gallery", { preHandler: requireAdmin }, async (req, reply) => {
    const file = await req.file();
    if (!file) return reply.code(400).send({ error: "no file uploaded" });
    const buffer = await file.toBuffer();
    try {
      const { url } = await saveSiteImage(file.filename, file.mimetype, buffer, "albums");
      const maxPosition = await prisma.collaboratorGalleryImage.aggregate({
        where: { collaboratorId: Number(req.params.id) },
        _max: { position: true },
      });
      const image = await prisma.collaboratorGalleryImage.create({
        data: { collaboratorId: Number(req.params.id), url, position: (maxPosition._max.position ?? -1) + 1 },
      });
      return reply.code(201).send(image);
    } catch (err) {
      return reply.code(400).send({ error: err instanceof Error ? err.message : "upload failed" });
    }
  });

  app.delete<{ Params: { id: string; imageId: string } }>(
    "/api/admin/collaborators/:id/gallery/:imageId",
    { preHandler: requireAdmin },
    async (req) => {
      await prisma.collaboratorGalleryImage.delete({ where: { id: Number(req.params.imageId) } });
      return { status: "ok" };
    },
  );

  app.post<{ Params: { id: string }; Body: { userId: number } }>(
    "/api/admin/collaborators/:id/link-user",
    { preHandler: requireAdmin },
    async (req, reply) => {
      const { userId } = req.body ?? {};
      if (!userId) return reply.code(400).send({ error: "userId is required" });
      await prisma.collaborator.update({ where: { id: Number(req.params.id) }, data: { linkedUserId: userId } });
      return { status: "linked" };
    },
  );

  app.post<{ Params: { id: string } }>("/api/admin/collaborators/:id/unlink-user", { preHandler: requireAdmin }, async (req) => {
    await prisma.collaborator.update({ where: { id: Number(req.params.id) }, data: { linkedUserId: null } });
    return { status: "unlinked" };
  });
}
