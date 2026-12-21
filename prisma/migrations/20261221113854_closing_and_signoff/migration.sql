-- CreateEnum
CREATE TYPE "ObligationKind" AS ENUM ('CONDITION_PRECEDENT', 'PRE_CLOSE', 'POST_CLOSE', 'COMMITMENT');

-- CreateEnum
CREATE TYPE "ReadinessStatus" AS ENUM ('UNKNOWN', 'NOT_STARTED', 'IN_PROGRESS', 'READY', 'BLOCKED', 'NOT_APPLICABLE');

-- AlterTable
ALTER TABLE "Citation" ADD COLUMN     "obligationId" TEXT;

-- AlterTable
ALTER TABLE "Risk" ADD COLUMN     "acceptanceReason" TEXT,
ADD COLUMN     "acceptedAt" TIMESTAMP(3),
ADD COLUMN     "acceptedById" TEXT;

-- CreateTable
CREATE TABLE "Obligation" (
    "id" TEXT NOT NULL,
    "acquisitionId" TEXT NOT NULL,
    "kind" "ObligationKind" NOT NULL,
    "title" TEXT NOT NULL,
    "detail" TEXT NOT NULL,
    "workstream" TEXT NOT NULL,
    "discretionary" BOOLEAN NOT NULL DEFAULT false,
    "deadlineText" TEXT NOT NULL,
    "dueDay" INTEGER,
    "ownerRole" TEXT,
    "status" "FactStatus" NOT NULL DEFAULT 'PROPOSED',
    "validationNote" TEXT,
    "runId" TEXT,
    "reviewedById" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Obligation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReadinessItem" (
    "id" TEXT NOT NULL,
    "acquisitionId" TEXT NOT NULL,
    "libraryKey" TEXT,
    "category" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "critical" BOOLEAN NOT NULL DEFAULT false,
    "ownerRole" TEXT,
    "dueDay" INTEGER NOT NULL,
    "status" "ReadinessStatus" NOT NULL DEFAULT 'UNKNOWN',
    "evidence" TEXT,
    "contingency" TEXT,
    "escalation" TEXT,
    "statusReason" TEXT,
    "updatedById" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ReadinessItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StageEvent" (
    "id" TEXT NOT NULL,
    "acquisitionId" TEXT NOT NULL,
    "stage" "DealStage" NOT NULL,
    "occurredOn" TIMESTAMP(3) NOT NULL,
    "note" TEXT,
    "recordedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StageEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PlanDateChange" (
    "id" TEXT NOT NULL,
    "acquisitionId" TEXT NOT NULL,
    "fromDate" TIMESTAMP(3),
    "toDate" TIMESTAMP(3) NOT NULL,
    "reason" TEXT NOT NULL,
    "status" "FactStatus" NOT NULL DEFAULT 'PROPOSED',
    "proposedById" TEXT NOT NULL,
    "decidedById" TEXT,
    "decidedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PlanDateChange_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "HandoverAcknowledgement" (
    "id" TEXT NOT NULL,
    "acquisitionId" TEXT NOT NULL,
    "acknowledgedById" TEXT NOT NULL,
    "note" TEXT,
    "contentHash" TEXT NOT NULL,
    "snapshot" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "HandoverAcknowledgement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PlanApproval" (
    "id" TEXT NOT NULL,
    "acquisitionId" TEXT NOT NULL,
    "approvedById" TEXT NOT NULL,
    "note" TEXT,
    "contentHash" TEXT NOT NULL,
    "snapshot" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PlanApproval_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Obligation_acquisitionId_idx" ON "Obligation"("acquisitionId");

-- CreateIndex
CREATE UNIQUE INDEX "ReadinessItem_acquisitionId_libraryKey_key" ON "ReadinessItem"("acquisitionId", "libraryKey");

-- CreateIndex
CREATE INDEX "StageEvent_acquisitionId_occurredOn_idx" ON "StageEvent"("acquisitionId", "occurredOn");

-- AddForeignKey
ALTER TABLE "Citation" ADD CONSTRAINT "Citation_obligationId_fkey" FOREIGN KEY ("obligationId") REFERENCES "Obligation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Obligation" ADD CONSTRAINT "Obligation_acquisitionId_fkey" FOREIGN KEY ("acquisitionId") REFERENCES "Acquisition"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Obligation" ADD CONSTRAINT "Obligation_runId_fkey" FOREIGN KEY ("runId") REFERENCES "ExtractionRun"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReadinessItem" ADD CONSTRAINT "ReadinessItem_acquisitionId_fkey" FOREIGN KEY ("acquisitionId") REFERENCES "Acquisition"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StageEvent" ADD CONSTRAINT "StageEvent_acquisitionId_fkey" FOREIGN KEY ("acquisitionId") REFERENCES "Acquisition"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PlanDateChange" ADD CONSTRAINT "PlanDateChange_acquisitionId_fkey" FOREIGN KEY ("acquisitionId") REFERENCES "Acquisition"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HandoverAcknowledgement" ADD CONSTRAINT "HandoverAcknowledgement_acquisitionId_fkey" FOREIGN KEY ("acquisitionId") REFERENCES "Acquisition"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PlanApproval" ADD CONSTRAINT "PlanApproval_acquisitionId_fkey" FOREIGN KEY ("acquisitionId") REFERENCES "Acquisition"("id") ON DELETE CASCADE ON UPDATE CASCADE;
