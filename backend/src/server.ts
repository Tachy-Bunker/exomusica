import { log } from "./lib/log.js";
import "dotenv/config";
import Fastify, { type FastifyRequest } from "fastify";

// Without this, an uncaught error in any fire-and-forget background task
// (a background email, a notification insert, anything not directly
// awaited in a request handler) crashes the entire process by Node's
// default behavior - taking down every other in-flight request with it.
// Individual background calls should still have their own .catch(), but
// this is the safety net for anything that doesn't.
process.on("unhandledRejection", (reason) => {
  log.error("Unhandled rejection (process kept alive):", reason);
});
process.on("uncaughtException", (err) => {
  log.error("Uncaught exception (process kept alive):", err);
});

import cors from "@fastify/cors";
import websocketPlugin from "@fastify/websocket";
import multipart from "@fastify/multipart";
import fastifyStatic from "@fastify/static";
import { uploadHeaders } from "./lib/uploadHeaders.js";
import { prisma } from "./lib/prisma.js";
import { scheduleTopicActivityDigest } from "./lib/topicActivityDigest.js";
import { readCookie, SESSION_COOKIE, refreshAllAccounts, sessionSecret } from "./lib/auth.js";
import { redactUrl } from "./lib/redact.js";
import { UPLOADS_DIR } from "./lib/storage.js";
import { authRoutes } from "./routes/auth.js";
import { joinRoutes } from "./routes/join.js";
import { homeRoutes } from "./routes/home.js";
import { homepageRoutes } from "./routes/homepage.js";
import { merchRoutes } from "./routes/merch.js";
import { conversationRoutes } from "./routes/conversations.js";
import { branchRoutes } from "./routes/branches.js";
import { channelRoutes } from "./routes/channels.js";
import { messageRoutes } from "./routes/messages.js";
import { anchorRoutes } from "./routes/anchors.js";
import { reactionRoutes } from "./routes/reactions.js";
import { bookmarkRoutes } from "./routes/bookmarks.js";
import { accountRoutes } from "./routes/account.js";
import { collaboratorRoutes } from "./routes/collaborators.js";
import { albumRoutes } from "./routes/albums.js";
import { backupImportRoutes } from "./routes/backupImport.js";
import { wikiRoutes } from "./routes/wiki.js";
import { blogRoutes } from "./routes/blog.js";
import { pmRoutes } from "./routes/pms.js";
import { emojiRoutes } from "./routes/emojis.js";
import { attachmentRoutes } from "./routes/attachments.js";
import { adminEmailRoutes } from "./routes/adminEmail.js";
import { auditLogRoutes } from "./routes/auditLog.js";
import { trashRoutes } from "./routes/trash.js";
import { upgradeRoutes } from "./routes/upgrades.js";
import { milestoneRoutes } from "./routes/milestones.js";
import { artifactRoutes } from "./routes/artifacts.js";
import { monthlyRoutes } from "./routes/monthly.js";
import { resurfaceRoutes } from "./routes/resurface.js";
import { spectralWallRoutes } from "./routes/spectralWall.js";
import { vaultRoutes } from "./routes/vault.js";
import { commonsPackRoutes } from "./routes/commonsPack.js";
import { collectiveJingleRoutes } from "./routes/collectiveJingle.js";
import { adminAttentionRoutes } from "./routes/adminAttention.js";
import { feedRoutes } from "./routes/feed.js";
import { capsuleRoutes } from "./routes/capsule.js";
import { radioRoutes } from "./routes/radio.js";
import { stormRoutes } from "./routes/storm.js";
import { jamRoutes } from "./routes/jam.js";
import { probeScanRoutes } from "./routes/probeScans.js";
import { fieldLogRoutes } from "./routes/fieldLog.js";
import { chartRoutes } from "./routes/chart.js";
import { backlinkRoutes } from "./routes/backlinks.js";
import { aboutRoutes } from "./routes/about.js";
import { mediaRoutes } from "./routes/media.js";
import { fontRoutes } from "./routes/fonts.js";
import { notificationSoundRoutes } from "./routes/notificationSounds.js";
import { notificationRoutes } from "./routes/notifications.js";
import { presenceRoutes } from "./routes/presence.js";
import { roomPresenceRoutes } from "./routes/roomPresence.js";
import { dialRoutes } from "./routes/dial.js";
import { linkPreviewRoutes } from "./routes/linkPreview.js";
import { guideAssetRoutes } from "./routes/guideAssets.js";
import { siteSettingsRoutes } from "./routes/siteSettings.js";
import { fxSettingsRoutes } from "./routes/fxSettings.js";
import { wsRoutes } from "./routes/ws.js";
import { discordImportRoutes } from "./routes/discordImport.js";
import { storageAdminRoutes } from "./routes/storageAdmin.js";
import { initDiscordBot } from "./lib/discordBot.js";
import { embedRoutes } from "./routes/embeds.js";
import { linkIconRoutes } from "./routes/linkIcons.js";
import { forumMapRoutes } from "./routes/forumMap.js";
import { communityMusicRoutes } from "./routes/communityMusic.js";
import { sampleBankAndChallengesRoutes } from "./routes/sampleBankAndChallenges.js";
import { questionsRoutes } from "./routes/questions.js";
import { studiesRoutes } from "./routes/studies.js";
import { logExportRoutes } from "./routes/logExport.js";
import { phenomenaRoutes } from "./routes/phenomena.js";
import { glossaryRoutes } from "./routes/glossary.js";
import { loreRoutes } from "./routes/lore.js";
import { roomDocRoutes } from "./routes/roomDoc.js";
import { mapOverrideRoutes } from "./routes/mapOverrides.js";
import { roomTextureRoutes } from "./routes/roomTextures.js";
import { calendarRoutes } from "./routes/calendars.js";
import { glanceRoutes } from "./routes/glance.js";
import { digestRoutes } from "./routes/digest.js";
import { welcomeRoutes } from "./routes/welcome.js";
import { adminAllTracksRoutes } from "./routes/adminAllTracks.js";
import { branchContributeRoutes } from "./routes/branchContribute.js";
import { contributorPointsRoutes } from "./routes/contributorPoints.js";
import { featuredRoutes } from "./routes/featured.js";
import { atlasRoutes } from "./routes/atlas.js";
import { rewardsRoutes } from "./routes/rewards.js";
import { hypothesesRoutes } from "./routes/hypotheses.js";
import { lettersRoutes } from "./routes/letters.js";
import { signalRoutes } from "./routes/signal.js";
import { trackCommentRoutes } from "./routes/trackComments.js";
import { outreachRoutes } from "./routes/outreach.js";

