-- Echo entries (the homepage Echo cycles through these)
CREATE TABLE "EchoEntry" (
    "id" SERIAL NOT NULL,
    "messageId" INTEGER,
    "text" TEXT NOT NULL,
    "author" TEXT NOT NULL,
    "channelName" TEXT NOT NULL,
    "href" TEXT NOT NULL,
    "messageAt" TIMESTAMP(3),
    "position" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EchoEntry_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "EchoEntry_messageId_key" ON "EchoEntry"("messageId");
CREATE INDEX "EchoEntry_position_idx" ON "EchoEntry"("position");

-- Releases the homepage shows, in the admin's order
CREATE TABLE "HomeRelease" (
    "id" SERIAL NOT NULL,
    "kind" TEXT NOT NULL,
    "refId" INTEGER NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "HomeRelease_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "HomeRelease_kind_refId_key" ON "HomeRelease"("kind", "refId");
CREATE INDEX "HomeRelease_position_idx" ON "HomeRelease"("position");

-- Album Release titles use a hyphen now (they were written with an em dash)
UPDATE "WikiPage" SET "title" = REPLACE("title", ' — Album Release', ' - Album Release') WHERE "title" LIKE '% — Album Release';
