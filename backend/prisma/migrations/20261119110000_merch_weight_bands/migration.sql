-- AlterTable: the packed weight and size of each item, for working out postage
ALTER TABLE "MerchProduct" ADD COLUMN "weightG" INTEGER,
ADD COLUMN "lengthMm" INTEGER,
ADD COLUMN "widthMm" INTEGER,
ADD COLUMN "heightMm" INTEGER;

-- AlterTable: weight bands per zone, and the grams of packaging added to every parcel
ALTER TABLE "MerchShippingZone" ADD COLUMN "bands" JSONB NOT NULL DEFAULT '[]',
ADD COLUMN "packagingG" INTEGER NOT NULL DEFAULT 0;
