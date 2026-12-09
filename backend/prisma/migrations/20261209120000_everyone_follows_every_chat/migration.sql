-- Every member follows every chat: a follow for each member who is not a ghost, and each chat there is.
-- Written by hand; no schema change (ChannelFollow is unchanged).
INSERT INTO "ChannelFollow" ("userId", "channelId", "notifyOnReply", "createdAt")
SELECT u."id", c."id", true, CURRENT_TIMESTAMP
FROM "User" u
CROSS JOIN "ForumChannel" c
WHERE u."isGhost" = false AND u."deletedAt" IS NULL
ON CONFLICT ("userId", "channelId") DO NOTHING;
