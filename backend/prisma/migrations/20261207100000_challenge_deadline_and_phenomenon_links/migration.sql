-- AlterTable: an open call can close on a date (closesAt).
-- CreateTable: which studies and which XenoLab resources show a phenomenon.

-- AlterTable
ALTER TABLE "Challenge" ADD COLUMN     "closesAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "PhenomenonStudy" (
    "phenomenonId" INTEGER NOT NULL,
    "studyId" INTEGER NOT NULL,

    CONSTRAINT "PhenomenonStudy_pkey" PRIMARY KEY ("phenomenonId","studyId")
);

-- CreateTable
CREATE TABLE "PhenomenonSample" (
    "phenomenonId" INTEGER NOT NULL,
    "sampleId" INTEGER NOT NULL,

    CONSTRAINT "PhenomenonSample_pkey" PRIMARY KEY ("phenomenonId","sampleId")
);

-- AddForeignKey
ALTER TABLE "PhenomenonStudy" ADD CONSTRAINT "PhenomenonStudy_phenomenonId_fkey" FOREIGN KEY ("phenomenonId") REFERENCES "Phenomenon"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PhenomenonStudy" ADD CONSTRAINT "PhenomenonStudy_studyId_fkey" FOREIGN KEY ("studyId") REFERENCES "Study"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PhenomenonSample" ADD CONSTRAINT "PhenomenonSample_phenomenonId_fkey" FOREIGN KEY ("phenomenonId") REFERENCES "Phenomenon"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PhenomenonSample" ADD CONSTRAINT "PhenomenonSample_sampleId_fkey" FOREIGN KEY ("sampleId") REFERENCES "SampleBankItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

