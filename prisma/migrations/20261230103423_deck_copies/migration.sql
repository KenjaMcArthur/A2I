-- CreateTable
CREATE TABLE "DeckCopy" (
    "id" TEXT NOT NULL,
    "ref" TEXT NOT NULL,
    "acquisitionId" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "versionLabel" TEXT NOT NULL,
    "slides" JSONB NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DeckCopy_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "DeckCopy_ref_key" ON "DeckCopy"("ref");

-- CreateIndex
CREATE INDEX "DeckCopy_acquisitionId_createdAt_idx" ON "DeckCopy"("acquisitionId", "createdAt");

-- AddForeignKey
ALTER TABLE "DeckCopy" ADD CONSTRAINT "DeckCopy_acquisitionId_fkey" FOREIGN KEY ("acquisitionId") REFERENCES "Acquisition"("id") ON DELETE CASCADE ON UPDATE CASCADE;
