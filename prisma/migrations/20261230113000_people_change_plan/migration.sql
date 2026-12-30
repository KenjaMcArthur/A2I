-- CreateEnum
CREATE TYPE "MessageAudience" AS ENUM ('EMPLOYEES', 'LEADERS', 'GROUP', 'CUSTOMERS', 'SUPPLIERS');

-- CreateEnum
CREATE TYPE "MessageStatus" AS ENUM ('DRAFT', 'CHECKED', 'APPROVED');

-- CreateEnum
CREATE TYPE "ChangeDifficulty" AS ENUM ('LOW', 'MEDIUM', 'HIGH');

-- CreateTable
CREATE TABLE "CommsMessage" (
    "id" TEXT NOT NULL,
    "acquisitionId" TEXT NOT NULL,
    "audience" "MessageAudience" NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "likelyQuestions" TEXT,
    "senderRole" TEXT NOT NULL,
    "day" INTEGER NOT NULL,
    "status" "MessageStatus" NOT NULL DEFAULT 'DRAFT',
    "version" INTEGER NOT NULL DEFAULT 1,
    "returnNote" TEXT,
    "hrCheckedById" TEXT,
    "hrCheckedAt" TIMESTAMP(3),
    "approvedById" TEXT,
    "approvedAt" TIMESTAMP(3),
    "sharedAt" TIMESTAMP(3),
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CommsMessage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ChangeImpact" (
    "id" TEXT NOT NULL,
    "acquisitionId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "teams" TEXT[],
    "startDay" INTEGER NOT NULL,
    "altersMandate" BOOLEAN NOT NULL DEFAULT false,
    "leadersConcern" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "difficulty" "ChangeDifficulty",
    "support" TEXT,
    "ratedById" TEXT,
    "ratedAt" TIMESTAMP(3),
    "approvedById" TEXT,
    "approvedAt" TIMESTAMP(3),
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ChangeImpact_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StaffCheckIn" (
    "id" TEXT NOT NULL,
    "acquisitionId" TEXT NOT NULL,
    "day" INTEGER NOT NULL,
    "responses" INTEGER NOT NULL,
    "totals" JSONB NOT NULL,
    "action" TEXT,
    "recordedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StaffCheckIn_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CommsMessage_acquisitionId_idx" ON "CommsMessage"("acquisitionId");

-- CreateIndex
CREATE INDEX "ChangeImpact_acquisitionId_idx" ON "ChangeImpact"("acquisitionId");

-- CreateIndex
CREATE UNIQUE INDEX "StaffCheckIn_acquisitionId_day_key" ON "StaffCheckIn"("acquisitionId", "day");

-- AddForeignKey
ALTER TABLE "CommsMessage" ADD CONSTRAINT "CommsMessage_acquisitionId_fkey" FOREIGN KEY ("acquisitionId") REFERENCES "Acquisition"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChangeImpact" ADD CONSTRAINT "ChangeImpact_acquisitionId_fkey" FOREIGN KEY ("acquisitionId") REFERENCES "Acquisition"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StaffCheckIn" ADD CONSTRAINT "StaffCheckIn_acquisitionId_fkey" FOREIGN KEY ("acquisitionId") REFERENCES "Acquisition"("id") ON DELETE CASCADE ON UPDATE CASCADE;

