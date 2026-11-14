-- Album credit order: the album page and the player name collaborators in this order.
ALTER TABLE "AlbumCollaborator" ADD COLUMN "position" INTEGER NOT NULL DEFAULT 0;

-- Album Release: the wiki page an album owns.
ALTER TABLE "Album" ADD COLUMN "releasePageId" INTEGER;
CREATE UNIQUE INDEX "Album_releasePageId_key" ON "Album"("releasePageId");
ALTER TABLE "Album" ADD CONSTRAINT "Album_releasePageId_fkey" FOREIGN KEY ("releasePageId") REFERENCES "WikiPage"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Collaborators credited in a wiki article or an Album Release, each with a role for that article only.
CREATE TABLE "WikiPageCollaborator" (
    "wikiPageId" INTEGER NOT NULL,
    "collaboratorId" INTEGER NOT NULL,
    "role" TEXT NOT NULL DEFAULT '',
    "position" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "WikiPageCollaborator_pkey" PRIMARY KEY ("wikiPageId","collaboratorId")
);
ALTER TABLE "WikiPageCollaborator" ADD CONSTRAINT "WikiPageCollaborator_wikiPageId_fkey" FOREIGN KEY ("wikiPageId") REFERENCES "WikiPage"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "WikiPageCollaborator" ADD CONSTRAINT "WikiPageCollaborator_collaboratorId_fkey" FOREIGN KEY ("collaboratorId") REFERENCES "Collaborator"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- The same for studies.
CREATE TABLE "StudyCollaborator" (
    "studyId" INTEGER NOT NULL,
    "collaboratorId" INTEGER NOT NULL,
    "role" TEXT NOT NULL DEFAULT '',
    "position" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "StudyCollaborator_pkey" PRIMARY KEY ("studyId","collaboratorId")
);
ALTER TABLE "StudyCollaborator" ADD CONSTRAINT "StudyCollaborator_studyId_fkey" FOREIGN KEY ("studyId") REFERENCES "Study"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "StudyCollaborator" ADD CONSTRAINT "StudyCollaborator_collaboratorId_fkey" FOREIGN KEY ("collaboratorId") REFERENCES "Collaborator"("id") ON DELETE CASCADE ON UPDATE CASCADE;
