-- AlterTable: the album's release date. NULL means work in progress (WIP), which is the default for every album.
ALTER TABLE "Album" ADD COLUMN "releasedOn" TIMESTAMP(3);
