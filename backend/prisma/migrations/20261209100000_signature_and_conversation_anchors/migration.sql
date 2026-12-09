-- Chat signatures (one line under a member's posts) and admin anchors (a message the album page lists as "Discussed in").
-- Written from `prisma migrate diff --from-schema-datamodel <previous schema> --to-schema-datamodel prisma/schema.prisma --script`.

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "signature" VARCHAR(120);

-- CreateTable
CREATE TABLE "ConversationAnchor" (
    "id" SERIAL NOT NULL,
    "messageId" INTEGER NOT NULL,
    "albumId" INTEGER NOT NULL,
    "createdById" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ConversationAnchor_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ConversationAnchor_albumId_idx" ON "ConversationAnchor"("albumId");

-- CreateIndex
CREATE UNIQUE INDEX "ConversationAnchor_messageId_albumId_key" ON "ConversationAnchor"("messageId", "albumId");

-- CreateIndex
CREATE INDEX "Message_authorId_idx" ON "Message"("authorId");

-- AddForeignKey
ALTER TABLE "ConversationAnchor" ADD CONSTRAINT "ConversationAnchor_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "Message"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConversationAnchor" ADD CONSTRAINT "ConversationAnchor_albumId_fkey" FOREIGN KEY ("albumId") REFERENCES "Album"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConversationAnchor" ADD CONSTRAINT "ConversationAnchor_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
