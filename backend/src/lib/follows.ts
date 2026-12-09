import type { Prisma, PrismaClient } from "@prisma/client";

type Db = PrismaClient | Prisma.TransactionClient;

/** Every member follows every chat: a new chat is followed by every member who is not a ghost. */
export async function followChannelForEveryone(db: Db, channelId: number): Promise<void> {
  const users = await db.user.findMany({ where: { isGhost: false, deletedAt: null }, select: { id: true } });
  if (users.length === 0) return;
  await db.channelFollow.createMany({ data: users.map((u) => ({ userId: u.id, channelId })), skipDuplicates: true });
}

/** A new member follows every chat there is. */
export async function followAllChannelsFor(db: Db, userId: number): Promise<void> {
  const channels = await db.forumChannel.findMany({ select: { id: true } });
  if (channels.length === 0) return;
  await db.channelFollow.createMany({ data: channels.map((c) => ({ userId, channelId: c.id })), skipDuplicates: true });
}
