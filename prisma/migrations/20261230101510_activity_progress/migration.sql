-- CreateEnum
CREATE TYPE "ActivityProgress" AS ENUM ('NOT_STARTED', 'IN_PROGRESS', 'BLOCKED', 'DONE');

-- AlterTable
ALTER TABLE "Activity" ADD COLUMN     "progress" "ActivityProgress" NOT NULL DEFAULT 'NOT_STARTED',
ADD COLUMN     "progressNote" TEXT;
