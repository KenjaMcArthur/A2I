-- CreateEnum
CREATE TYPE "CaseDirection" AS ENUM ('AT_LEAST', 'AT_MOST');

-- CreateEnum
CREATE TYPE "CaseCheckStatus" AS ENUM ('HOLDING', 'IN_DOUBT', 'BROKEN');

-- CreateEnum
CREATE TYPE "DriftChoice" AS ENUM ('BACK_ON_PLAN', 'CHANGE_CASE', 'ACCEPT');

-- CreateTable
CREATE TABLE "CaseDraft" (
    "thesisItemId" TEXT NOT NULL,
    "wording" TEXT,
    "fieldKey" TEXT,
    "unit" TEXT,
    "direction" "CaseDirection",
    "startValue" DECIMAL(20,4),
    "targetValue" DECIMAL(20,4),
    "dueOn" DATE,
    "ownerId" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CaseDraft_pkey" PRIMARY KEY ("thesisItemId")
);

-- CreateTable
CREATE TABLE "CaseVersion" (
    "id" TEXT NOT NULL,
    "acquisitionId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "reason" TEXT,
    "lockedById" TEXT NOT NULL,
    "lockedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CaseVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CaseItem" (
    "id" TEXT NOT NULL,
    "versionId" TEXT NOT NULL,
    "thesisItemId" TEXT NOT NULL,
    "kind" "ThesisKind" NOT NULL,
    "title" TEXT NOT NULL,
    "detail" TEXT NOT NULL,
    "successMeasure" TEXT,
    "reworded" BOOLEAN NOT NULL DEFAULT false,
    "fieldKey" TEXT,
    "unit" TEXT,
    "direction" "CaseDirection",
    "startValue" DECIMAL(20,4),
    "targetValue" DECIMAL(20,4),
    "dueOn" DATE,
    "position" INTEGER NOT NULL,

    CONSTRAINT "CaseItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CaseCheck" (
    "id" TEXT NOT NULL,
    "acquisitionId" TEXT NOT NULL,
    "thesisItemId" TEXT NOT NULL,
    "statementKey" TEXT NOT NULL,
    "status" "CaseCheckStatus" NOT NULL,
    "evidence" TEXT[],
    "note" TEXT,
    "checkedById" TEXT NOT NULL,
    "checkedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CaseCheck_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DriftDecision" (
    "id" TEXT NOT NULL,
    "acquisitionId" TEXT NOT NULL,
    "driftKey" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "choice" "DriftChoice" NOT NULL,
    "reason" TEXT NOT NULL,
    "decidedById" TEXT NOT NULL,
    "decidedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DriftDecision_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CaseVersion_acquisitionId_version_key" ON "CaseVersion"("acquisitionId", "version");

-- CreateIndex
CREATE UNIQUE INDEX "CaseItem_versionId_thesisItemId_key" ON "CaseItem"("versionId", "thesisItemId");

-- CreateIndex
CREATE INDEX "CaseCheck_acquisitionId_thesisItemId_idx" ON "CaseCheck"("acquisitionId", "thesisItemId");

-- CreateIndex
CREATE INDEX "DriftDecision_acquisitionId_driftKey_idx" ON "DriftDecision"("acquisitionId", "driftKey");

-- AddForeignKey
ALTER TABLE "CaseDraft" ADD CONSTRAINT "CaseDraft_thesisItemId_fkey" FOREIGN KEY ("thesisItemId") REFERENCES "ThesisItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CaseDraft" ADD CONSTRAINT "CaseDraft_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CaseVersion" ADD CONSTRAINT "CaseVersion_acquisitionId_fkey" FOREIGN KEY ("acquisitionId") REFERENCES "Acquisition"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CaseItem" ADD CONSTRAINT "CaseItem_versionId_fkey" FOREIGN KEY ("versionId") REFERENCES "CaseVersion"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CaseCheck" ADD CONSTRAINT "CaseCheck_acquisitionId_fkey" FOREIGN KEY ("acquisitionId") REFERENCES "Acquisition"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DriftDecision" ADD CONSTRAINT "DriftDecision_acquisitionId_fkey" FOREIGN KEY ("acquisitionId") REFERENCES "Acquisition"("id") ON DELETE CASCADE ON UPDATE CASCADE;