// Fastify's own default body limit is 1MB, applied before multipart even
// parses anything - this was the real ceiling blocking larger uploads
// (cover art, gallery images, message attachments), not anything in
// multipart's own config. Raised for the whole app, not just admin routes,
// since Fastify's bodyLimit isn't naturally scoped per-route by auth.
// Request logs keep the path but not the query's secret values (tokens, tickets), so nothing sensitive is written down.
const app = Fastify({
  logger: {
    level: process.env.LOG_LEVEL ?? "info",
    serializers: {
      req: (req: FastifyRequest) => ({ method: req.method, url: redactUrl(req.url), host: req.hostname, remoteAddress: req.ip, remotePort: req.socket?.remotePort }),
    },
  },
  bodyLimit: 105 * 1024 * 1024,
  ignoreTrailingSlash: true,
});

// JSON bodies stop at 4 MB. The 105 MB ceiling above stays for multipart uploads, which need it.
app.removeContentTypeParser("application/json");
app.addContentTypeParser("application/json", { parseAs: "string", bodyLimit: 4 * 1024 * 1024 }, (_req, body, done) => {
  if (body === "") {
    done(Object.assign(new Error("Body cannot be empty when content-type is set to 'application/json'"), { statusCode: 400 }), undefined);
    return;
  }
  try {
    done(null, JSON.parse(body as string));
  } catch (err) {
    done(Object.assign(err as Error, { statusCode: 400 }), undefined);
  }
});

// The session cookie becomes the Authorization header once, here, so every route reads the session the same way.
app.addHook("onRequest", async (req) => {
  if (req.headers.authorization) return;
  const token = readCookie(req, SESSION_COOKIE);
  if (token) req.headers.authorization = `Bearer ${token}`;
});

// Only the site itself may call the API from a page script. Requests with no Origin header (the site's own pages, tools) are not affected.
const ORIGINS = (process.env.CORS_ORIGINS ?? "https://exomusica.com").split(",").map((s) => s.trim()).filter(Boolean);
await app.register(cors, { origin: (origin: string | undefined, cb: (err: Error | null, allow: boolean) => void) => cb(null, !origin || ORIGINS.includes(origin)) });
await app.register(websocketPlugin);
await app.register(multipart);
await app.register(fastifyStatic, {
  root: UPLOADS_DIR,
  prefix: "/uploads/",
  // uploads are user-supplied and served from our own origin, so they must not be able to run as web pages
  setHeaders: (res, filePath) => {
    const target = res as unknown as { setHeader?: (n: string, v: string) => void; header?: (n: string, v: string) => void };
    for (const [name, value] of Object.entries(uploadHeaders(filePath))) (target.setHeader ?? target.header)!.call(target, name, value);
  },
});

