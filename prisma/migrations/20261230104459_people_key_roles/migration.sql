-- CreateEnum
CREATE TYPE "RetentionStatus" AS ENUM ('UNKNOWN', 'NONE', 'AGREED');

-- AlterEnum
ALTER TYPE "AcquisitionRole" ADD VALUE 'HR_LEAD';

-- AlterEnum
ALTER TYPE "Confidentiality" ADD VALUE 'PEOPLE';

-- AlterTable
ALTER TABLE "Citation" ADD COLUMN     "keyRoleId" TEXT;

-- CreateTable
CREATE TABLE "KeyRole" (
    "id" TEXT NOT NULL,
    "acquisitionId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "workstream" TEXT NOT NULL,
    "holderName" TEXT,
    "vacant" BOOLEAN NOT NULL DEFAULT false,
    "critical" BOOLEAN NOT NULL DEFAULT false,
    "why" TEXT NOT NULL,
    "noticeMonths" INTEGER,
    "standIn" TEXT,
    "leavesAfterMonths" INTEGER,
    "handoverMonths" INTEGER,
    "retention" "RetentionStatus" NOT NULL DEFAULT 'UNKNOWN',
    "statedBy" TEXT,
    "statedOn" DATE,
    "status" "FactStatus" NOT NULL DEFAULT 'PROPOSED',
    "reviewNote" TEXT,
    "reviewedById" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "KeyRole_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RetentionPackage" (
    "id" TEXT NOT NULL,
    "acquisitionId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "terms" TEXT NOT NULL,
    "totalCostGbp" INTEGER NOT NULL,
    "status" "FactStatus" NOT NULL DEFAULT 'PROPOSED',
    "proposedById" TEXT NOT NULL,
    "decidedById" TEXT,
    "decidedAt" TIMESTAMP(3),
    "decisionNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RetentionPackage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EmploymentCheck" (
    "id" TEXT NOT NULL,
    "acquisitionId" TEXT NOT NULL,
    "libraryKey" TEXT NOT NULL,
    "ownerId" TEXT,
    "dueDay" INTEGER NOT NULL,
    "answer" TEXT,
    "answeredBy" TEXT,
    "answeredOn" DATE,
    "recordedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EmploymentCheck_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "_KeyRoleToRetentionPackage" (
    "A" TEXT NOT NULL,
    "B" TEXT NOT NULL,

    CONSTRAINT "_KeyRoleToRetentionPackage_AB_pkey" PRIMARY KEY ("A","B")
);

-- CreateIndex
CREATE INDEX "KeyRole_acquisitionId_idx" ON "KeyRole"("acquisitionId");

-- CreateIndex
CREATE INDEX "RetentionPackage_acquisitionId_idx" ON "RetentionPackage"("acquisitionId");

-- CreateIndex
CREATE UNIQUE INDEX "EmploymentCheck_acquisitionId_libraryKey_key" ON "EmploymentCheck"("acquisitionId", "libraryKey");

-- CreateIndex
CREATE INDEX "_KeyRoleToRetentionPackage_B_index" ON "_KeyRoleToRetentionPackage"("B");

-- AddForeignKey
ALTER TABLE "Citation" ADD CONSTRAINT "Citation_keyRoleId_fkey" FOREIGN KEY ("keyRoleId") REFERENCES "KeyRole"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KeyRole" ADD CONSTRAINT "KeyRole_acquisitionId_fkey" FOREIGN KEY ("acquisitionId") REFERENCES "Acquisition"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RetentionPackage" ADD CONSTRAINT "RetentionPackage_acquisitionId_fkey" FOREIGN KEY ("acquisitionId") REFERENCES "Acquisition"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmploymentCheck" ADD CONSTRAINT "EmploymentCheck_acquisitionId_fkey" FOREIGN KEY ("acquisitionId") REFERENCES "Acquisition"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmploymentCheck" ADD CONSTRAINT "EmploymentCheck_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_KeyRoleToRetentionPackage" ADD CONSTRAINT "_KeyRoleToRetentionPackage_A_fkey" FOREIGN KEY ("A") REFERENCES "KeyRole"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_KeyRoleToRetentionPackage" ADD CONSTRAINT "_KeyRoleToRetentionPackage_B_fkey" FOREIGN KEY ("B") REFERENCES "RetentionPackage"("id") ON DELETE CASCADE ON UPDATE CASCADE;
