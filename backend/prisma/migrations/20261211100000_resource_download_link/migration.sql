-- AlterTable
ALTER TABLE "SampleBankItem" ADD COLUMN     "externalUrl" TEXT,
ALTER COLUMN "attachmentId" DROP NOT NULL;