app.get("/health", async (_req, reply) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    return { status: "ok" };
  } catch {
    return reply.code(503).send({ status: "database unreachable" });
  }
});

await app.register(authRoutes);
await app.register(joinRoutes);
await app.register(homeRoutes);
await app.register(homepageRoutes);
await app.register(merchRoutes);
await app.register(conversationRoutes);
await app.register(branchRoutes);
await app.register(channelRoutes);
await app.register(messageRoutes);
await app.register(anchorRoutes);
await app.register(reactionRoutes);
await app.register(bookmarkRoutes);
await app.register(accountRoutes);
await app.register(collaboratorRoutes);
await app.register(albumRoutes);
await app.register(backupImportRoutes);
await app.register(wikiRoutes);
await app.register(blogRoutes);
await app.register(pmRoutes);
await app.register(emojiRoutes);
await app.register(attachmentRoutes);
await app.register(adminEmailRoutes);
await app.register(auditLogRoutes);
await app.register(trashRoutes);
await app.register(upgradeRoutes);
await app.register(milestoneRoutes);
await app.register(artifactRoutes);
await app.register(monthlyRoutes);
await app.register(resurfaceRoutes);
await app.register(spectralWallRoutes);
await app.register(vaultRoutes);
await app.register(commonsPackRoutes);
await app.register(collectiveJingleRoutes);
await app.register(adminAttentionRoutes);
await app.register(feedRoutes);
await app.register(capsuleRoutes);
await app.register(radioRoutes);
await app.register(stormRoutes);
await app.register(jamRoutes);
await app.register(probeScanRoutes);
await app.register(fieldLogRoutes);
await app.register(chartRoutes);
await app.register(backlinkRoutes);
await app.register(aboutRoutes);
await app.register(mediaRoutes);
await app.register(fontRoutes);
await app.register(notificationSoundRoutes);
await app.register(notificationRoutes);
await app.register(presenceRoutes);
await app.register(roomPresenceRoutes);
await app.register(dialRoutes);
await app.register(linkPreviewRoutes);
await app.register(guideAssetRoutes);
await app.register(siteSettingsRoutes);
await app.register(fxSettingsRoutes);
await app.register(wsRoutes);
await app.register(discordImportRoutes);
await app.register(storageAdminRoutes);
await app.register(embedRoutes);
await app.register(linkIconRoutes);
await app.register(forumMapRoutes);
await app.register(communityMusicRoutes);
await app.register(sampleBankAndChallengesRoutes);
await app.register(questionsRoutes);
await app.register(studiesRoutes);
await app.register(logExportRoutes);
await app.register(phenomenaRoutes);
await app.register(glossaryRoutes);
await app.register(loreRoutes);
await app.register(roomDocRoutes);
await app.register(mapOverrideRoutes);
await app.register(roomTextureRoutes);
await app.register(calendarRoutes);
await app.register(glanceRoutes);
await app.register(digestRoutes);
await app.register(welcomeRoutes);
await app.register(adminAllTracksRoutes);
await app.register(branchContributeRoutes);
await app.register(contributorPointsRoutes);
await app.register(featuredRoutes);
await app.register(atlasRoutes);
await app.register(rewardsRoutes);
await app.register(hypothesesRoutes);
await app.register(lettersRoutes);
await app.register(signalRoutes);
await app.register(trackCommentRoutes);
await app.register(outreachRoutes);

// The account snapshot the token check reads (see lib/auth.ts). Loaded before the first request is served; a missing
// JWT_SECRET stops the server here rather than letting it run with a guessable secret.
sessionSecret();
await refreshAllAccounts();
setInterval(() => {
  refreshAllAccounts().catch((err) => app.log.error(err, "account snapshot refresh failed"));
}, 30_000).unref();

const port = Number(process.env.PORT ?? 3001);
scheduleTopicActivityDigest(app);
app.listen({ port, host: "0.0.0.0" }).catch((err) => {
  app.log.error(err);
  process.exit(1);
});

initDiscordBot().catch((err) => app.log.error(err, "Discord bridge failed to initialize"));
