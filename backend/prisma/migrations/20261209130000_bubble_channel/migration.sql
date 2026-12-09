-- The chat the chat bubble opens while a visitor has not opened one yet (an admin chooses it).
-- Written from `prisma migrate diff --from-schema-datamodel <previous schema> --to-schema-datamodel prisma/schema.prisma --script`.

-- AlterTable
ALTER TABLE "SiteSettings" ADD COLUMN     "bubbleChannelSlug" TEXT;
