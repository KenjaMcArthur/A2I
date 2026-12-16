-- AlterEnum
ALTER TYPE "SourceType" ADD VALUE 'CALCULATED';

-- AlterTable
ALTER TABLE "Fact" ADD COLUMN     "calculation" JSONB;
