import { followChannelForEveryone, followAllChannelsFor } from "../lib/follows.js";
import { createReadStream } from "node:fs";
import { readFile, stat } from "node:fs/promises";
import { firstUrl, sameSource } from "../lib/citations.js";
import { quoteBlock } from "../lib/studyQuote.js";
import path from "node:path";
import { UPLOADS_DIR } from "../lib/storage.js";
import { isTextFile, readTextPreview } from "../lib/textFiles.js";
import type { FastifyInstance } from "fastify";
import { prisma } from "../lib/prisma.js";
import { requireAuth } from "../lib/auth.js";
import { recordStudyRevision } from "../lib/studyRevisions.js";
import { deleteAttachmentAndReclaim, saveMessageAttachment } from "../lib/storage.js";
import { deleteAllStudyFiles, releaseStudyFiles, sweepAbandonedStudyFiles, type FileOps } from "../lib/studyFiles.js";
import { swapStudyAudio, studyAudioUrls } from "../lib/studyAudioSwap.js";
import { removedFileNames, safeStudyUploadName, uploadedFileNames } from "../lib/studyFileRules.js";

async function uniqueStudySlug(title: string): Promise<string> {
  const base = title.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "study";
  let slug = base;
  let n = 1;
  while (await prisma.study.findUnique({ where: { slug } })) {
    slug = `${base}-${++n}`;
  }
  return slug;
}
async function uniqueChannelSlug(title: string): Promise<string> {
  const base = `study-${title.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "")}` || "study";
  let slug = base;
  let n = 1;
  while (await prisma.forumChannel.findUnique({ where: { slug } })) {
    slug = `${base}-${++n}`;
  }
  return slug;
}

