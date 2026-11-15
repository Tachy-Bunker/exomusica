-- Exomusica merch store: categories, products, currencies, shipping zones, discounts, gift cards, FAQ, orders.

-- CreateTable
CREATE TABLE "MerchCategory" (
    "id" SERIAL NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "intro" TEXT NOT NULL DEFAULT '',
    "position" INTEGER NOT NULL DEFAULT 0,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MerchCategory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MerchProduct" (
    "id" SERIAL NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "categoryId" INTEGER NOT NULL,
    "summary" TEXT NOT NULL DEFAULT '',
    "body" TEXT NOT NULL DEFAULT '',
    "priceCents" INTEGER NOT NULL,
    "images" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "stock" INTEGER,
    "featured" BOOLEAN NOT NULL DEFAULT false,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "position" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MerchProduct_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MerchCurrency" (
    "code" TEXT NOT NULL,
    "symbol" TEXT NOT NULL DEFAULT '',
    "rate" DOUBLE PRECISION NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    "active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "MerchCurrency_pkey" PRIMARY KEY ("code")
);

-- CreateTable
CREATE TABLE "MerchShippingZone" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "countries" TEXT NOT NULL DEFAULT '',
    "baseCents" INTEGER NOT NULL DEFAULT 0,
    "perItemCents" INTEGER NOT NULL DEFAULT 0,
    "freeOverCents" INTEGER,
    "position" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "MerchShippingZone_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MerchDiscount" (
    "id" SERIAL NOT NULL,
    "code" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "value" INTEGER NOT NULL,
    "minSubtotalCents" INTEGER NOT NULL DEFAULT 0,
    "maxUses" INTEGER,
    "uses" INTEGER NOT NULL DEFAULT 0,
    "expiresAt" TIMESTAMP(3),
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MerchDiscount_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MerchGiftCard" (
    "id" SERIAL NOT NULL,
    "code" TEXT NOT NULL,
    "initialCents" INTEGER NOT NULL,
    "balanceCents" INTEGER NOT NULL,
    "note" TEXT NOT NULL DEFAULT '',
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MerchGiftCard_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MerchFaq" (
    "id" SERIAL NOT NULL,
    "question" TEXT NOT NULL,
    "answer" TEXT NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "MerchFaq_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MerchOrder" (
    "id" SERIAL NOT NULL,
    "number" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "country" TEXT NOT NULL,
    "address" TEXT NOT NULL,
    "currency" TEXT NOT NULL,
    "rate" DOUBLE PRECISION NOT NULL,
    "items" JSONB NOT NULL,
    "subtotalCents" INTEGER NOT NULL,
    "shippingCents" INTEGER NOT NULL,
    "discountCents" INTEGER NOT NULL,
    "giftCents" INTEGER NOT NULL,
    "totalCents" INTEGER NOT NULL,
    "discountCode" TEXT,
    "giftCode" TEXT,
    "status" TEXT NOT NULL DEFAULT 'awaiting-payment',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MerchOrder_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "MerchCategory_slug_key" ON "MerchCategory"("slug");

-- CreateIndex
CREATE INDEX "MerchCategory_position_idx" ON "MerchCategory"("position");

-- CreateIndex
CREATE UNIQUE INDEX "MerchProduct_slug_key" ON "MerchProduct"("slug");

-- CreateIndex
CREATE INDEX "MerchProduct_categoryId_position_idx" ON "MerchProduct"("categoryId", "position");

-- CreateIndex
CREATE UNIQUE INDEX "MerchDiscount_code_key" ON "MerchDiscount"("code");

-- CreateIndex
CREATE UNIQUE INDEX "MerchGiftCard_code_key" ON "MerchGiftCard"("code");

-- CreateIndex
CREATE UNIQUE INDEX "MerchOrder_number_key" ON "MerchOrder"("number");

-- CreateIndex
CREATE INDEX "MerchOrder_createdAt_idx" ON "MerchOrder"("createdAt");

-- AddForeignKey
ALTER TABLE "MerchProduct" ADD CONSTRAINT "MerchProduct_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "MerchCategory"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
