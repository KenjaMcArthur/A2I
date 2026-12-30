-- AlterTable
ALTER TABLE "Acquisition" ADD COLUMN     "deletionLockReason" TEXT,
ADD COLUMN     "reviewOn" DATE;

-- Deals that already exist get the same default as new ones: a review one year after they were created.
UPDATE "Acquisition" SET "reviewOn" = ("createdAt" + INTERVAL '1 year')::date;
