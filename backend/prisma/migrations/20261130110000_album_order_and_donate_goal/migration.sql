-- AlterTable: the album's place in its branch's order, and the label its release line shows instead of its number
ALTER TABLE "Album" ADD COLUMN "orderNo" INTEGER,
ADD COLUMN "numberLabel" TEXT;

-- AlterTable: the note and the goal bar under the homepage Donate and Merch buttons
ALTER TABLE "SiteSettings" ADD COLUMN "donateNote" TEXT,
ADD COLUMN "donateGoalLabel" TEXT,
ADD COLUMN "donateGoalTarget" INTEGER,
ADD COLUMN "donateGoalRaised" INTEGER,
ADD COLUMN "donateGoalUnit" TEXT;
