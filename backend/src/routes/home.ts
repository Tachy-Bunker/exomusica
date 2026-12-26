import type { FastifyInstance } from "fastify";
import { prisma } from "../lib/prisma.js";
import { PUBLIC_CHANNEL_FILTER, isPublicChannel, plainExcerpt, attachmentOnlyLabel } from "../lib/publicChannels.js";
import { fillTokens, hasTokens } from "../lib/newsTokens.js";
import { getTokenStats } from "../lib/milestones.js";
import { mergeActivity, onePerChannel, studyLabel, lastActiveAt, releaseFormat, type ActivityItem } from "../lib/homeFeed.js";
import { coverOf } from "../lib/albumArt.js";

const CACHE_MS = 30_000;
const NOT_HIDDEN = { visibility: { not: "HIDDEN" as const } };

// The Releases block shows only official branch albums for now. Member releases and community playlists are hidden there
// (set this to true to bring them back; the admin's picks keep their order either way).
const SHOW_COMMUNITY_RELEASES = false;

/** The Releases the admin picked for the homepage (HomeRelease rows), in their order. Albums are branch albums, member releases and community playlists. */
async function pinnedReleases(): Promise<ActivityItem[]> {
  const picked = await prisma.homeRelease.findMany({ orderBy: { position: "asc" }, take: 24 });
  const rows = picked.filter((r) => SHOW_COMMUNITY_RELEASES || r.kind === "album");
  if (rows.length === 0) return [];
  const ids = (kind: string) => rows.filter((r) => r.kind === kind).map((r) => r.refId);
  const [albumRows, memberRows, playlistRows] = await Promise.all([
    prisma.album.findMany({ where: { id: { in: ids("album") } }, select: { id: true, slug: true, title: true, coverArtUrl: true, branch: { select: { name: true } }, _count: { select: { tracks: true } } } }),
    prisma.communityAlbum.findMany({ where: { id: { in: ids("member") } }, select: { id: true, slug: true, title: true, coverArtUrl: true, owner: { select: { username: true } }, _count: { select: { tracks: true } } } }),
    prisma.playlist.findMany({ where: { id: { in: ids("playlist") } }, select: { id: true, slug: true, title: true, previewImageUrl: true, owner: { select: { username: true } } } }),
  ]);
  const byKey = new Map<string, ActivityItem>();
  for (const a of albumRows) byKey.set(`album:${a.id}`, { kind: "album", label: "Album", title: a.title, by: null, text: "", detail: a.branch.name, href: `/album/${a.slug}`, at: 0, image: coverOf(a), format: releaseFormat(a._count.tracks) });
  for (const a of memberRows) byKey.set(`member:${a.id}`, { kind: "album", label: "Member release", title: a.title, by: a.owner.username, text: "", detail: "", href: `/community-album/${a.slug}`, at: 0, image: a.coverArtUrl, format: releaseFormat(a._count.tracks) });
  for (const p of playlistRows) byKey.set(`playlist:${p.id}`, { kind: "mix", label: "Community playlist", title: p.title, by: p.owner.username, text: "", detail: "", href: `/playlist/${p.slug}`, at: 0, image: p.previewImageUrl, format: "Mix" });
  return rows.map((r) => byKey.get(`${r.kind}:${r.refId}`)).filter((x): x is ActivityItem => !!x);
}

