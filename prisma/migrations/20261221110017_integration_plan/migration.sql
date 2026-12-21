-- CreateEnum
CREATE TYPE "MandateKind" AS ENUM ('MANDATORY', 'EXPECTATION');

-- CreateEnum
CREATE TYPE "TomApproach" AS ENUM ('RETAIN', 'ASSESS', 'ALIGN', 'DEVELOP');

-- CreateEnum
CREATE TYPE "PlanPhase" AS ENUM ('PRE_CLOSE', 'DAY_1', 'DAYS_1_30', 'DAYS_31_60', 'DAYS_61_100');

-- CreateEnum
CREATE TYPE "ActivityOrigin" AS ENUM ('GENERATED', 'MANUAL');

-- AlterTable
ALTER TABLE "Acquisition" ADD COLUMN     "expectedCompletion" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "MandateItem" (
    "id" TEXT NOT NULL,
    "acquisitionId" TEXT NOT NULL,
    "libraryKey" TEXT,
    "kind" "MandateKind" NOT NULL,
    "workstream" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "status" "FactStatus" NOT NULL DEFAULT 'PROPOSED',
    "createdById" TEXT NOT NULL,
    "reviewedById" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MandateItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TomDecision" (
    "id" TEXT NOT NULL,
    "acquisitionId" TEXT NOT NULL,
    "workstream" TEXT NOT NULL,
    "approach" "TomApproach" NOT NULL,
    "decisionRights" TEXT NOT NULL,
    "reportingLine" TEXT NOT NULL,
    "rationale" TEXT NOT NULL,
    "status" "FactStatus" NOT NULL DEFAULT 'PROPOSED',
    "createdById" TEXT NOT NULL,
    "reviewedById" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TomDecision_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Activity" (
    "id" TEXT NOT NULL,
    "acquisitionId" TEXT NOT NULL,
    "ref" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "workstream" TEXT NOT NULL,
    "phase" "PlanPhase" NOT NULL,
    "startDay" INTEGER NOT NULL,
    "durationDays" INTEGER NOT NULL,
    "priority" "DdPriority" NOT NULL,
    "mandatory" BOOLEAN NOT NULL DEFAULT false,
    "ownerRole" TEXT,
    "ownerId" TEXT,
    "effortDays" INTEGER,
    "costGbp" INTEGER,
    "successCriteria" TEXT NOT NULL,
    "origin" "ActivityOrigin" NOT NULL,
    "ruleKey" TEXT,
    "sourceType" TEXT,
    "sourceId" TEXT,
    "editedByPerson" BOOLEAN NOT NULL DEFAULT false,
    "sourceNoLongerApplies" BOOLEAN NOT NULL DEFAULT false,
    "removed" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Activity_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ActivityDependency" (
    "id" TEXT NOT NULL,
    "dependentId" TEXT NOT NULL,
    "prerequisiteId" TEXT NOT NULL,

    CONSTRAINT "ActivityDependency_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "MandateItem_acquisitionId_idx" ON "MandateItem"("acquisitionId");

-- CreateIndex
CREATE INDEX "TomDecision_acquisitionId_workstream_idx" ON "TomDecision"("acquisitionId", "workstream");

-- CreateIndex
CREATE UNIQUE INDEX "Activity_acquisitionId_ref_key" ON "Activity"("acquisitionId", "ref");

-- CreateIndex
CREATE UNIQUE INDEX "Activity_acquisitionId_ruleKey_sourceId_key" ON "Activity"("acquisitionId", "ruleKey", "sourceId");

-- CreateIndex
CREATE UNIQUE INDEX "ActivityDependency_dependentId_prerequisiteId_key" ON "ActivityDependency"("dependentId", "prerequisiteId");

-- AddForeignKey
ALTER TABLE "MandateItem" ADD CONSTRAINT "MandateItem_acquisitionId_fkey" FOREIGN KEY ("acquisitionId") REFERENCES "Acquisition"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TomDecision" ADD CONSTRAINT "TomDecision_acquisitionId_fkey" FOREIGN KEY ("acquisitionId") REFERENCES "Acquisition"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Activity" ADD CONSTRAINT "Activity_acquisitionId_fkey" FOREIGN KEY ("acquisitionId") REFERENCES "Acquisition"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ActivityDependency" ADD CONSTRAINT "ActivityDependency_dependentId_fkey" FOREIGN KEY ("dependentId") REFERENCES "Activity"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ActivityDependency" ADD CONSTRAINT "ActivityDependency_prerequisiteId_fkey" FOREIGN KEY ("prerequisiteId") REFERENCES "Activity"("id") ON DELETE CASCADE ON UPDATE CASCADE;
