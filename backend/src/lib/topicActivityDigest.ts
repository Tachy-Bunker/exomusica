import type { FastifyInstance } from "fastify";
import { sendTemplatedMail } from "./emailTemplates.js";
import { zonedToUtc } from "./outreachPlus.js";
import { prisma } from "./prisma.js";
import { PUBLIC_CHANNEL_FILTER, plainExcerpt } from "./publicChannels.js";

const TIME_ZONE = "Europe/Paris";
const SEND_TIME = "09:00";
const localDate = new Intl.DateTimeFormat("sv-SE", { timeZone: TIME_ZONE, dateStyle: "short" });
const DAY_MS = 86_400_000;

function dateOffset(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

export function nextTopicActivityWindow(now: Date): { since: Date; until: Date } {
  const today = localDate.format(now);
  const todayCutoff = zonedToUtc(today, SEND_TIME, TIME_ZONE)!;
  const sendDate = now < todayCutoff ? today : dateOffset(today, 1);
  return {
    since: zonedToUtc(dateOffset(sendDate, -1), SEND_TIME, TIME_ZONE)!,
    until: zonedToUtc(sendDate, SEND_TIME, TIME_ZONE)!,
  };
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

function messageUrl(slug: string, id: number, postedAt: Date): string {
  const day = postedAt.toISOString().slice(0, 10);
  return `https://exomusica.com/topic/${encodeURIComponent(slug)}?day=${day}#m-${id}`;
}

async function sendTopicActivityDigest(app: FastifyInstance, since: Date, until: Date): Promise<void> {
  // The live emails were triggered by posts made on the site. Exclude Discord imports,
  // deleted posts, and hidden branches when building the digest.
  const messages = await prisma.message.findMany({
    where: { createdAt: { gte: since, lt: until }, isDeleted: false, importedFrom: null, channel: PUBLIC_CHANNEL_FILTER },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select: {
      id: true, channelId: true, authorId: true, createdAt: true, contentRaw: true,
      author: { select: { username: true } },
      channel: { select: { slug: true, name: true } },
    },
  });
  if (messages.length === 0) return;

  const byChannel = new Map<number, typeof messages>();
  for (const message of messages) {
    const channelMessages = byChannel.get(message.channelId) ?? [];
    channelMessages.push(message);
    byChannel.set(message.channelId, channelMessages);
  }

  const matchingFollow = { notifyOnReply: true, channelId: { in: [...byChannel.keys()] } };
  const eligible = {
    isGhost: false,
    notifyFollowedReplies: true,
    email: { not: null },
    OR: [{ lastTopicActivityDigestAt: null }, { lastTopicActivityDigestAt: { lt: until } }],
  };
  const users = await prisma.user.findMany({
    where: { ...eligible, followedChannels: { some: matchingFollow } },
    select: {
      id: true, username: true, email: true,
      followedChannels: { where: matchingFollow, select: { channelId: true, createdAt: true } },
    },
  });

  for (const user of users) {
    if (!user.email) continue;

    const lines: string[] = [];
    let latest: (typeof messages)[number] | undefined;
    for (const follow of user.followedChannels) {
      const posts = byChannel.get(follow.channelId)?.filter((m) => m.authorId !== user.id && m.createdAt >= follow.createdAt);
      if (!posts?.length) continue;

      const newest = posts[0];
      const { name, slug } = newest.channel;
      lines.push(`<li><a href="${messageUrl(slug, newest.id, newest.createdAt)}">${escapeHtml(name)}</a> — ${posts.length} new ${posts.length === 1 ? "message" : "messages"}</li>`);
      if (!latest || newest.createdAt > latest.createdAt) latest = newest;
    }
    if (!latest) continue;

    // Claim before sending so a restart or another backend cannot send it twice.
    const claim = await prisma.user.updateMany({
      where: { ...eligible, id: user.id, email: user.email },
      data: { lastTopicActivityDigestAt: until },
    });
    if (claim.count === 0) continue;

    await sendTemplatedMail("TOPIC_REPLY", user.email, escapeHtml(user.username), {
      date: localDate.format(until),
      summary: `<ul>${lines.join("\n")}</ul>`,
      channelName: escapeHtml(latest.channel.name),
      authorUsername: escapeHtml(latest.author.username),
      messageExcerpt: escapeHtml(plainExcerpt(latest.contentRaw, 200)),
      messageUrl: messageUrl(latest.channel.slug, latest.id, latest.createdAt),
    }).catch((err) => app.log.error(err, "New Activity digest email failed"));
  }
}

export function scheduleTopicActivityDigest(app: FastifyInstance): void {
  let timer: NodeJS.Timeout;

  function schedule(now: Date): void {
    const { since, until } = nextTopicActivityWindow(now);
    timer = setTimeout(() => {
      schedule(new Date(Math.max(Date.now(), until.getTime())));
      void sendTopicActivityDigest(app, since, until).catch((err) => app.log.error(err, "New Activity digest failed"));
    }, until.getTime() - now.getTime()).unref();
  }

  app.addHook("onReady", async () => { schedule(new Date()); });
  app.addHook("onClose", async () => { clearTimeout(timer); });
}
