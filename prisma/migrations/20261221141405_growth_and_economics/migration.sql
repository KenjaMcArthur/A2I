-- CreateEnum
CREATE TYPE "BenefitType" AS ENUM ('REVENUE', 'COST_SAVING');

-- CreateEnum
CREATE TYPE "Scenario" AS ENUM ('DOWNSIDE', 'BASE', 'UPSIDE');

-- CreateEnum
CREATE TYPE "FigureBasis" AS ENUM ('MANAGEMENT_ESTIMATE', 'ASSUMPTION', 'ILLUSTRATIVE');

-- AlterTable
ALTER TABLE "Acquisition" ADD COLUMN     "contingencyPct" INTEGER NOT NULL DEFAULT 10;

-- AlterTable
ALTER TABLE "Citation" ADD COLUMN     "opportunityId" TEXT;

-- CreateTable
CREATE TABLE "Opportunity" (
    "id" TEXT NOT NULL,
    "acquisitionId" TEXT NOT NULL,
    "ref" TEXT NOT NULL,
    "typeKey" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "workstream" TEXT NOT NULL,
    "benefitType" "BenefitType" NOT NULL,
    "benefitTarget" TEXT NOT NULL,
    "successMeasure" TEXT NOT NULL,
    "thesisItemId" TEXT,
    "findingId" TEXT,
    "valueScore" INTEGER NOT NULL,
    "effortScore" INTEGER NOT NULL,
    "speedScore" INTEGER NOT NULL,
    "riskScore" INTEGER NOT NULL,
    "alignmentScore" INTEGER NOT NULL,
    "rankOverride" INTEGER,
    "overrideReason" TEXT,
    "countBenefit" BOOLEAN NOT NULL DEFAULT true,
    "overlapNote" TEXT,
    "status" "FactStatus" NOT NULL DEFAULT 'PROPOSED',
    "proposedById" TEXT NOT NULL,
    "decidedById" TEXT,
    "decidedAt" TIMESTAMP(3),
    "decisionNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Opportunity_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BusinessCase" (
    "id" TEXT NOT NULL,
    "opportunityId" TEXT NOT NULL,
    "scenario" "Scenario" NOT NULL,
    "oneOffCost" INTEGER NOT NULL,
    "implementationMonths" INTEGER NOT NULL,
    "recurringCostPerYear" INTEGER NOT NULL,
    "annualBenefit" INTEGER NOT NULL,
    "benefitStartMonth" INTEGER NOT NULL,
    "rampMonths" INTEGER NOT NULL,
    "basis" "FigureBasis" NOT NULL,
    "assumptions" TEXT NOT NULL,

    CONSTRAINT "BusinessCase_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EnvelopeApproval" (
    "id" TEXT NOT NULL,
    "acquisitionId" TEXT NOT NULL,
    "approvedById" TEXT NOT NULL,
    "note" TEXT,
    "contentHash" TEXT NOT NULL,
    "snapshot" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EnvelopeApproval_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Opportunity_acquisitionId_idx" ON "Opportunity"("acquisitionId");

-- CreateIndex
CREATE UNIQUE INDEX "Opportunity_acquisitionId_ref_key" ON "Opportunity"("acquisitionId", "ref");

-- CreateIndex
CREATE UNIQUE INDEX "BusinessCase_opportunityId_scenario_key" ON "BusinessCase"("opportunityId", "scenario");

-- AddForeignKey
ALTER TABLE "Citation" ADD CONSTRAINT "Citation_opportunityId_fkey" FOREIGN KEY ("opportunityId") REFERENCES "Opportunity"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Opportunity" ADD CONSTRAINT "Opportunity_acquisitionId_fkey" FOREIGN KEY ("acquisitionId") REFERENCES "Acquisition"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BusinessCase" ADD CONSTRAINT "BusinessCase_opportunityId_fkey" FOREIGN KEY ("opportunityId") REFERENCES "Opportunity"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EnvelopeApproval" ADD CONSTRAINT "EnvelopeApproval_acquisitionId_fkey" FOREIGN KEY ("acquisitionId") REFERENCES "Acquisition"("id") ON DELETE CASCADE ON UPDATE CASCADE;