async function buildHome() {
  const [branchRows, recentMessages, albums, studies, post, openCalls, newMembers, members, tracks, studyCount, albumTracks, memberReleases, playlists, eventRows, crewRows] = await Promise.all([
    prisma.branch.findMany({
      where: NOT_HIDDEN,
      select: {
        id: true, slug: true, name: true, description: true, longDescription: true, coverArtUrl: true, posX: true, posY: true, visibility: true, isAnchor: true, mapEdgeStyle: true,
        identityColor: true, identityGlyph: true, identityImageUrl: true, identitySecondaryImageUrl: true, identityBgOpacity: true,
        parent: { select: { slug: true } },
        channel: { select: { id: true, slug: true } },
        albums: { select: { createdAt: true }, orderBy: { createdAt: "desc" }, take: 1 },
        _count: { select: { albums: true } },
        studies: { select: { slug: true, title: true, status: true }, orderBy: { updatedAt: "desc" }, take: 4 },
      },
    }),
    prisma.message.findMany({
      where: { isDeleted: false, channel: PUBLIC_CHANNEL_FILTER },
      orderBy: { createdAt: "desc" },
      take: 40,
      select: {
        contentRaw: true, createdAt: true,
        author: { select: { username: true } },
        channel: { select: { slug: true, name: true, branchId: true, branch: { select: { visibility: true, slug: true } } } },
        attachments: { select: { filename: true }, take: 3 },
      },
    }),
    prisma.album.findMany({
      where: { branch: NOT_HIDDEN },
      orderBy: { createdAt: "desc" },
      take: 9,
      select: { slug: true, title: true, createdAt: true, coverArtUrl: true, branch: { select: { name: true } }, _count: { select: { tracks: true } } },
    }),
    prisma.study.findMany({ orderBy: { updatedAt: "desc" }, take: 3, select: { slug: true, title: true, createdAt: true, updatedAt: true, owner: { select: { username: true } } } }),
    prisma.blogPost.findFirst({ where: { publishedAt: { not: null } }, orderBy: { publishedAt: "desc" }, select: { slug: true, title: true, publishedAt: true } }),
    // Open calls (the active challenges) are Exo-Events, so the homepage lists them with the events
    prisma.challenge.findMany({ where: { active: true }, orderBy: { createdAt: "desc" }, take: 4, select: { id: true, title: true, createdAt: true } }),
    prisma.user.findMany({ where: { isGhost: false, deletedAt: null }, orderBy: { createdAt: "desc" }, take: 1, select: { username: true, bio: true, createdAt: true } }),
    prisma.user.count({ where: { isGhost: false, deletedAt: null } }),
    prisma.track.count({ where: { album: { branch: NOT_HIDDEN } } }),
    prisma.study.count(),
    prisma.album.findMany({ where: { branch: NOT_HIDDEN }, select: { branchId: true, _count: { select: { tracks: true } } } }),
    // Members' own releases (no pending submission), the community playlists, the Exo-Events on public calendars, and the crew
    prisma.communityAlbum.findMany({
      where: { submissionStatus: null },
      orderBy: { createdAt: "desc" },
      take: 4,
      select: { slug: true, title: true, coverArtUrl: true, createdAt: true, owner: { select: { username: true } }, _count: { select: { tracks: true } } },
    }),
    prisma.playlist.findMany({
      orderBy: { createdAt: "desc" },
      take: 2,
      select: { slug: true, title: true, previewImageUrl: true, createdAt: true, owner: { select: { username: true } } },
    }),
    prisma.calendarEvent.findMany({
      where: { startsAt: { gte: new Date(Date.now() - 6 * 3600_000) }, calendar: { passwordHash: null } },
      orderBy: { startsAt: "asc" },
      take: 8,
      select: { title: true, startsAt: true, endsAt: true, allDay: true, location: true, calendar: { select: { slug: true, name: true } } },
    }),
    prisma.user.findMany({
      where: { isGhost: false, deletedAt: null },
      orderBy: { createdAt: "desc" },
      take: 16,
      select: { username: true, avatarUrl: true, isAdmin: true, collaboratorProfile: { select: { id: true } } },
    }),
  ]);

  const pinned = await pinnedReleases();

  // When each branch's chat last had a message (one query for all of them).
  const chatIds = branchRows.map((b) => b.channel?.id).filter((id): id is number => typeof id === "number");
  const lastMessages = chatIds.length
    ? await prisma.message.groupBy({ by: ["channelId"], where: { isDeleted: false, channelId: { in: chatIds } }, _max: { createdAt: true } })
    : [];
  const lastMessageByChannel = new Map(lastMessages.map((m) => [m.channelId, m._max.createdAt]));

  const tracksByBranch = new Map<number, number>();
  for (const a of albumTracks) tracksByBranch.set(a.branchId, (tracksByBranch.get(a.branchId) ?? 0) + a._count.tracks);
  const branches = branchRows.map((b) => ({
    slug: b.slug,
    name: b.name,
    blurb: plainExcerpt(b.description ?? "", 150),
    coverArtUrl: b.coverArtUrl,
    posX: b.posX,
    posY: b.posY,
    parentSlug: b.parent?.slug ?? null,
    mapEdgeStyle: b.mapEdgeStyle,
    seed: b.visibility === "BABY_CRYSTALS",
    anchor: b.isAnchor,
    color: b.identityColor,
    glyph: b.identityGlyph,
    details: b.longDescription?.trim() || null,
    image: b.identityImageUrl,
    secondaryImage: b.identitySecondaryImageUrl,
    bgOpacity: b.identityBgOpacity,
    albums: b._count.albums,
    tracks: tracksByBranch.get(b.id) ?? 0,
    chatSlug: b.channel?.slug ?? null,
    studies: b.studies.map((s) => ({ slug: s.slug, title: s.title, complete: s.status === "COMPLETE" })),
    lastActiveAt: lastActiveAt(b.albums[0]?.createdAt, b.channel ? lastMessageByChannel.get(b.channel.id) : null),
  }));

  const chatItems = onePerChannel(
    recentMessages
      .filter((m) => isPublicChannel(m.channel)) // never rely on the query filter alone
      .map((m) => ({
        channelSlug: m.channel.slug,
        channelName: m.channel.name,
        branchSlug: m.channel.branch?.slug ?? null,
        author: m.author.username,
        text: plainExcerpt(m.contentRaw, 90) || attachmentOnlyLabel(m.attachments.map((a) => a.filename)),
        at: m.createdAt.getTime(),
      }))
      .filter((m) => m.text),
  ).map<ActivityItem>((m) => ({
    kind: "chat",
    label: "Chat",
    title: m.channelName,
    by: m.author,
    text: m.text,
    detail: "",
    href: m.branchSlug ? `/soundbay?open=${m.branchSlug}` : `/topic/${m.channelSlug}`,
    at: m.at,
  }));

  const none = { by: null, text: "" } as const;
  const albumItem = (a: (typeof albums)[number]): ActivityItem => ({ ...none, kind: "album", label: "New album", title: a.title, detail: `${a.branch.name} · ${a._count.tracks} track${a._count.tracks === 1 ? "" : "s"}`, href: `/album/${a.slug}`, at: a.createdAt.getTime(), image: coverOf(a), format: releaseFormat(a._count.tracks) });
  const items: ActivityItem[] = [
    ...chatItems,
    ...albums.slice(0, 3).map(albumItem),
    ...memberReleases.map<ActivityItem>((a) => ({ ...none, kind: "album", label: "Member release", title: a.title, by: a.owner.username, detail: `${a._count.tracks} track${a._count.tracks === 1 ? "" : "s"}`, href: `/community-album/${a.slug}`, at: a.createdAt.getTime(), image: a.coverArtUrl, format: releaseFormat(a._count.tracks) })),
    ...playlists.map<ActivityItem>((p) => ({ ...none, kind: "mix", label: "Community playlist", title: p.title, by: p.owner.username, detail: "", href: `/playlist/${p.slug}`, at: p.createdAt.getTime(), image: p.previewImageUrl, format: "Mix" })),
    ...studies.map<ActivityItem>((s) => ({ kind: "study", label: studyLabel(s.createdAt.getTime(), s.updatedAt.getTime()), title: s.title, by: s.owner.username, text: "", detail: "", href: `/study/${s.slug}`, at: s.updatedAt.getTime() })),
    ...(post?.publishedAt ? [{ ...none, kind: "update" as const, label: "Update", title: hasTokens(post.title) ? fillTokens(post.title, await getTokenStats()) : post.title, detail: "", href: `/news/${post.slug}`, at: post.publishedAt.getTime() }] : []),
    ...newMembers.map<ActivityItem>((u) => ({ kind: "member", label: "New member", title: u.username, by: u.username, text: "", detail: plainExcerpt(u.bio ?? "", 60), href: `/u/${encodeURIComponent(u.username)}`, at: u.createdAt.getTime() })),
  ];

  return {
    stats: { members, tracks, studies: studyCount, branches: branches.length },
    branches,
    activity: mergeActivity(items),
    // The Releases block: the ones the admin picked, in their order; until any are picked, the newest official branch albums
    releases: pinned.length ? pinned : albums.map(albumItem),
    events: [
      // Calendar events first (8 at most), then up to 4 open calls and challenges, so neither crowds the other out of the row.
      ...eventRows.slice(0, 8).map((e) => ({ title: e.title, at: e.startsAt.getTime(), endAt: e.endsAt?.getTime() ?? null, allDay: e.allDay, place: e.location, calendar: e.calendar.name, href: `/calendar/${e.calendar.slug}`, open: false })),
      ...openCalls.slice(0, 4).map((c) => ({ title: c.title, at: c.createdAt.getTime(), endAt: null, allDay: true, place: null, calendar: "Open call", href: `/open-call/${c.id}`, open: true })),
    ],
    crew: crewRows.map((u) => ({ username: u.username, avatarUrl: u.avatarUrl, organiser: u.isAdmin, performer: !!u.collaboratorProfile })),
    generatedAt: Date.now(),
  };
}

type Home = Awaited<ReturnType<typeof buildHome>>;
let cache: { at: number; data: Home } | null = null;
let inflight: Promise<Home> | null = null;

export async function homeRoutes(app: FastifyInstance): Promise<void> {
  // One request for everything the homepage shows. Public data only, the same for everyone, so it is cached for a short time.
  app.get("/api/home", async (_req, reply) => {
    if (!cache || Date.now() - cache.at > CACHE_MS) {
      inflight ??= buildHome().finally(() => { inflight = null; });
      const data = await inflight;
      cache = { at: Date.now(), data };
    }
    reply.header("cache-control", "public, max-age=15");
    return cache.data;
  });
}
