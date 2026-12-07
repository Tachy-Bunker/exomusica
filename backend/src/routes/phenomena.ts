import type { FastifyInstance } from "fastify";
import { prisma } from "../lib/prisma.js";
import { requireAdmin } from "../lib/auth.js";
import { cleanPhenomenon, phenomenonSlug, type PhenomenonFields, type PhenomenonInput } from "../lib/phenomena.js";

const include = {
  exampleTrack: { select: { id: true, title: true, fileUrl: true, album: { select: { title: true } } } },
  studies: { select: { study: { select: { slug: true, title: true } } }, orderBy: { studyId: "asc" } },
  samples: { select: { sample: { select: { id: true, title: true } } }, orderBy: { sampleId: "asc" } },
} as const;

interface Row {
  id: number; slug: string; title: string; summary: string; body: string; chain: string | null; published: boolean;
  exampleTrack: { id: number; title: string; fileUrl: string; album: { title: string } } | null;
  studies: { study: { slug: string; title: string } }[];
  samples: { sample: { id: number; title: string } }[];
}
const shape = (p: Row) => ({
  id: p.id, slug: p.slug, title: p.title, summary: p.summary, body: p.body, chain: p.chain, published: p.published,
  example: p.exampleTrack ? { id: p.exampleTrack.id, title: p.exampleTrack.title, fileUrl: p.exampleTrack.fileUrl, albumTitle: p.exampleTrack.album.title } : null,
  studies: p.studies.map((s) => ({ slug: s.study.slug, title: s.study.title })),
  resources: p.samples.map((s) => ({ id: s.sample.id, title: s.sample.title })),
});

/** The stored columns of a card. A field left out stays as it is (Prisma skips undefined). */
const columns = (f: PhenomenonFields) => ({ title: f.title, summary: f.summary, body: f.body, chain: f.chain, exampleTrackId: f.exampleTrackId, published: f.published });

/** The link rows for a card: every study and resource must exist. Absent lists give no rows (the caller leaves the links alone). */
async function linkRows(f: PhenomenonFields): Promise<{ studies?: { studyId: number }[]; samples?: { sampleId: number }[] } | { error: string }> {
  const out: { studies?: { studyId: number }[]; samples?: { sampleId: number }[] } = {};
  if (f.studySlugs) {
    const found = await prisma.study.findMany({ where: { slug: { in: f.studySlugs } }, select: { id: true, slug: true } });
    const missing = f.studySlugs.filter((s) => !found.some((x) => x.slug === s));
    if (missing.length) return { error: `No study called ${missing.join(", ")}` };
    out.studies = found.map((s) => ({ studyId: s.id }));
  }
  if (f.sampleIds) {
    const found = await prisma.sampleBankItem.findMany({ where: { id: { in: f.sampleIds } }, select: { id: true } });
    if (found.length !== f.sampleIds.length) return { error: "One of those resource numbers doesn't exist" };
    out.samples = found.map((s) => ({ sampleId: s.id }));
  }
  return out;
}

export async function phenomenaRoutes(app: FastifyInstance): Promise<void> {
  app.get("/api/phenomena", async () => (await prisma.phenomenon.findMany({ where: { published: true }, orderBy: { title: "asc" }, include })).map(shape));
  app.get("/api/admin/phenomena", { preHandler: requireAdmin }, async () => (await prisma.phenomenon.findMany({ orderBy: { title: "asc" }, include })).map(shape));

  app.post<{ Body: PhenomenonInput }>("/api/admin/phenomena", { preHandler: requireAdmin }, async (req, reply) => {
    const r = cleanPhenomenon(req.body ?? {}, false);
    if ("error" in r) return reply.code(400).send({ error: r.error });
    const links = await linkRows(r.data);
    if ("error" in links) return reply.code(400).send({ error: links.error });
    const base = phenomenonSlug(r.data.title!);
    let slug = base, n = 1;
    while (await prisma.phenomenon.findUnique({ where: { slug } })) slug = `${base}-${++n}`;
    const created = await prisma.phenomenon.create({
      data: { ...columns(r.data), title: r.data.title!, slug, studies: { create: links.studies ?? [] }, samples: { create: links.samples ?? [] } },
      include,
    });
    return reply.code(201).send(shape(created));
  });

  app.patch<{ Params: { id: string }; Body: PhenomenonInput }>("/api/admin/phenomena/:id", { preHandler: requireAdmin }, async (req, reply) => {
    const r = cleanPhenomenon(req.body ?? {}, true);
    if ("error" in r) return reply.code(400).send({ error: r.error });
    const links = await linkRows(r.data);
    if ("error" in links) return reply.code(400).send({ error: links.error });
    const id = Number(req.params.id);
    if (!(await prisma.phenomenon.findUnique({ where: { id }, select: { id: true } }))) return reply.code(404).send({ error: "not found" });
    const data = {
      ...columns(r.data),
      ...(links.studies ? { studies: { deleteMany: {}, create: links.studies } } : {}),
      ...(links.samples ? { samples: { deleteMany: {}, create: links.samples } } : {}),
    };
    return shape(await prisma.phenomenon.update({ where: { id }, data, include }));
  });

  app.delete<{ Params: { id: string } }>("/api/admin/phenomena/:id", { preHandler: requireAdmin }, async (req, reply) => {
    await prisma.phenomenon.deleteMany({ where: { id: Number(req.params.id) } });
    return reply.code(204).send();
  });
}
