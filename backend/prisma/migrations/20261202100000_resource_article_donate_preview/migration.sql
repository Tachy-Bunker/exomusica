-- AlterTable: a resource's own article, its donationware flag, and a preview taken from an Exomusica track by timestamps
ALTER TABLE "SampleBankItem" ADD COLUMN "article" TEXT,
ADD COLUMN "donationware" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "previewTrackId" INTEGER,
ADD COLUMN "previewStart" DOUBLE PRECISION,
ADD COLUMN "previewEnd" DOUBLE PRECISION;

-- AddForeignKey: the track going away clears the preview (the resource stays)
ALTER TABLE "SampleBankItem" ADD CONSTRAINT "SampleBankItem_previewTrackId_fkey" FOREIGN KEY ("previewTrackId") REFERENCES "Track"("id") ON DELETE SET NULL ON UPDATE CASCADE;
