-- CreateTable
CREATE TABLE "CaseReading" (
    "id" TEXT NOT NULL,
    "acquisitionId" TEXT NOT NULL,
    "thesisItemId" TEXT NOT NULL,
    "measure" TEXT NOT NULL,
    "day" INTEGER NOT NULL,
    "value" DECIMAL(20,4) NOT NULL,
    "asOf" DATE NOT NULL,
    "source" TEXT NOT NULL,
    "note" TEXT,
    "recordedById" TEXT NOT NULL,
    "recordedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CaseReading_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CaseReading_acquisitionId_thesisItemId_idx" ON "CaseReading"("acquisitionId", "thesisItemId");

-- AddForeignKey
ALTER TABLE "CaseReading" ADD CONSTRAINT "CaseReading_acquisitionId_fkey" FOREIGN KEY ("acquisitionId") REFERENCES "Acquisition"("id") ON DELETE CASCADE ON UPDATE CASCADE;

