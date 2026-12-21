-- CreateEnum
CREATE TYPE "ThesisKind" AS ENUM ('RATIONALE', 'OBJECTIVE', 'ASSUMPTION');

-- CreateEnum
CREATE TYPE "DdPriority" AS ENUM ('CRITICAL', 'HIGH', 'NORMAL');

-- CreateEnum
CREATE TYPE "DdStatus" AS ENUM ('OPEN', 'ANSWERED', 'ACCEPTED', 'NOT_APPLICABLE');

-- CreateEnum
CREATE TYPE "FindingKind" AS ENUM ('ISSUE', 'GAP', 'STRENGTH');

-- CreateTable
CREATE TABLE "ThesisItem" (
    "id" TEXT NOT NULL,
    "acquisitionId" TEXT NOT NULL,
    "kind" "ThesisKind" NOT NULL,
    "title" TEXT NOT NULL,
    "detail" TEXT NOT NULL,
    "successMeasure" TEXT,
    "status" "FactStatus" NOT NULL DEFAULT 'PROPOSED',
    "runId" TEXT,
    "reviewedById" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ThesisItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DdQuestion" (
    "id" TEXT NOT NULL,
    "acquisitionId" TEXT NOT NULL,
    "workstream" TEXT NOT NULL,
    "libraryKey" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "guidance" TEXT,
    "priority" "DdPriority" NOT NULL,
    "status" "DdStatus" NOT NULL DEFAULT 'OPEN',
    "ownerId" TEXT,
    "dueDate" TIMESTAMP(3),
    "answer" TEXT,
    "answeredById" TEXT,
    "answeredAt" TIMESTAMP(3),
    "acceptedById" TEXT,
    "acceptedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DdQuestion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Finding" (
    "id" TEXT NOT NULL,
    "acquisitionId" TEXT NOT NULL,
    "workstream" TEXT NOT NULL,
    "kind" "FindingKind" NOT NULL,
    "title" TEXT NOT NULL,
    "detail" TEXT NOT NULL,
    "status" "FactStatus" NOT NULL DEFAULT 'PROPOSED',
    "runId" TEXT,
    "reviewedById" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Finding_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Risk" (
    "id" TEXT NOT NULL,
    "acquisitionId" TEXT NOT NULL,
    "workstream" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "consequence" TEXT NOT NULL,
    "impactFinancial" INTEGER,
    "impactOperational" INTEGER,
    "impactLegal" INTEGER,
    "impactTechnology" INTEGER,
    "impactReputation" INTEGER,
    "impactPeople" INTEGER,
    "impactStrategic" INTEGER,
    "likelihood" INTEGER NOT NULL,
    "urgency" INTEGER NOT NULL,
    "confidence" "Confidence" NOT NULL,
    "mitigation" TEXT NOT NULL,
    "ownerRole" TEXT,
    "findingId" TEXT,
    "status" "FactStatus" NOT NULL DEFAULT 'PROPOSED',
    "runId" TEXT,
    "reviewedById" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Risk_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MaturityAssessment" (
    "id" TEXT NOT NULL,
    "acquisitionId" TEXT NOT NULL,
    "workstream" TEXT NOT NULL,
    "currentLevel" INTEGER,
    "targetLevel" INTEGER,
    "rationale" TEXT NOT NULL,
    "targetReason" TEXT,
    "status" "FactStatus" NOT NULL DEFAULT 'PROPOSED',
    "runId" TEXT,
    "reviewedById" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MaturityAssessment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Citation" (
    "id" TEXT NOT NULL,
    "chunkId" TEXT NOT NULL,
    "quote" TEXT NOT NULL,
    "quoteVerified" BOOLEAN NOT NULL,
    "thesisItemId" TEXT,
    "findingId" TEXT,
    "riskId" TEXT,
    "maturityId" TEXT,

    CONSTRAINT "Citation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "_DdQuestionToFact" (
    "A" TEXT NOT NULL,
    "B" TEXT NOT NULL,

    CONSTRAINT "_DdQuestionToFact_AB_pkey" PRIMARY KEY ("A","B")
);

-- CreateIndex
CREATE INDEX "ThesisItem_acquisitionId_idx" ON "ThesisItem"("acquisitionId");

-- CreateIndex
CREATE UNIQUE INDEX "DdQuestion_acquisitionId_libraryKey_key" ON "DdQuestion"("acquisitionId", "libraryKey");

-- CreateIndex
CREATE INDEX "Finding_acquisitionId_idx" ON "Finding"("acquisitionId");

-- CreateIndex
CREATE INDEX "Risk_acquisitionId_idx" ON "Risk"("acquisitionId");

-- CreateIndex
CREATE INDEX "MaturityAssessment_acquisitionId_workstream_idx" ON "MaturityAssessment"("acquisitionId", "workstream");

-- CreateIndex
CREATE INDEX "_DdQuestionToFact_B_index" ON "_DdQuestionToFact"("B");

-- AddForeignKey
ALTER TABLE "ThesisItem" ADD CONSTRAINT "ThesisItem_acquisitionId_fkey" FOREIGN KEY ("acquisitionId") REFERENCES "Acquisition"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ThesisItem" ADD CONSTRAINT "ThesisItem_runId_fkey" FOREIGN KEY ("runId") REFERENCES "ExtractionRun"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DdQuestion" ADD CONSTRAINT "DdQuestion_acquisitionId_fkey" FOREIGN KEY ("acquisitionId") REFERENCES "Acquisition"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DdQuestion" ADD CONSTRAINT "DdQuestion_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DdQuestion" ADD CONSTRAINT "DdQuestion_answeredById_fkey" FOREIGN KEY ("answeredById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DdQuestion" ADD CONSTRAINT "DdQuestion_acceptedById_fkey" FOREIGN KEY ("acceptedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Finding" ADD CONSTRAINT "Finding_acquisitionId_fkey" FOREIGN KEY ("acquisitionId") REFERENCES "Acquisition"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Finding" ADD CONSTRAINT "Finding_runId_fkey" FOREIGN KEY ("runId") REFERENCES "ExtractionRun"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Risk" ADD CONSTRAINT "Risk_acquisitionId_fkey" FOREIGN KEY ("acquisitionId") REFERENCES "Acquisition"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Risk" ADD CONSTRAINT "Risk_findingId_fkey" FOREIGN KEY ("findingId") REFERENCES "Finding"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Risk" ADD CONSTRAINT "Risk_runId_fkey" FOREIGN KEY ("runId") REFERENCES "ExtractionRun"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MaturityAssessment" ADD CONSTRAINT "MaturityAssessment_acquisitionId_fkey" FOREIGN KEY ("acquisitionId") REFERENCES "Acquisition"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MaturityAssessment" ADD CONSTRAINT "MaturityAssessment_runId_fkey" FOREIGN KEY ("runId") REFERENCES "ExtractionRun"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Citation" ADD CONSTRAINT "Citation_chunkId_fkey" FOREIGN KEY ("chunkId") REFERENCES "DocumentChunk"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Citation" ADD CONSTRAINT "Citation_thesisItemId_fkey" FOREIGN KEY ("thesisItemId") REFERENCES "ThesisItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Citation" ADD CONSTRAINT "Citation_findingId_fkey" FOREIGN KEY ("findingId") REFERENCES "Finding"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Citation" ADD CONSTRAINT "Citation_riskId_fkey" FOREIGN KEY ("riskId") REFERENCES "Risk"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Citation" ADD CONSTRAINT "Citation_maturityId_fkey" FOREIGN KEY ("maturityId") REFERENCES "MaturityAssessment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_DdQuestionToFact" ADD CONSTRAINT "_DdQuestionToFact_A_fkey" FOREIGN KEY ("A") REFERENCES "DdQuestion"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_DdQuestionToFact" ADD CONSTRAINT "_DdQuestionToFact_B_fkey" FOREIGN KEY ("B") REFERENCES "Fact"("id") ON DELETE CASCADE ON UPDATE CASCADE;
