import { isHexColor } from "../lib/branchIdentity.js";
import type { FastifyInstance } from "fastify";
import { prisma } from "../lib/prisma.js";
import { requireAdmin } from "../lib/auth.js";
import { saveSoundFile, saveSiteImage } from "../lib/storage.js";
import { verifySmtpConnection } from "../lib/mailer.js";
import { restartDiscordBotIfNeeded, getDiscordBridgeStatus, discordBotReady, fetchDiscordProfile } from "../lib/discordBot.js";

import { probeColorsProblem } from "../lib/probe.js";
import { Prisma } from "@prisma/client";
import { isJingleEvent, withJingle } from "../lib/jingles.js";
import { cleanReelLayout } from "../lib/reelLayout.js";

export async function siteSettingsRoutes(app: FastifyInstance): Promise<void> {
  app.get("/api/site-settings", async () => {
    const settings = await prisma.siteSettings.findUnique({
      where: { id: 1 },
      select: {
        id: true,
        defaultFontId: true,
        defaultFont: true,
        ambienceUrl: true,
        scanSfxUrl: true,
        defaultWikiPage: { select: { slug: true } },
        albumReleaseParent: { select: { slug: true } },
        donateNote: true,
        donateGoalLabel: true,
        donateGoalTarget: true,
        donateGoalRaised: true,
        donateGoalUnit: true,
        textColorPrimary: true,
        textColorSecondary: true,
        chatTitleColor: true,
        usernameColor: true,
        playHighlightColor: true,
        accentPrimaryColor: true,
        visorColor: true,
        probeColors: true,
        jingleUrls: true,
        visorMineColor: true,
        contentTextScaleDesktop: true,
        contentTextScaleMobile: true,
        caInitial: true,
        caBurst: true,
        moireImageUrl: true,
        moireOpacity: true,
        moireSize: true,
        moireOffsetMin: true,
        moireOffsetMax: true,
        moireOffsetSpeed: true,
        moireWaveform: true,
        moireRotationSpeed: true,
        smtpHost: true,
        smtpPort: true,
        smtpUser: true,
        smtpFrom: true,
        // smtpPassword and discordBotToken deliberately excluded - this is a
        // public, unauthenticated endpoint
        chatOpenSfxUrl: true,
        joinNotifyEmail: true,
        joinNotifyDiscordUsername: true,
        joinNotifyDiscordUserId: true,
        chatHudRevealRate: true,
        chatHudSfxUrl: true,
        chatSplashMessages: true,
        categoryOrder: true,
        linkClickSfxUrl: true,
        faviconUrl: true,
        ogHomepageTitle: true,
        ogHomepageDescription: true,
        ogHomepageImageUrl: true,
        ogBranchDefaultTitle: true,
        ogBranchDefaultDescription: true,
        ogBranchDefaultImageUrl: true,
        ogAlbumDefaultTitle: true,
        ogAlbumDefaultDescription: true,
        ogAlbumDefaultImageUrl: true,
        ogWikiDefaultTitle: true,
        ogWikiDefaultDescription: true,
        ogWikiDefaultImageUrl: true,
        ogNewsDefaultTitle: true,
        ogNewsDefaultDescription: true,
        ogNewsDefaultImageUrl: true,
        ogForumDefaultTitle: true,
        ogForumDefaultDescription: true,
        ogForumDefaultImageUrl: true,
        ogCollaboratorDefaultTitle: true,
        ogCollaboratorDefaultDescription: true,
        ogCollaboratorDefaultImageUrl: true,
        ogForumsIndexTitle: true,
        ogForumsIndexDescription: true,
        ogForumsIndexImageUrl: true,
        forumMapInitialX: true,
        forumMapInitialY: true,
        forumMapInitialZoom: true,
        forumMapNavSpeed: true,
        forumMapFireflySize: true,
        forumMapFireflySpeed: true,
        spotlightCommunityTrackId: true,
        cultActivitiesChannelId: true,
        soundbayOpenBranchSlug: true,
        bubbleChannelSlug: true,
        reelLayout: true,
      },
    });
    const out = (
      settings ?? {
        id: 1,
        defaultFontId: null,
        defaultFont: null,
        ambienceUrl: null,
        scanSfxUrl: null,
        defaultWikiPage: null,
        albumReleaseParent: null,
        textColorPrimary: null,
        textColorSecondary: null,
        chatTitleColor: null,
        usernameColor: null,
        playHighlightColor: null,
        accentPrimaryColor: null,
        contentTextScaleDesktop: 2.0,
        contentTextScaleMobile: 1.6,
        caInitial: 0.15,
        caBurst: 0.6,
        moireImageUrl: null,
        moireOpacity: 0.15,
        moireSize: 1,
        moireOffsetMin: 0,
        moireOffsetMax: 20,
        moireOffsetSpeed: 0.3,
        moireWaveform: "sine",
        moireRotationSpeed: 0.1,
        smtpHost: null,
        smtpPort: null,
        smtpUser: null,
        smtpFrom: null,
        chatOpenSfxUrl: null,
        joinNotifyEmail: null,
        joinNotifyDiscordUsername: null,
        joinNotifyDiscordUserId: null,
        chatHudRevealRate: 30,
        chatHudSfxUrl: null,
        chatSplashMessages: [],
        categoryOrder: [],
        linkClickSfxUrl: null,
        faviconUrl: null,
        ogHomepageTitle: null,
        ogHomepageDescription: null,
        ogHomepageImageUrl: null,
        ogBranchDefaultTitle: null,
        ogBranchDefaultDescription: null,
        ogBranchDefaultImageUrl: null,
        ogAlbumDefaultTitle: null,
        ogAlbumDefaultDescription: null,
        ogAlbumDefaultImageUrl: null,
        ogWikiDefaultTitle: null,
        ogWikiDefaultDescription: null,
        ogWikiDefaultImageUrl: null,
        ogNewsDefaultTitle: null,
        ogNewsDefaultDescription: null,
        ogNewsDefaultImageUrl: null,
        ogForumDefaultTitle: null,
        ogForumDefaultDescription: null,
        ogForumDefaultImageUrl: null,
        ogCollaboratorDefaultTitle: null,
        ogCollaboratorDefaultDescription: null,
        ogCollaboratorDefaultImageUrl: null,
        ogForumsIndexTitle: null,
        ogForumsIndexDescription: null,
        ogForumsIndexImageUrl: null,
        forumMapInitialX: 0,
        forumMapInitialY: 0,
        forumMapInitialZoom: 1,
        forumMapNavSpeed: 1,
        forumMapFireflySize: 1,
        forumMapFireflySpeed: 1,
        spotlightCommunityTrackId: null,
        cultActivitiesChannelId: null,
        soundbayOpenBranchSlug: null,
        bubbleChannelSlug: null,
        reelLayout: null,
      }
    );
    // the chat bubble's room, by its address and name (null while none is chosen)
    const bubble = out.bubbleChannelSlug ? await prisma.forumChannel.findUnique({ where: { slug: out.bubbleChannelSlug }, select: { slug: true, name: true } }) : null;
    return { ...out, bubbleChannel: bubble };
  });

  // Admin-only view - includes whether a password is set (as a boolean,
  // never the value itself) so the form can show "configured" without
  // ever round-tripping the actual secret back to the browser.
  // Ghost accounts that came from Discord: each one's Discord name, picture and bio (when Discord shares one). A batch of up to 100 per press,
  // from the account after afterId, so the page presses again until done is true. The user id stays the same: messages still link to it.
  app.post<{ Body: { afterId?: number; limit?: number } }>("/api/admin/discord-bridge/import-profiles", { preHandler: requireAdmin }, async (req, reply) => {
    if (!discordBotReady()) return reply.code(409).send({ error: "The Discord bot is not connected. Set its token and save the bridge first." });
    const afterId = Math.max(0, Math.floor(Number(req.body?.afterId) || 0));
    const limit = Math.max(1, Math.min(100, Math.floor(Number(req.body?.limit) || 100)));
    const rows = await prisma.user.findMany({ where: { isGhost: true, discordId: { not: null }, id: { gt: afterId } }, select: { id: true, discordId: true }, orderBy: { id: "asc" }, take: limit });
    let updated = 0;
    let skipped = 0;
    for (const r of rows) {
      try {
        const p = await fetchDiscordProfile(r.discordId as string);
        const avatarUrl = p.avatarPng ? (await saveSiteImage(`discord-${r.discordId}.png`, "image/png", p.avatarPng, "avatars")).url : null;
        await prisma.user.update({ where: { id: r.id }, data: { discordUsername: p.username, ...(avatarUrl ? { avatarUrl } : {}), ...(p.bio ? { bio: p.bio } : {}) } });
        updated++;
      } catch {
        skipped++; // an account Discord no longer knows (or a picture that would not save): left as it is
      }
      await new Promise((resolve) => setTimeout(resolve, 300)); // gentle on Discord's rate limit
    }
    return { updated, skipped, nextAfterId: rows.length ? rows[rows.length - 1].id : afterId, done: rows.length < limit };
  });

  app.get("/api/admin/discord-bridge/status", { preHandler: requireAdmin }, async () => {
    const settings = await prisma.siteSettings.findUnique({ where: { id: 1 } });
    return {
      discordBotTokenSet: !!settings?.discordBotToken,
      discordAnnounceChannelId: settings?.discordAnnounceChannelId ?? null,
      discordPresenceChannelId: settings?.discordPresenceChannelId ?? null,
      discordAnnounceEvents: settings?.discordAnnounceEvents ?? [],
      ...getDiscordBridgeStatus(),
    };
  });

  app.get("/api/admin/site-settings/smtp", { preHandler: requireAdmin }, async () => {
    const settings = await prisma.siteSettings.findUnique({ where: { id: 1 } });
    return {
      smtpHost: settings?.smtpHost ?? null,
      smtpPort: settings?.smtpPort ?? null,
      smtpUser: settings?.smtpUser ?? null,
      smtpFrom: settings?.smtpFrom ?? null,
      smtpFromName: settings?.smtpFromName ?? null,
      smtpPasswordSet: !!settings?.smtpPassword,
    };
  });

  app.put<{
    Body: { smtpHost: string | null; smtpPort: number | null; smtpUser: string | null; smtpPassword?: string; smtpFrom: string | null; smtpFromName: string | null };
  }>("/api/admin/site-settings/smtp", { preHandler: requireAdmin }, async (req) => {
    const data: Record<string, unknown> = {
      smtpHost: req.body.smtpHost,
      smtpPort: req.body.smtpPort,
      smtpUser: req.body.smtpUser,
      smtpFrom: req.body.smtpFrom,
      smtpFromName: req.body.smtpFromName,
    };
    // Only overwrite the password if a new one was actually typed - an
    // empty field means "leave the existing one alone", not "clear it".
    if (req.body.smtpPassword) data.smtpPassword = req.body.smtpPassword;
    await prisma.siteSettings.upsert({ where: { id: 1 }, create: { id: 1, ...data }, update: data });
    if ("discordBotToken" in data) void restartDiscordBotIfNeeded();
    return { status: "ok" };
  });

  app.post("/api/admin/site-settings/smtp/test", { preHandler: requireAdmin }, async (_req, reply) => {
    try {
      await verifySmtpConnection();
      return { ok: true };
    } catch (err) {
      return reply.code(400).send({ ok: false, error: err instanceof Error ? err.message : "connection failed" });
    }
  });

  app.patch<{
    Body: Partial<{
      defaultFontId: number | null;
      defaultWikiPageId: number | null;
      donateNote: string | null;
      donateGoalLabel: string | null;
      donateGoalTarget: number | null;
      donateGoalRaised: number | null;
      donateGoalUnit: string | null;
      textColorPrimary: string | null;
      textColorSecondary: string | null;
      chatTitleColor: string | null;
      usernameColor: string | null;
      playHighlightColor: string | null;
      accentPrimaryColor: string | null;
      visorColor: string | null;
      probeColors: unknown;
      visorMineColor: string | null;
      contentTextScaleDesktop: number;
      contentTextScaleMobile: number;
      caInitial: number;
      caBurst: number;
      moireOpacity: number;
      moireSize: number;
      moireOffsetMin: number;
      moireOffsetMax: number;
      moireOffsetSpeed: number;
      moireWaveform: string;
      moireRotationSpeed: number;
      joinNotifyEmail: string | null;
      joinNotifyDiscordUsername: string | null;
      joinNotifyDiscordUserId: string | null;
      chatHudRevealRate: number;
      chatSplashMessages: string[];
      categoryOrder: string[];
      discordBotToken: string | null;
      discordAnnounceChannelId: string | null;
      discordPresenceChannelId: string | null;
      discordAnnounceEvents: string[];
      ogHomepageTitle: string | null;
      ogHomepageDescription: string | null;
      ogBranchDefaultTitle: string | null;
      ogBranchDefaultDescription: string | null;
      ogAlbumDefaultTitle: string | null;
      ogAlbumDefaultDescription: string | null;
      ogWikiDefaultTitle: string | null;
      ogWikiDefaultDescription: string | null;
      ogNewsDefaultTitle: string | null;
      ogNewsDefaultDescription: string | null;
      ogForumDefaultTitle: string | null;
      ogCollaboratorDefaultTitle: string | null;
      ogCollaboratorDefaultDescription: string | null;
      ogCollaboratorDefaultImageUrl: string | null;
      ogForumsIndexTitle: string | null;
      ogForumsIndexDescription: string | null;
      ogForumsIndexImageUrl: string | null;
      ogForumDefaultDescription: string | null;
      forumMapInitialX: number;
      forumMapInitialY: number;
      forumMapInitialZoom: number;
      forumMapNavSpeed: number;
      forumMapFireflySize: number;
      forumMapFireflySpeed: number;
      spotlightCommunityTrackId: number | null;
      cultActivitiesChannelId: number | null;
      albumReleaseParentId: number | null;
      soundbayOpenBranchSlug: string | null;
      bubbleChannelSlug: string | null;
      reelLayout: { columns: number; assign: Record<string, number> } | null;
    }>;
  }>("/api/admin/site-settings", { preHandler: requireAdmin }, async (req, reply) => {
    const data: Record<string, unknown> = {};
    const body = req.body ?? {};
    if (body.soundbayOpenBranchSlug !== undefined && body.soundbayOpenBranchSlug !== null) {
      const slug = String(body.soundbayOpenBranchSlug).trim();
      if (slug && !(await prisma.branch.findUnique({ where: { slug }, select: { id: true } }))) {
        return reply.code(400).send({ error: "no branch has that slug" });
      }
      body.soundbayOpenBranchSlug = slug || null;
    }
    if (body.bubbleChannelSlug !== undefined && body.bubbleChannelSlug !== null) {
      const slug = String(body.bubbleChannelSlug).trim();
      if (slug && !(await prisma.forumChannel.findUnique({ where: { slug }, select: { id: true } }))) {
        return reply.code(400).send({ error: "no chat has that address" });
      }
      body.bubbleChannelSlug = slug || null;
    }
    if (body.reelLayout !== undefined && body.reelLayout !== null) {
      const layout = cleanReelLayout(body.reelLayout);
      if (!layout) return reply.code(400).send({ error: "The tree needs 2 or 3 columns, and each category goes into one of them." });
      body.reelLayout = layout;
    }
    if (body.usernameColor !== undefined && body.usernameColor !== null && !isHexColor(body.usernameColor)) {
      return reply.code(400).send({ error: "usernameColor must be a colour like #e8b86f" });
    }
    if (body.playHighlightColor !== undefined && body.playHighlightColor !== null && body.playHighlightColor !== "off" && !isHexColor(body.playHighlightColor)) {
      return reply.code(400).send({ error: "playHighlightColor must be a colour like #8fd8ff, or off" });
    }
    if (body.probeColors !== undefined) {
      const bad = probeColorsProblem(body.probeColors);
      if (bad) return reply.code(400).send({ error: bad });
    }
    for (const k of ["visorColor", "visorMineColor"] as const) {
      if (body[k] !== undefined && body[k] !== null && !isHexColor(body[k])) return reply.code(400).send({ error: `${k} must be a colour like #5ef2d0` });
    }
    for (const key of [
      "donateNote", "donateGoalLabel", "donateGoalTarget", "donateGoalRaised", "donateGoalUnit",
      "visorColor",
      "visorMineColor",
      "probeColors",
      "defaultFontId",
      "defaultWikiPageId",
      "albumReleaseParentId",
      "textColorPrimary",
      "textColorSecondary",
      "chatTitleColor",
      "usernameColor",
      "playHighlightColor",
      "accentPrimaryColor",
      "contentTextScaleDesktop",
      "contentTextScaleMobile",
      "caInitial",
      "caBurst",
      "moireOpacity",
      "moireSize",
      "moireOffsetMin",
      "moireOffsetMax",
      "moireOffsetSpeed",
      "moireWaveform",
      "moireRotationSpeed",
      "joinNotifyEmail",
      "joinNotifyDiscordUsername",
      "joinNotifyDiscordUserId",
      "chatHudRevealRate",
      "chatSplashMessages",
      "categoryOrder",
      "discordBotToken",
      "discordAnnounceChannelId",
      "discordPresenceChannelId",
      "discordAnnounceEvents",
      "ogHomepageTitle",
      "ogHomepageDescription",
      "ogBranchDefaultTitle",
      "ogBranchDefaultDescription",
      "ogAlbumDefaultTitle",
      "ogAlbumDefaultDescription",
      "ogWikiDefaultTitle",
      "ogWikiDefaultDescription",
      "ogNewsDefaultTitle",
      "ogNewsDefaultDescription",
      "ogForumDefaultTitle",
      "ogForumDefaultDescription",
      "forumMapInitialX",
      "forumMapInitialY",
      "forumMapInitialZoom",
      "forumMapNavSpeed",
      "forumMapFireflySize",
      "forumMapFireflySpeed",
      "spotlightCommunityTrackId",
      "cultActivitiesChannelId",
      "soundbayOpenBranchSlug",
      "bubbleChannelSlug",
      "reelLayout",
    ] as const) {
      if (key in body) data[key] = (key === "probeColors" || key === "reelLayout") && body[key] === null ? Prisma.DbNull : body[key]; // a Json column is cleared with DbNull, not a bare null
    }
    if ("albumReleaseParentId" in data) {
      // Existing album release pages move under the new parent (or out of any, when it is cleared). A release page can't be its own parent.
      const releasePageIds = (await prisma.album.findMany({ where: { releasePageId: { not: null } }, select: { releasePageId: true } })).map((a) => a.releasePageId as number);
      const parentId = (data.albumReleaseParentId as number | null) ?? null;
      if (parentId !== null && releasePageIds.includes(parentId)) return reply.code(400).send({ error: "an album release page can't be the parent of album releases" });
      if (releasePageIds.length) await prisma.wikiPage.updateMany({ where: { id: { in: releasePageIds } }, data: { parentId } });
    }
    return prisma.siteSettings.upsert({ where: { id: 1 }, create: { id: 1, ...data }, update: data });
  });

  app.post("/api/admin/site-settings/ambience", { preHandler: requireAdmin }, async (req, reply) => {
    const file = await req.file();
    if (!file) return reply.code(400).send({ error: "no file uploaded" });
    const buffer = await file.toBuffer();
    try {
      const { url } = await saveSoundFile(file.filename, file.mimetype, buffer);
      const settings = await prisma.siteSettings.upsert({
        where: { id: 1 },
        create: { id: 1, ambienceUrl: url },
        update: { ambienceUrl: url },
      });
      return { ambienceUrl: settings.ambienceUrl };
    } catch (err) {
      return reply.code(400).send({ error: err instanceof Error ? err.message : "upload failed" });
    }
  });

  app.delete("/api/admin/site-settings/ambience", { preHandler: requireAdmin }, async () => {
    await prisma.siteSettings.upsert({
      where: { id: 1 },
      create: { id: 1, ambienceUrl: null },
      update: { ambienceUrl: null },
    });
    return { status: "ok" };
  });

  // Pickup sounds: one uploaded file per event. The files are the admin's own; nothing is synthesised.
  app.post<{ Params: { event: string } }>("/api/admin/site-settings/jingle/:event", { preHandler: requireAdmin }, async (req, reply) => {
    if (!isJingleEvent(req.params.event)) return reply.code(400).send({ error: "unknown event" });
    const file = await req.file();
    if (!file) return reply.code(400).send({ error: "no file uploaded" });
    const buffer = await file.toBuffer();
    try {
      const { url } = await saveSoundFile(file.filename, file.mimetype, buffer);
      const cur = await prisma.siteSettings.findUnique({ where: { id: 1 }, select: { jingleUrls: true } });
      const next = withJingle(cur?.jingleUrls, req.params.event, url);
      await prisma.siteSettings.upsert({ where: { id: 1 }, create: { id: 1, jingleUrls: next ?? Prisma.DbNull }, update: { jingleUrls: next ?? Prisma.DbNull } });
      return { jingleUrls: next };
    } catch (err) {
      return reply.code(400).send({ error: err instanceof Error ? err.message : "upload failed" });
    }
  });

  app.delete<{ Params: { event: string } }>("/api/admin/site-settings/jingle/:event", { preHandler: requireAdmin }, async (req, reply) => {
    if (!isJingleEvent(req.params.event)) return reply.code(400).send({ error: "unknown event" });
    const cur = await prisma.siteSettings.findUnique({ where: { id: 1 }, select: { jingleUrls: true } });
    const next = withJingle(cur?.jingleUrls, req.params.event, null);
    await prisma.siteSettings.upsert({ where: { id: 1 }, create: { id: 1, jingleUrls: next ?? Prisma.DbNull }, update: { jingleUrls: next ?? Prisma.DbNull } });
    return { jingleUrls: next };
  });

  app.post("/api/admin/site-settings/scan-sfx", { preHandler: requireAdmin }, async (req, reply) => {
    const file = await req.file();
    if (!file) return reply.code(400).send({ error: "no file uploaded" });
    const buffer = await file.toBuffer();
    try {
      const { url } = await saveSoundFile(file.filename, file.mimetype, buffer);
      const settings = await prisma.siteSettings.upsert({
        where: { id: 1 },
        create: { id: 1, scanSfxUrl: url },
        update: { scanSfxUrl: url },
      });
      return { scanSfxUrl: settings.scanSfxUrl };
    } catch (err) {
      return reply.code(400).send({ error: err instanceof Error ? err.message : "upload failed" });
    }
  });

  app.delete("/api/admin/site-settings/scan-sfx", { preHandler: requireAdmin }, async () => {
    await prisma.siteSettings.upsert({
      where: { id: 1 },
      create: { id: 1, scanSfxUrl: null },
      update: { scanSfxUrl: null },
    });
    return { status: "ok" };
  });

  const OG_IMAGE_FIELDS = [
    "faviconUrl",
    "ogHomepageImageUrl",
    "ogBranchDefaultImageUrl",
    "ogAlbumDefaultImageUrl",
    "ogWikiDefaultImageUrl",
    "ogNewsDefaultImageUrl",
    "ogForumDefaultImageUrl",
    "ogCollaboratorDefaultTitle",
    "ogCollaboratorDefaultDescription",
    "ogCollaboratorDefaultImageUrl",
    "ogForumsIndexTitle",
    "ogForumsIndexDescription",
    "ogForumsIndexImageUrl",
  ] as const;

  app.post<{ Params: { field: string } }>("/api/admin/site-settings/og-image/:field", { preHandler: requireAdmin }, async (req, reply) => {
    const field = req.params.field as (typeof OG_IMAGE_FIELDS)[number];
    if (!OG_IMAGE_FIELDS.includes(field)) return reply.code(400).send({ error: "unknown field" });
    const file = await req.file();
    if (!file) return reply.code(400).send({ error: "no file uploaded" });
    const buffer = await file.toBuffer();
    try {
      const { url } = await saveSiteImage(file.filename, file.mimetype, buffer, "og-images");
      const settings = await prisma.siteSettings.upsert({ where: { id: 1 }, create: { id: 1, [field]: url }, update: { [field]: url } });
      return { [field]: settings[field] };
    } catch (err) {
      return reply.code(400).send({ error: err instanceof Error ? err.message : "upload failed" });
    }
  });

  app.post("/api/admin/site-settings/moire-image", { preHandler: requireAdmin }, async (req, reply) => {
    const file = await req.file();
    if (!file) return reply.code(400).send({ error: "no file uploaded" });
    if (!["image/png", "image/svg+xml"].includes(file.mimetype)) return reply.code(400).send({ error: "PNG or SVG only" });
    const buffer = await file.toBuffer();
    try {
      const { url } = await saveSiteImage(file.filename, file.mimetype, buffer, "moire");
      const settings = await prisma.siteSettings.upsert({
        where: { id: 1 },
        create: { id: 1, moireImageUrl: url },
        update: { moireImageUrl: url },
      });
      return { moireImageUrl: settings.moireImageUrl };
    } catch (err) {
      return reply.code(400).send({ error: err instanceof Error ? err.message : "upload failed" });
    }
  });

  app.delete("/api/admin/site-settings/moire-image", { preHandler: requireAdmin }, async () => {
    await prisma.siteSettings.upsert({
      where: { id: 1 },
      create: { id: 1, moireImageUrl: null },
      update: { moireImageUrl: null },
    });
    return { status: "ok" };
  });

  app.post("/api/admin/site-settings/chat-open-sfx", { preHandler: requireAdmin }, async (req, reply) => {
    const file = await req.file();
    if (!file) return reply.code(400).send({ error: "no file uploaded" });
    const buffer = await file.toBuffer();
    try {
      const { url } = await saveSoundFile(file.filename, file.mimetype, buffer);
      const settings = await prisma.siteSettings.upsert({
        where: { id: 1 },
        create: { id: 1, chatOpenSfxUrl: url },
        update: { chatOpenSfxUrl: url },
      });
      return { chatOpenSfxUrl: settings.chatOpenSfxUrl };
    } catch (err) {
      return reply.code(400).send({ error: err instanceof Error ? err.message : "upload failed" });
    }
  });

  app.delete("/api/admin/site-settings/chat-open-sfx", { preHandler: requireAdmin }, async () => {
    await prisma.siteSettings.upsert({
      where: { id: 1 },
      create: { id: 1, chatOpenSfxUrl: null },
      update: { chatOpenSfxUrl: null },
    });
    return { status: "ok" };
  });

  app.post("/api/admin/site-settings/chat-hud-sfx", { preHandler: requireAdmin }, async (req, reply) => {
    const file = await req.file();
    if (!file) return reply.code(400).send({ error: "no file uploaded" });
    const buffer = await file.toBuffer();
    try {
      const { url } = await saveSoundFile(file.filename, file.mimetype, buffer);
      const settings = await prisma.siteSettings.upsert({
        where: { id: 1 },
        create: { id: 1, chatHudSfxUrl: url },
        update: { chatHudSfxUrl: url },
      });
      return { chatHudSfxUrl: settings.chatHudSfxUrl };
    } catch (err) {
      return reply.code(400).send({ error: err instanceof Error ? err.message : "upload failed" });
    }
  });

  app.delete("/api/admin/site-settings/chat-hud-sfx", { preHandler: requireAdmin }, async () => {
    await prisma.siteSettings.upsert({
      where: { id: 1 },
      create: { id: 1, chatHudSfxUrl: null },
      update: { chatHudSfxUrl: null },
    });
    return { status: "ok" };
  });

  app.post("/api/admin/site-settings/link-click-sfx", { preHandler: requireAdmin }, async (req, reply) => {
    const file = await req.file();
    if (!file) return reply.code(400).send({ error: "no file uploaded" });
    const buffer = await file.toBuffer();
    try {
      const { url } = await saveSoundFile(file.filename, file.mimetype, buffer);
      const settings = await prisma.siteSettings.upsert({
        where: { id: 1 },
        create: { id: 1, linkClickSfxUrl: url },
        update: { linkClickSfxUrl: url },
      });
      return { linkClickSfxUrl: settings.linkClickSfxUrl };
    } catch (err) {
      return reply.code(400).send({ error: err instanceof Error ? err.message : "upload failed" });
    }
  });

  app.delete("/api/admin/site-settings/link-click-sfx", { preHandler: requireAdmin }, async () => {
    await prisma.siteSettings.upsert({
      where: { id: 1 },
      create: { id: 1, linkClickSfxUrl: null },
      update: { linkClickSfxUrl: null },
    });
    return { status: "ok" };
  });
}
