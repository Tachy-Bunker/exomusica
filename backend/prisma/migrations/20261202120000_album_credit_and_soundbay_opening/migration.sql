-- AlterTable: an album's own credit for a collaborator (null = the collaborator's default role), and the branch Soundbay centres when it opens
ALTER TABLE "AlbumCollaborator" ADD COLUMN "role" TEXT;

ALTER TABLE "SiteSettings" ADD COLUMN "soundbayOpenBranchSlug" TEXT;
