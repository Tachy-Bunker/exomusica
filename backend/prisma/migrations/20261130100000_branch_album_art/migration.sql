-- AlterTable: the look of the generated picture for a branch's albums that have no cover
ALTER TABLE "Branch" ADD COLUMN "artColor" TEXT,
ADD COLUMN "artOpacity" DOUBLE PRECISION,
ADD COLUMN "artTheme" TEXT;
