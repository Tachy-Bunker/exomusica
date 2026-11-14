-- Drag-and-drop order of the Log (ties fall back to title).
ALTER TABLE "WikiPage" ADD COLUMN "position" INTEGER NOT NULL DEFAULT 0;

-- The wiki page that album release pages are filed under.
ALTER TABLE "SiteSettings" ADD COLUMN "albumReleaseParentId" INTEGER;
ALTER TABLE "SiteSettings" ADD CONSTRAINT "SiteSettings_albumReleaseParentId_fkey" FOREIGN KEY ("albumReleaseParentId") REFERENCES "WikiPage"("id") ON DELETE SET NULL ON UPDATE CASCADE;
