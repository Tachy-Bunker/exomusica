import type { FastifyInstance } from "fastify";
import { prisma } from "../lib/prisma.js";
import { requireAdmin } from "../lib/auth.js";

// A page may not sit under itself or under one of its own descendants.
export async function parentProblem(id: number | null, parentId: number | null): Promise<string | null> {
  if (parentId == null) return null;
  if (!Number.isInteger(parentId)) return "bad parent";
  if (id != null && parentId === id) return "A page can't be its own parent";
  const all = await prisma.wikiPage.findMany({ select: { id: true, parentId: true } });
  const up = new Map(all.map((p) => [p.id, p.parentId]));
  if (!up.has(parentId)) return "That parent page doesn't exist";
  let cur: number | null | undefined = parentId;
  for (let n = 0; cur != null && n < 1000; n++) {
    if (id != null && cur === id) return "That would put the page under one of its own sub-pages";
    cur = up.get(cur);
  }
  return null;
}

export async function wikiRoutes(app: FastifyInstance): Promise<void> {
  app.get("/api/wiki", async () => {
    return prisma.wikiPage.findMany({
      select: { id: true, slug: true, title: true, parentId: true, position: true },
      orderBy: [{ position: "asc" }, { title: "asc" }],
    });
  });

  app.get<{ Params: { slug: string } }>("/api/wiki/:slug", async (req, reply) => {
    const page = await prisma.wikiPage.findUnique({
      where: { slug: req.params.slug },
      include: {
        font: true,
        credits: { orderBy: { position: "asc" }, select: { role: true, collaborator: { select: { id: true, slug: true, name: true, role: true, pictureUrl: true } } } },
        // the album this page is the Album Release of (if any): readers see the album, not a second title
        albumRelease: { select: { id: true, slug: true, title: true, coverArtUrl: true } },
      },
    });
    if (!page) return reply.code(404).send({ error: "no such page" });
    return page;
  });

  app.post<{ Body: { slug: string; title: string; contentMarkdown: string; parentId?: number | null; fontId?: number | null; ogTitle?: string | null; ogDescription?: string | null; ogImageUrl?: string | null } }>(
    "/api/admin/wiki",
    { preHandler: requireAdmin },
    async (req, reply) => {
      const { slug, title, contentMarkdown, parentId, fontId, ogTitle, ogDescription, ogImageUrl } = req.body ?? {};
      if (!slug || !title || !contentMarkdown) {
        return reply.code(400).send({ error: "slug, title, and contentMarkdown are required" });
      }
      const bad = await parentProblem(null, parentId ?? null);
      if (bad) return reply.code(400).send({ error: bad });
      const page = await prisma.wikiPage.create({
        data: { slug, title, contentMarkdown, parentId: parentId ?? null, fontId: fontId ?? null, ogTitle: ogTitle || null, ogDescription: ogDescription || null, ogImageUrl: ogImageUrl || null, updatedById: req.user!.id },
      });
      return reply.code(201).send(page);
    },
  );

  app.patch<{ Params: { id: string }; Body: Partial<{ title: string; contentMarkdown: string; parentId: number | null; fontId: number | null; ogTitle: string | null; ogDescription: string | null; ogImageUrl: string | null }> }>(
    "/api/admin/wiki/:id",
    { preHandler: requireAdmin },
    async (req, reply) => {
      const id = Number(req.params.id);
      const body: Record<string, unknown> & { parentId?: number | null } = { ...(req.body ?? {}) } as never;
      if ("parentId" in body) {
        body.parentId = body.parentId == null || (body.parentId as unknown) === "" ? null : Number(body.parentId);
        const bad = await parentProblem(id, body.parentId);
        if (bad) return reply.code(400).send({ error: bad });
      }
      return prisma.wikiPage.update({
        where: { id },
        data: { ...body, updatedById: req.user!.id },
      });
    },
  );

  // Collaborators credited in this article, in order, each with a role for this article only.
  app.put<{ Params: { id: string }; Body: { credits: { collaboratorId: number; role?: string }[] } }>(
    "/api/admin/wiki/:id/credits",
    { preHandler: requireAdmin },
    async (req, reply) => {
      const id = Number(req.params.id);
      if (!(await prisma.wikiPage.findUnique({ where: { id }, select: { id: true } }))) return reply.code(404).send({ error: "no such page" });
      const seen = new Set<number>();
      const data = (Array.isArray(req.body?.credits) ? req.body.credits : []).slice(0, 40).flatMap((c) => {
        const collaboratorId = Number(c.collaboratorId);
        if (!Number.isInteger(collaboratorId) || seen.has(collaboratorId)) return [];
        seen.add(collaboratorId);
        return [{ wikiPageId: id, collaboratorId, role: String(c.role ?? "").trim().slice(0, 120), position: seen.size - 1 }];
      });
      await prisma.$transaction([
        prisma.wikiPageCollaborator.deleteMany({ where: { wikiPageId: id } }),
        prisma.wikiPageCollaborator.createMany({ data }),
      ]);
      return reply.code(204).send();
    },
  );

  // The Log's order and nesting, set by dragging in the tree. Every moved page arrives with its parent and position; a move that would put a page under its own child is refused.
  app.put<{ Body: { items: { id: number; parentId: number | null; position: number }[] } }>("/api/admin/wiki/order", { preHandler: requireAdmin }, async (req, reply) => {
    const items = Array.isArray(req.body?.items) ? req.body.items : [];
    if (items.length === 0 || items.length > 2000) return reply.code(400).send({ error: "items must hold 1 to 2000 pages" });
    const all = await prisma.wikiPage.findMany({ select: { id: true, parentId: true } });
    const known = new Set(all.map((p) => p.id));
    const parent = new Map<number, number | null>(all.map((p) => [p.id, p.parentId]));
    for (const it of items) {
      if (!Number.isInteger(it.id) || !known.has(it.id)) return reply.code(400).send({ error: `no page ${it.id}` });
      if (it.parentId !== null && (!Number.isInteger(it.parentId) || !known.has(it.parentId) || it.parentId === it.id)) return reply.code(400).send({ error: "bad parent" });
      parent.set(it.id, it.parentId);
    }
    for (const it of items) {
      const seen = new Set<number>();
      let cur: number | null | undefined = it.id;
      while (cur !== null && cur !== undefined) {
        if (seen.has(cur)) return reply.code(400).send({ error: "a page cannot sit under its own child" });
        seen.add(cur);
        cur = parent.get(cur);
      }
    }
    await prisma.$transaction(
      items.map((it) => prisma.wikiPage.update({ where: { id: it.id }, data: { parentId: it.parentId, position: Math.max(0, Math.min(100000, Math.trunc(it.position) || 0)) } })),
    );
    return { ok: true, count: items.length };
  });

  app.delete<{ Params: { id: string } }>("/api/admin/wiki/:id", { preHandler: requireAdmin }, async (req, reply) => {
    await prisma.wikiPage.delete({ where: { id: Number(req.params.id) } });
    return reply.code(204).send();
  });
}