export async function studiesRoutes(app: FastifyInstance): Promise<void> {
  // File cleanup is best-effort housekeeping: it logs failures but never makes the user's own action fail.
  const filesFor = (req: { log: { warn: (o: object, m: string) => void } }): FileOps => ({ db: prisma, warn: (o, m) => req.log.warn(o, m) });

  app.get("/api/studies", async () => {
    const studies = await prisma.study.findMany({
      select: { slug: true, title: true, backgroundUrl: true, backgroundOpacity: true, status: true, createdAt: true, updatedAt: true, owner: { select: { username: true } }, channel: { select: { slug: true } }, branches: { select: { slug: true, name: true, visibility: true } } },
      orderBy: { updatedAt: "desc" },
    });
    return studies.map((s) => ({
      slug: s.slug,
      title: s.title,
      backgroundUrl: s.backgroundUrl,
      backgroundOpacity: s.backgroundOpacity,
      status: s.status,
      createdAt: s.createdAt,
      updatedAt: s.updatedAt,
      owner: s.owner.username,
      channelSlug: s.channel?.slug ?? null,
      branches: s.branches.filter((b) => b.visibility !== "HIDDEN").map((b) => ({ slug: b.slug, name: b.name })),
    }));
  });

  app.get<{ Params: { slug: string } }>("/api/studies/:slug", async (req, reply) => {
    const study = await prisma.study.findUnique({
      where: { slug: req.params.slug },
      include: {
        owner: { select: { id: true, username: true } },
        channel: { select: { slug: true, name: true, kind: true, branch: { select: { slug: true } } } },
        branches: { select: { slug: true, name: true, visibility: true } },
        annotations: { orderBy: { position: "asc" } },
        charts: { orderBy: { position: "asc" } },
        files: { select: { id: true, filename: true, mimeType: true, sizeBytes: true, storagePath: true }, orderBy: { id: "asc" } },
        credits: { orderBy: { position: "asc" }, select: { role: true, collaborator: { select: { id: true, slug: true, name: true, role: true, pictureUrl: true } } } },
      },
    });
    if (!study) return reply.code(404).send({ error: "no such study" });
    // live data: a chart linked to a CSV file shows that file as it is now
    const charts = await Promise.all(study.charts.map(async (c) => {
      if (!c.sourceFileId) return { ...c, live: false };
      const csv = await readChartFile(c.sourceFileId, study.id);
      return csv ? { ...c, dataCsv: csv.text, live: true, sourceName: csv.name } : { ...c, live: false };
    }));
    return { ...study, charts, branches: study.branches.filter((b) => b.visibility !== "HIDDEN").map((b) => ({ slug: b.slug, name: b.name })), files: study.files.map((f) => ({ id: f.id, filename: f.filename, mimeType: f.mimeType, sizeBytes: Number(f.sizeBytes), url: f.storagePath })) };
  });

  // Each note's source (its first link) and the other studies that cite the same page.
  app.get<{ Params: { slug: string } }>("/api/studies/:slug/citations", async (req, reply) => {
    const study = await prisma.study.findUnique({ where: { slug: req.params.slug }, select: { id: true, annotations: { orderBy: { position: "asc" }, select: { text: true } } } });
    if (!study) return reply.code(404).send({ error: "no such study" });
    const urls: (string | null)[] = study.annotations.map((a: { text: string }) => firstUrl(a.text));
    const wanted = [...new Set(urls.filter((u): u is string => !!u))];
    const others = wanted.length
      ? await prisma.studyAnnotation.findMany({
          where: { studyId: { not: study.id }, OR: wanted.map((u) => ({ text: { contains: new URL(u).hostname.replace(/^www\./, "") } })) },
          select: { text: true, study: { select: { slug: true, title: true } } },
          take: 400,
        })
      : [];
    reply.header("Cache-Control", "public, max-age=60");
    return study.annotations.map((_, i) => {
      const url = urls[i];
      if (!url) return { url: null, citedBy: [] };
      const seen = new Set<string>();
      const citedBy = others.filter((o) => { const u = firstUrl(o.text); return !!u && sameSource(u, url) && !seen.has(o.study.slug) && (seen.add(o.study.slug), true); }).map((o) => ({ slug: o.study.slug, title: o.study.title }));
      return { url, citedBy };
    });
  });

  app.post<{ Body: { title: string; body?: string } }>("/api/studies", { preHandler: requireAuth }, async (req, reply) => {
    const { title, body } = req.body ?? {};
    if (!title?.trim()) return reply.code(400).send({ error: "title is required" });
    const slug = await uniqueStudySlug(title.trim());
    const channelSlug = await uniqueChannelSlug(title.trim());

    const channel = await prisma.forumChannel.create({
      data: { slug: channelSlug, name: title.trim(), category: "Studies", kind: "DISCUSSION" },
    });
    await followChannelForEveryone(prisma, channel.id);
    const study = await prisma.study.create({
      data: { slug, title: title.trim(), body: body?.trim() || "", ownerId: req.user!.id, channelId: channel.id },
    });
    await prisma.forumMapNode.create({ data: { type: "STUDY", studyId: study.id } });
    return reply.code(201).send(study);
  });

  // Pins a chat message (or the part of it that was selected) to the end of a study as a signed quote.
  app.post<{ Params: { slug: string }; Body: { text?: string; by?: string; where?: string; href?: string } }>("/api/studies/:slug/quote", { preHandler: requireAuth }, async (req, reply) => {
    const study = await prisma.study.findUnique({ where: { slug: req.params.slug } });
    if (!study) return reply.code(404).send({ error: "no such study" });
    if (study.ownerId !== req.user!.id && !req.user!.isAdmin) return reply.code(403).send({ error: "not your study" });
    const block = quoteBlock(req.body?.text ?? "", req.body?.by, req.body?.where, req.body?.href);
    if (!block) return reply.code(400).send({ error: "Nothing to quote." });
    if (study.body.length + block.length > 200_000) return reply.code(413).send({ error: "This study is full." });
    const updated = await prisma.study.update({ where: { id: study.id }, data: { body: study.body.replace(/\s+$/, "") + block } });
    try { await recordStudyRevision(prisma, study.id, { authorId: req.user!.id, title: updated.title, body: updated.body }); } catch (err) { req.log.warn({ err, studyId: study.id }, "failed to record study revision"); }
    return { slug: updated.slug };
  });

  // Collaborators credited in this study: the owner or an admin, in order, each with a role for this study only.
  app.put<{ Params: { slug: string }; Body: { credits: { collaboratorId: number; role?: string }[] } }>(
    "/api/studies/:slug/credits",
    { preHandler: requireAuth },
    async (req, reply) => {
      const study = await prisma.study.findUnique({ where: { slug: req.params.slug }, select: { id: true, ownerId: true } });
      if (!study) return reply.code(404).send({ error: "no such study" });
      if (study.ownerId !== req.user!.id && !req.user!.isAdmin) return reply.code(403).send({ error: "not your study" });
      const seen = new Set<number>();
      const data = (Array.isArray(req.body?.credits) ? req.body.credits : []).slice(0, 40).flatMap((c) => {
        const collaboratorId = Number(c.collaboratorId);
        if (!Number.isInteger(collaboratorId) || seen.has(collaboratorId)) return [];
        seen.add(collaboratorId);
        return [{ studyId: study.id, collaboratorId, role: String(c.role ?? "").trim().slice(0, 120), position: seen.size - 1 }];
      });
      await prisma.$transaction([
        prisma.studyCollaborator.deleteMany({ where: { studyId: study.id } }),
        prisma.studyCollaborator.createMany({ data }),
      ]);
      return reply.code(204).send();
    },
  );

  app.patch<{ Params: { slug: string }; Body: Partial<{ title: string; body: string; status: "IN_PROGRESS" | "COMPLETE"; channelSlug: string | null; newChat: boolean; branchSlugs: string[]; backgroundUrl: string | null; backgroundOpacity: number | null; ogTitle: string | null; ogDescription: string | null; ogImageUrl: string | null }> }>(
    "/api/studies/:slug",
    { preHandler: requireAuth },
    async (req, reply) => {
      const study = await prisma.study.findUnique({ where: { slug: req.params.slug } });
      if (!study) return reply.code(404).send({ error: "no such study" });
      if (study.ownerId !== req.user!.id && !req.user!.isAdmin) return reply.code(403).send({ error: "not your study" });

      // Only these fields may be changed through this route. (Passing the raw
      // body through would let an owner rewrite ownerId, slug, channelId...)
      const { title, body, status, channelSlug, newChat, branchSlugs, backgroundUrl, backgroundOpacity } = req.body ?? {};
      const data: { ogTitle?: string | null; ogDescription?: string | null; ogImageUrl?: string | null; backgroundOpacity?: number | null; backgroundUrl?: string | null; title?: string; body?: string; status?: "IN_PROGRESS" | "COMPLETE"; channelId?: number | null; branches?: { set: { id: number }[] } } = {};
      // The branches the study is about: none, one or several. Hidden branches can only be picked by an admin.
      if (Array.isArray(branchSlugs)) {
        const slugs = [...new Set(branchSlugs.filter((x): x is string => typeof x === "string"))].slice(0, 20);
        const found = await prisma.branch.findMany({ where: { slug: { in: slugs }, ...(req.user!.isAdmin ? {} : { visibility: { not: "HIDDEN" } }) }, select: { id: true } });
        data.branches = { set: found.map((b) => ({ id: b.id })) };
      }
      // Embed / SEO overrides (blank clears them)
      for (const key of ["ogTitle", "ogDescription"] as const) {
        const v = req.body?.[key];
        if (v === undefined) continue;
        data[key] = typeof v === "string" && v.trim() ? v.trim().slice(0, key === "ogTitle" ? 200 : 400) : null;
      }
      if (req.body?.ogImageUrl !== undefined) {
        const v = typeof req.body.ogImageUrl === "string" ? req.body.ogImageUrl.trim() : "";
        if (v === "") data.ogImageUrl = null;
        else if (v.length <= 1000 && /^(https?:\/\/|\/uploads\/)\S+$/i.test(v)) data.ogImageUrl = v;
        else return reply.code(400).send({ error: "the embed image must be a web link (https://...) or one of the site's pictures" });
      }
      if (backgroundOpacity !== undefined) {
        if (backgroundOpacity === null) data.backgroundOpacity = null;
        else if (typeof backgroundOpacity === "number" && backgroundOpacity >= 0.05 && backgroundOpacity <= 0.9) data.backgroundOpacity = Math.round(backgroundOpacity * 100) / 100;
        else return reply.code(400).send({ error: "backgroundOpacity must be a number from 0.05 to 0.9" });
      }
      if (backgroundUrl !== undefined) {
        const bg = typeof backgroundUrl === "string" ? backgroundUrl.trim() : "";
        if (bg === "") data.backgroundUrl = null;
        else if (bg.length <= 1000 && /^(https?:\/\/|\/uploads\/)/i.test(bg)) data.backgroundUrl = bg;
        else return reply.code(400).send({ error: "the background must be a web link (https://...) or one of the site's pictures" });
      }
      if (typeof title === "string") {
        if (!title.trim()) return reply.code(400).send({ error: "title can't be empty" });
        data.title = title.trim();
      }
      if (typeof body === "string") data.body = body;
      if (status === "IN_PROGRESS" || status === "COMPLETE") data.status = status;

      // The study's chat. Changing it never deletes anything: the chat it leaves keeps all its messages and stays in the forum.
      if (newChat === true) {
        const name = data.title ?? study.title;
        const created = await prisma.forumChannel.create({ data: { slug: await uniqueChannelSlug(name), name, category: "Studies", kind: "DISCUSSION" } });
        await followChannelForEveryone(prisma, created.id);
        data.channelId = created.id;
      } else if (channelSlug === null) {
        data.channelId = null;
      } else if (typeof channelSlug === "string") {
        const chosen = await prisma.forumChannel.findUnique({ where: { slug: channelSlug }, select: { id: true } });
        if (!chosen) return reply.code(400).send({ error: "no such chat" });
        data.channelId = chosen.id;
      }

      const contentChanged = (data.title !== undefined && data.title !== study.title) || (data.body !== undefined && data.body !== study.body);

      // History is best-effort: if recording fails the save must still go through.
      if (contentChanged) {
        try {
          const existing = await prisma.studyRevision.count({ where: { studyId: study.id } });
          if (existing === 0) {
            // first edit ever - keep the pre-edit text so it can be restored
            await prisma.studyRevision.create({ data: { studyId: study.id, authorId: study.ownerId, title: study.title, body: study.body, label: "Original" } });
          }
        } catch (err) {
          req.log.warn({ err, studyId: study.id }, "failed to snapshot original study text");
        }
      }

      const updated = await prisma.study.update({ where: { id: study.id }, data });

      if (contentChanged) {
        try {
          await recordStudyRevision(prisma, study.id, { authorId: req.user!.id, title: updated.title, body: updated.body });
        } catch (err) {
          req.log.warn({ err, studyId: study.id }, "failed to record study revision");
        }
      }

      // An audio block or image removed from the text no longer needs its file; and uploads that never made it
      // into the study (started an edit, uploaded, walked away) get swept once they're old enough.
      if (data.body !== undefined && data.body !== study.body) {
        try {
          await releaseStudyFiles(filesFor(req), study.id, removedFileNames(study.body, data.body));
          await sweepAbandonedStudyFiles(filesFor(req), study.id);
        } catch (err) {
          req.log.warn({ err, studyId: study.id }, "study file cleanup after save failed");
        }
      }
      return updated;
    },
  );

  // --- Replacing a study's recording ------------------------------------------
  // The recording is swapped everywhere the text points at it (the @audio block and every cited clip), so the
  // markers stay at the same times. Pick the new sound by uploading it to the study first, or from Exomusica.

  const hostedHere = (u: string | null | undefined): u is string => typeof u === "string" && /^\/uploads\/[^\s]+$/.test(u);

  app.get<{ Querystring: { q?: string } }>("/api/studies-audio-search", { preHandler: requireAuth }, async (req) => {
    const q = (req.query.q ?? "").trim();
    if (q.length < 2) return [];
    const [tracks, community] = await Promise.all([
      prisma.track.findMany({ where: { OR: [{ title: { contains: q, mode: "insensitive" } }, { album: { title: { contains: q, mode: "insensitive" } } }] }, take: 12, orderBy: { id: "desc" }, select: { id: true, title: true, fileUrl: true, album: { select: { title: true } } } }),
      // community tracks by title, composer or album; a linked (external) one is listed too, marked as not hosted here
      prisma.communityTrack.findMany({ where: { OR: [{ title: { contains: q, mode: "insensitive" } }, { composer: { contains: q, mode: "insensitive" } }, { album: { title: { contains: q, mode: "insensitive" } } }] }, take: 12, orderBy: { id: "desc" }, select: { id: true, title: true, externalUrl: true, attachment: { select: { storagePath: true } }, album: { select: { title: true } } } }),
    ]);
    return [
      ...tracks.map((t) => ({ kind: "track" as const, id: t.id, title: t.title, detail: t.album.title, hosted: hostedHere(t.fileUrl) })),
      ...community.map((t) => ({ kind: "community" as const, id: t.id, title: t.title, detail: `${t.album.title} · community`, hosted: hostedHere(t.attachment?.storagePath) })),
    ];
  });

  app.post<{ Params: { slug: string }; Body: { from?: string; uploadUrl?: string; trackId?: number; communityTrackId?: number } }>("/api/studies/:slug/replace-audio", { preHandler: requireAuth }, async (req, reply) => {
    const study = await prisma.study.findUnique({ where: { slug: req.params.slug }, include: { annotations: true } });
    if (!study) return reply.code(404).send({ error: "no such study" });
    if (study.ownerId !== req.user!.id && !req.user!.isAdmin) return reply.code(403).send({ error: "not your study" });
    const { from, uploadUrl, trackId, communityTrackId } = req.body ?? {};
    if (typeof from !== "string" || !from) return reply.code(400).send({ error: "say which recording to replace" });
    if (!studyAudioUrls([study.body, ...study.annotations.map((a) => a.text)]).includes(from)) return reply.code(400).send({ error: "this study doesn't use that recording" });

    let to: string | null = null;
    if (typeof uploadUrl === "string" && uploadUrl) {
      const att = await prisma.attachment.findFirst({ where: { storagePath: uploadUrl, studyId: study.id, mimeType: { startsWith: "audio/" } }, select: { id: true } });
      if (!att) return reply.code(400).send({ error: "upload the new recording to this study first" });
      to = uploadUrl;
    } else if (trackId) {
      to = (await prisma.track.findUnique({ where: { id: Number(trackId) }, select: { fileUrl: true } }))?.fileUrl ?? null;
    } else if (communityTrackId) {
      to = (await prisma.communityTrack.findUnique({ where: { id: Number(communityTrackId) }, select: { attachment: { select: { storagePath: true } } } }))?.attachment?.storagePath ?? null;
    } else return reply.code(400).send({ error: "pick the new recording" });
    if (!hostedHere(to)) return reply.code(400).send({ error: "that track is hosted outside Exomusica, so the study tools can't analyse it. Upload the file instead" });
    if (to === from) return reply.code(400).send({ error: "that is already the recording in use" });

    const body = swapStudyAudio(study.body, from, to);
    let clips = body.clips;
    let blocks = body.blocks;
    const notes = study.annotations.map((a) => ({ id: a.id, ...swapStudyAudio(a.text, from, to) }));
    for (const n of notes) { clips += n.clips; blocks += n.blocks; }
    if (blocks + clips === 0) return reply.code(400).send({ error: "nothing in the study points at that recording" });

    const oldBody = study.body;
    const oldNotes = study.annotations.map((a) => a.text);
    await prisma.$transaction([
      prisma.study.update({ where: { id: study.id }, data: { body: body.text } }),
      ...notes.filter((n) => n.clips + n.blocks > 0).map((n) => prisma.studyAnnotation.update({ where: { id: n.id }, data: { text: n.text } })),
    ]);
    try {
      await recordStudyRevision(prisma, study.id, { authorId: req.user!.id, title: study.title, body: body.text });
      await releaseStudyFiles(filesFor(req), study.id, [...uploadedFileNames([oldBody, ...oldNotes].join("\n"))]); // the old recording and the clip pictures, unless something still uses them
    } catch (err) {
      req.log.warn({ err, studyId: study.id }, "study audio swap: history/cleanup failed");
    }
    return { ok: true, url: to, blocks, clips };
  });

  // --- Files (audio recordings, spectrograms) uploaded into a study ---

  app.post<{ Params: { slug: string } }>("/api/studies/:slug/files", { preHandler: requireAuth }, async (req, reply) => {
    const study = await prisma.study.findUnique({ where: { slug: req.params.slug } });
    if (!study) return reply.code(404).send({ error: "no such study" });
    if (study.ownerId !== req.user!.id && !req.user!.isAdmin) return reply.code(403).send({ error: "not your study" });
    const file = await req.file();
    if (!file) return reply.code(400).send({ error: "no file uploaded" });
    const name = safeStudyUploadName(file.filename, file.mimetype);
    if (!name) {
      file.file.resume();
      return reply.code(400).send({ error: "that file can't be added to a study" });
    }
    const buffer = await file.toBuffer();
    let attachment;
    try {
      attachment = await saveMessageAttachment(req.user!.id, name, file.mimetype, buffer); // counts toward the uploader's storage quota like any attachment
    } catch (err) {
      return reply.code(400).send({ error: err instanceof Error ? err.message : "upload failed" });
    }
    try {
      await prisma.attachment.update({ where: { id: attachment.id }, data: { studyId: study.id } });
    } catch (err) {
      await deleteAttachmentAndReclaim(attachment.id).catch(() => undefined); // never leave an untagged, untrackable file behind
      throw err;
    }
    return reply.code(201).send({ id: attachment.id, url: attachment.storagePath, filename: attachment.filename, mimeType: attachment.mimeType, sizeBytes: Number(attachment.sizeBytes) });
  });

  // The picture behind the study's card and page, uploaded from the owner's device. Kept with the study, so deleting it cleans the file up.
  app.post<{ Params: { slug: string } }>("/api/studies/:slug/background", { preHandler: requireAuth }, async (req, reply) => {
    const study = await prisma.study.findUnique({ where: { slug: req.params.slug } });
    if (!study) return reply.code(404).send({ error: "no such study" });
    if (study.ownerId !== req.user!.id && !req.user!.isAdmin) return reply.code(403).send({ error: "not your study" });
    const file = await req.file();
    if (!file) return reply.code(400).send({ error: "no file uploaded" });
    if (!["image/png", "image/jpeg", "image/webp", "image/gif"].includes(file.mimetype)) {
      file.file.resume();
      return reply.code(400).send({ error: "choose a PNG, JPEG, WebP or GIF picture" });
    }
    const buffer = await file.toBuffer();
    if (buffer.length > 8 * 1024 * 1024) return reply.code(400).send({ error: "that picture is over 8 MB" });
    let attachment;
    try {
      attachment = await saveMessageAttachment(req.user!.id, file.filename || "background", file.mimetype, buffer);
    } catch (err) {
      return reply.code(400).send({ error: err instanceof Error ? err.message : "upload failed" });
    }
    try {
      await prisma.attachment.update({ where: { id: attachment.id }, data: { studyId: study.id } });
    } catch (err) {
      await deleteAttachmentAndReclaim(attachment.id).catch(() => undefined);
      throw err;
    }
    // the previous uploaded background (if it was one of ours) is no longer needed
    if (study.backgroundUrl?.startsWith("/uploads/")) {
      const old = await prisma.attachment.findFirst({ where: { studyId: study.id, storagePath: study.backgroundUrl }, select: { id: true } });
      if (old) await deleteAttachmentAndReclaim(old.id).catch(() => undefined);
    }
    await prisma.study.update({ where: { id: study.id }, data: { backgroundUrl: attachment.storagePath } });
    return reply.code(201).send({ backgroundUrl: attachment.storagePath });
  });

  // --- Files in a study: download, and a text preview ---
  // A study's files are public with the study. They are always sent as downloads (never opened as web pages), whatever they are.

  async function studyFile(idParam: string) {
    const id = Number(idParam);
    if (!Number.isInteger(id)) return null;
    const att = await prisma.attachment.findUnique({ where: { id }, select: { id: true, filename: true, mimeType: true, storagePath: true, studyId: true } });
    if (!att || att.studyId === null || !att.storagePath.startsWith("/uploads/")) return null;
    const file = path.join(UPLOADS_DIR, "messages", path.basename(att.storagePath));
    try {
      const info = await stat(file);
      return info.isFile() ? { att, file, size: info.size } : null;
    } catch {
      return null;
    }
  }

  app.get<{ Params: { id: string } }>("/api/study-files/:id/download", async (req, reply) => {
    const f = await studyFile(req.params.id);
    if (!f) return reply.code(404).send({ error: "no such file" });
    const ascii = f.att.filename.replace(/[^\x20-\x7e]|["\\]/g, "_");
    return reply
      .header("Content-Type", "application/octet-stream")
      .header("Content-Disposition", `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(f.att.filename)}`)
      .header("Content-Length", String(f.size))
      .header("X-Content-Type-Options", "nosniff")
      .header("Content-Security-Policy", "sandbox")
      .send(createReadStream(f.file));
  });

  app.get<{ Params: { id: string } }>("/api/study-files/:id/text", async (req, reply) => {
    const f = await studyFile(req.params.id);
    if (!f) return reply.code(404).send({ error: "no such file" });
    if (!isTextFile(f.att.filename, f.att.mimeType)) return reply.code(415).send({ error: "this isn't a text file" });
    const preview = await readTextPreview(f.file, f.size);
    if (!preview) return reply.code(415).send({ error: "this file's contents aren't readable text" });
    return { filename: f.att.filename, text: preview.text, truncated: preview.truncated, sizeBytes: f.size };
  });

  // --- Revision history: owner/admin only ---

  app.get<{ Params: { slug: string } }>("/api/studies/:slug/revisions", { preHandler: requireAuth }, async (req, reply) => {
    const study = await prisma.study.findUnique({ where: { slug: req.params.slug } });
    if (!study) return reply.code(404).send({ error: "no such study" });
    if (study.ownerId !== req.user!.id && !req.user!.isAdmin) return reply.code(403).send({ error: "not your study" });
    // metadata only - bodies can be large and there can be many revisions
    return prisma.studyRevision.findMany({
      where: { studyId: study.id },
      orderBy: { createdAt: "desc" },
      take: 100,
      select: { id: true, label: true, title: true, createdAt: true, author: { select: { username: true } } },
    });
  });

  app.get<{ Params: { id: string } }>("/api/study-revisions/:id", { preHandler: requireAuth }, async (req, reply) => {
    const revision = await prisma.studyRevision.findUnique({
      where: { id: Number(req.params.id) },
      include: { study: true, author: { select: { username: true } } },
    });
    if (!revision) return reply.code(404).send({ error: "no such revision" });
    if (revision.study.ownerId !== req.user!.id && !req.user!.isAdmin) return reply.code(403).send({ error: "not your study" });
    return { id: revision.id, title: revision.title, body: revision.body, label: revision.label, createdAt: revision.createdAt, author: revision.author };
  });

  app.post<{ Params: { id: string } }>("/api/study-revisions/:id/restore", { preHandler: requireAuth }, async (req, reply) => {
    const revision = await prisma.studyRevision.findUnique({ where: { id: Number(req.params.id) }, include: { study: true } });
    if (!revision) return reply.code(404).send({ error: "no such revision" });
    const study = revision.study;
    if (study.ownerId !== req.user!.id && !req.user!.isAdmin) return reply.code(403).send({ error: "not your study" });

    // Snapshot where things stand first, so a restore itself can be undone.
    // (Skipped automatically if the newest snapshot already matches.)
    await recordStudyRevision(prisma, study.id, { authorId: req.user!.id, title: study.title, body: study.body, label: "Before restore" });
    const updated = await prisma.study.update({ where: { id: study.id }, data: { title: revision.title, body: revision.body } });
    const when = revision.createdAt.toISOString().slice(0, 16).replace("T", " ");
    await recordStudyRevision(prisma, study.id, { authorId: req.user!.id, title: updated.title, body: updated.body, label: `Restored from ${when} UTC` });
    return updated;
  });

  app.delete<{ Params: { slug: string } }>("/api/studies/:slug", { preHandler: requireAuth }, async (req, reply) => {
    const study = await prisma.study.findUnique({ where: { slug: req.params.slug } });
    if (!study) return reply.code(404).send({ error: "no such study" });
    if (study.ownerId !== req.user!.id && !req.user!.isAdmin) return reply.code(403).send({ error: "not your study" });
    try {
      await deleteAllStudyFiles(filesFor(req), study.id); // before the study row goes, while we can still find its files
    } catch (err) {
      req.log.warn({ err, studyId: study.id }, "failed to delete a study's files");
    }
    await prisma.study.delete({ where: { id: study.id } });
    return reply.code(204).send();
  });

  // --- Annotations: author-only, endnote-style, numbered by position ---

  app.post<{ Params: { slug: string }; Body: { text: string } }>("/api/studies/:slug/annotations", { preHandler: requireAuth }, async (req, reply) => {
    const study = await prisma.study.findUnique({ where: { slug: req.params.slug }, include: { annotations: true } });
    if (!study) return reply.code(404).send({ error: "no such study" });
    if (study.ownerId !== req.user!.id && !req.user!.isAdmin) return reply.code(403).send({ error: "not your study" });
    const text = req.body?.text?.trim();
    if (!text) return reply.code(400).send({ error: "text is required" });
    const nextPosition = study.annotations.length + 1;
    const annotation = await prisma.studyAnnotation.create({ data: { studyId: study.id, position: nextPosition, text } });
    return reply.code(201).send(annotation);
  });

  app.patch<{ Params: { id: string }; Body: { text: string } }>("/api/study-annotations/:id", { preHandler: requireAuth }, async (req, reply) => {
    const annotation = await prisma.studyAnnotation.findUnique({ where: { id: Number(req.params.id) }, include: { study: true } });
    if (!annotation) return reply.code(404).send({ error: "no such annotation" });
    if (annotation.study.ownerId !== req.user!.id && !req.user!.isAdmin) return reply.code(403).send({ error: "not your study" });
    const text = req.body?.text?.trim();
    if (!text) return reply.code(400).send({ error: "text is required" });
    const updated = await prisma.studyAnnotation.update({ where: { id: annotation.id }, data: { text } });
    try {
      await releaseStudyFiles(filesFor(req), annotation.studyId, removedFileNames(annotation.text, text)); // e.g. the clip was edited out of the note
    } catch (err) {
      req.log.warn({ err, annotationId: annotation.id }, "note file cleanup failed");
    }
    return updated;
  });

  app.delete<{ Params: { id: string } }>("/api/study-annotations/:id", { preHandler: requireAuth }, async (req, reply) => {
    const annotation = await prisma.studyAnnotation.findUnique({ where: { id: Number(req.params.id) }, include: { study: true } });
    if (!annotation) return reply.code(404).send({ error: "no such annotation" });
    if (annotation.study.ownerId !== req.user!.id && !req.user!.isAdmin) return reply.code(403).send({ error: "not your study" });
    await prisma.studyAnnotation.delete({ where: { id: annotation.id } });
    try {
      // the note's spectrogram goes with it; its audio file stays if the text or another note still uses it
      await releaseStudyFiles(filesFor(req), annotation.studyId, uploadedFileNames(annotation.text));
    } catch (err) {
      req.log.warn({ err, annotationId: annotation.id }, "note file cleanup failed");
    }
    // Renumber the remaining annotations so positions stay contiguous
    // (1, 2, 3...) after a deletion in the middle, keeping the [n]
    // numbering the author sees consistent with what's actually there.
    const remaining = await prisma.studyAnnotation.findMany({ where: { studyId: annotation.studyId }, orderBy: { position: "asc" } });
    await prisma.$transaction(remaining.map((a, i) => prisma.studyAnnotation.update({ where: { id: a.id }, data: { position: i + 1 } })));
    return reply.code(204).send();
  });

  app.post<{ Params: { slug: string }; Body: { annotationIds: number[] } }>(
    "/api/studies/:slug/annotations/reorder",
    { preHandler: requireAuth },
    async (req, reply) => {
      const study = await prisma.study.findUnique({ where: { slug: req.params.slug }, include: { annotations: true } });
      if (!study) return reply.code(404).send({ error: "no such study" });
      if (study.ownerId !== req.user!.id && !req.user!.isAdmin) return reply.code(403).send({ error: "not your study" });
      const { annotationIds } = req.body ?? { annotationIds: [] };
      const ownIds = new Set(study.annotations.map((a) => a.id));
      if (annotationIds.length !== ownIds.size || !annotationIds.every((id) => ownIds.has(id))) {
        return reply.code(400).send({ error: "annotationIds must include exactly this study's annotations" });
      }
      await prisma.$transaction(annotationIds.map((id, i) => prisma.studyAnnotation.update({ where: { id }, data: { position: i + 1 } })));
      return reply.code(204).send();
    },
  );

  // --- Charts/data tables: author-only, positioned within the study ---

  const CSV_NAME = /\.(csv|tsv|txt)$/i;
  const CHART_FILE_MAX = 1_000_000; // bytes: a chart is not a database
  /** The current text of a study's data file (tabs become commas), or null if it isn't one or can't be read. */
  async function readChartFile(attachmentId: number, studyId: number): Promise<{ text: string; name: string } | null> {
    const att = await prisma.attachment.findUnique({ where: { id: attachmentId }, select: { filename: true, storagePath: true, studyId: true } });
    if (!att || att.studyId !== studyId || !CSV_NAME.test(att.filename) || !att.storagePath.startsWith("/uploads/")) return null;
    try {
      const file = path.join(UPLOADS_DIR, "messages", path.basename(att.storagePath));
      const info = await stat(file);
      if (!info.isFile() || info.size > CHART_FILE_MAX) return null;
      let text = (await readFile(file, "utf8")).replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
      if (att.filename.toLowerCase().endsWith(".tsv")) text = text.replace(/\t/g, ",");
      return text.trim() ? { text, name: att.filename } : null;
    } catch {
      return null;
    }
  }
  /** Validates a chosen source file: it must be a data file of this very study. Returns the id (or null to unlink). */
  async function chartSourceId(value: unknown, studyId: number): Promise<{ ok: true; id: number | null; text?: string } | { ok: false }> {
    if (value === null) return { ok: true, id: null };
    const id = Number(value);
    if (!Number.isInteger(id)) return { ok: false };
    const csv = await readChartFile(id, studyId);
    return csv ? { ok: true, id, text: csv.text } : { ok: false };
  }

  app.post<{ Params: { slug: string }; Body: { title: string; kind: "LINE" | "BAR" | "SCATTER" | "TABLE"; xLabel?: string; yLabel?: string; xLog?: boolean; yLog?: boolean; dataCsv: string; sourceFileId?: number | null } }>(
    "/api/studies/:slug/charts",
    { preHandler: requireAuth },
    async (req, reply) => {
      const study = await prisma.study.findUnique({ where: { slug: req.params.slug }, include: { charts: true } });
      if (!study) return reply.code(404).send({ error: "no such study" });
      if (study.ownerId !== req.user!.id && !req.user!.isAdmin) return reply.code(403).send({ error: "not your study" });
      const { title, kind, xLabel, yLabel, xLog, yLog, dataCsv, sourceFileId } = req.body ?? {};
      if (!title?.trim() || !dataCsv?.trim()) return reply.code(400).send({ error: "title and dataCsv are required" });
      const src: Awaited<ReturnType<typeof chartSourceId>> = sourceFileId === undefined ? { ok: true, id: null } : await chartSourceId(sourceFileId, study.id);
      if (!src.ok) return reply.code(400).send({ error: "that file can't feed a chart: it must be a CSV among this study's files" });
      const nextPosition = study.charts.length + 1;
      const chart = await prisma.studyChart.create({
        data: { studyId: study.id, position: nextPosition, title: title.trim(), kind: kind ?? "LINE", xLabel: xLabel?.trim() || null, yLabel: yLabel?.trim() || null, xLog: xLog === true, yLog: yLog === true, dataCsv: src.text ?? dataCsv, sourceFileId: src.id },
      });
      return reply.code(201).send(chart);
    },
  );

  app.patch<{ Params: { id: string }; Body: Partial<{ title: string; kind: "LINE" | "BAR" | "SCATTER" | "TABLE"; xLabel: string | null; yLabel: string | null; xLog: boolean; yLog: boolean; dataCsv: string; sourceFileId: number | null }> }>(
    "/api/study-charts/:id",
    { preHandler: requireAuth },
    async (req, reply) => {
      const chart = await prisma.studyChart.findUnique({ where: { id: Number(req.params.id) }, include: { study: true } });
      if (!chart) return reply.code(404).send({ error: "no such chart" });
      if (chart.study.ownerId !== req.user!.id && !req.user!.isAdmin) return reply.code(403).send({ error: "not your study" });
      // whitelist: the raw body could otherwise move a chart to another study (studyId) or change its position
      const { title, kind, xLabel, yLabel, xLog, yLog, dataCsv, sourceFileId } = req.body ?? {};
      const data: Record<string, unknown> = {};
      if (sourceFileId !== undefined) {
        const src = await chartSourceId(sourceFileId, chart.studyId);
        if (!src.ok) return reply.code(400).send({ error: "that file can't feed a chart: it must be a CSV among this study's files" });
        data.sourceFileId = src.id;
        if (src.text) data.dataCsv = src.text;
      }
      if (typeof title === "string" && title.trim()) data.title = title.trim();
      if (kind === "LINE" || kind === "BAR" || kind === "SCATTER" || kind === "TABLE") data.kind = kind;
      if (xLabel === null || typeof xLabel === "string") data.xLabel = xLabel?.trim() || null;
      if (yLabel === null || typeof yLabel === "string") data.yLabel = yLabel?.trim() || null;
      if (typeof xLog === "boolean") data.xLog = xLog;
      if (typeof yLog === "boolean") data.yLog = yLog;
      if (typeof dataCsv === "string" && dataCsv.trim() && !(typeof data.sourceFileId === "number")) data.dataCsv = dataCsv;
      return prisma.studyChart.update({ where: { id: chart.id }, data });
    },
  );

  app.delete<{ Params: { id: string } }>("/api/study-charts/:id", { preHandler: requireAuth }, async (req, reply) => {
    const chart = await prisma.studyChart.findUnique({ where: { id: Number(req.params.id) }, include: { study: true } });
    if (!chart) return reply.code(404).send({ error: "no such chart" });
    if (chart.study.ownerId !== req.user!.id && !req.user!.isAdmin) return reply.code(403).send({ error: "not your study" });
    await prisma.studyChart.delete({ where: { id: chart.id } });
    return reply.code(204).send();
  });

  app.post<{ Params: { slug: string }; Body: { chartIds: number[] } }>("/api/studies/:slug/charts/reorder", { preHandler: requireAuth }, async (req, reply) => {
    const study = await prisma.study.findUnique({ where: { slug: req.params.slug }, include: { charts: true } });
    if (!study) return reply.code(404).send({ error: "no such study" });
    if (study.ownerId !== req.user!.id && !req.user!.isAdmin) return reply.code(403).send({ error: "not your study" });
    const { chartIds } = req.body ?? { chartIds: [] };
    const ownIds = new Set(study.charts.map((c) => c.id));
    if (chartIds.length !== ownIds.size || !chartIds.every((id) => ownIds.has(id))) {
      return reply.code(400).send({ error: "chartIds must include exactly this study's charts" });
    }
    await prisma.$transaction(chartIds.map((id, i) => prisma.studyChart.update({ where: { id }, data: { position: i + 1 } })));
    return reply.code(204).send();
  });
}
