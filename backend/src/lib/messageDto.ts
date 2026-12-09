import type { Message, Reaction, CustomEmoji, User, Attachment } from "@prisma/client";
import { resolveTrackEmbeds, tracksById } from "./embeds.js";
import { trackRefIds } from "./trackRefs.js";
import type { MessageDTO, PlayableTrackDTO } from "./types.js";

type LinkableAuthor = Pick<User, "username" | "avatarUrl" | "isGhost" | "linkedUserId"> & {
  signature?: string | null;
  linkedUser: (Pick<User, "username" | "avatarUrl"> & { signature?: string | null }) | null;
};

/** Resolves a message's displayed author through a ghost's link, if one is
 *  set - a persistent mapping (not a one-time backfill), so this same
 *  resolution keeps working for messages a future Discord bot bridge
 *  creates under the ghost's discordId, without needing per-message
 *  reassignment. */
function resolveAuthor(author: LinkableAuthor): { username: string; avatarUrl: string | null; signature: string | null } {
  if (author.isGhost && author.linkedUserId && author.linkedUser) {
    return { username: author.linkedUser.username, avatarUrl: author.linkedUser.avatarUrl, signature: author.linkedUser.signature ?? null };
  }
  return { username: author.username, avatarUrl: author.avatarUrl, signature: author.signature ?? null };
}

type MessageWithRelations = Message & {
  author: LinkableAuthor;
  reactions: (Reaction & { emoji: CustomEmoji; user: Pick<User, "username"> })[];
  attachments: Attachment[];
  replyTo: (Pick<Message, "id" | "contentRaw"> & { author: Pick<User, "username"> }) | null;
};

/** One message. For a list, use toMessageDTOs: it looks up all the tracks in one query instead of one per message. */
export async function toMessageDTO(message: MessageWithRelations): Promise<MessageDTO> {
  return buildMessageDTO(message, message.isDeleted ? [] : await resolveTrackEmbeds(message.contentRaw));
}

/** A whole list at once: every track any message references is fetched in a single query. Order of embeds follows the text. */
export async function toMessageDTOs(messages: MessageWithRelations[]): Promise<MessageDTO[]> {
  const refs = messages.map((m) => (m.isDeleted ? [] : trackRefIds(m.contentRaw)));
  const tracks = await tracksById([...new Set(refs.flat())]);
  return messages.map((m, i) =>
    buildMessageDTO(
      m,
      refs[i].flatMap((id) => {
        const t = tracks.get(id);
        return t ? [t] : [];
      }),
    ),
  );
}

function buildMessageDTO(message: MessageWithRelations, embeds: PlayableTrackDTO[]): MessageDTO {
  const reactionsByEmoji = new Map<number, { emojiName: string; usernames: string[] }>();
  for (const r of message.reactions) {
    const entry = reactionsByEmoji.get(r.emojiId) ?? { emojiName: r.emoji.name, usernames: [] };
    entry.usernames.push(r.user.username);
    reactionsByEmoji.set(r.emojiId, entry);
  }

  const resolvedAuthor = resolveAuthor(message.author);

  return {
    id: message.id,
    channelId: message.channelId,
    authorId: message.authorId,
    authorUsername: resolvedAuthor.username,
    authorAvatarUrl: resolvedAuthor.avatarUrl,
    authorSignature: resolvedAuthor.signature,
    unixTimestamp: Math.floor(message.createdAt.getTime() / 1000),
    replyToId: message.replyToId,
    replyPreview: message.replyTo
      ? { id: message.replyTo.id, authorUsername: message.replyTo.author.username, excerpt: message.replyTo.contentRaw.slice(0, 80) }
      : null,
    contentRaw: message.isDeleted ? "" : message.contentRaw,
    attachments: message.isDeleted
      ? []
      : message.attachments.map((a) => ({
          id: a.id,
          filename: a.filename,
          url: a.storagePath,
          sizeBytes: Number(a.sizeBytes),
        })),
    isDeleted: message.isDeleted,
    editedAt: message.editedAt ? Math.floor(message.editedAt.getTime() / 1000) : null,
    reactions: [...reactionsByEmoji.entries()].map(([emojiId, v]) => ({
      emojiId,
      emojiName: v.emojiName,
      usernames: v.usernames,
    })),
    embeds,
    kind: message.isDeleted ? "text" : message.kind,
    data: message.isDeleted ? null : message.data ?? null,
  };
}
