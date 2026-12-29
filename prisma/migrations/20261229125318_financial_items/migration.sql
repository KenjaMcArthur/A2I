-- CreateEnum
CREATE TYPE "FinancialItemKind" AS ENUM ('ADJUSTMENT', 'DEBT_LIKE');

-- AlterTable
ALTER TABLE "Citation" ADD COLUMN     "financialItemId" TEXT;

-- CreateTable
CREATE TABLE "FinancialItem" (
    "id" TEXT NOT NULL,
    "acquisitionId" TEXT NOT NULL,
    "kind" "FinancialItemKind" NOT NULL,
    "title" TEXT NOT NULL,
    "period" TEXT NOT NULL,
    "sellersAmount" DECIMAL(18,2),
    "supportedAmount" DECIMAL(18,2) NOT NULL,
    "reason" TEXT NOT NULL,
    "status" "FactStatus" NOT NULL DEFAULT 'PROPOSED',
    "reviewNote" TEXT,
    "runId" TEXT,
    "reviewedById" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FinancialItem_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "FinancialItem_acquisitionId_idx" ON "FinancialItem"("acquisitionId");

-- AddForeignKey
ALTER TABLE "Citation" ADD CONSTRAINT "Citation_financialItemId_fkey" FOREIGN KEY ("financialItemId") REFERENCES "FinancialItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinancialItem" ADD CONSTRAINT "FinancialItem_acquisitionId_fkey" FOREIGN KEY ("acquisitionId") REFERENCES "Acquisition"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinancialItem" ADD CONSTRAINT "FinancialItem_runId_fkey" FOREIGN KEY ("runId") REFERENCES "ExtractionRun"("id") ON DELETE SET NULL ON UPDATE CASCADE;
