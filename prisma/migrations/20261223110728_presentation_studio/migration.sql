-- CreateTable
CREATE TABLE "DeckSlideSetting" (
    "id" TEXT NOT NULL,
    "acquisitionId" TEXT NOT NULL,
    "slideNumber" INTEGER NOT NULL,
    "customTitle" TEXT,
    "included" BOOLEAN NOT NULL DEFAULT true,
    "updatedById" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DeckSlideSetting_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DeckApproval" (
    "id" TEXT NOT NULL,
    "acquisitionId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "contentHash" TEXT NOT NULL,
    "slideCount" INTEGER NOT NULL,
    "approvedById" TEXT NOT NULL,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DeckApproval_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "DeckSlideSetting_acquisitionId_slideNumber_key" ON "DeckSlideSetting"("acquisitionId", "slideNumber");

-- CreateIndex
CREATE UNIQUE INDEX "DeckApproval_acquisitionId_version_key" ON "DeckApproval"("acquisitionId", "version");

-- AddForeignKey
ALTER TABLE "DeckSlideSetting" ADD CONSTRAINT "DeckSlideSetting_acquisitionId_fkey" FOREIGN KEY ("acquisitionId") REFERENCES "Acquisition"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DeckApproval" ADD CONSTRAINT "DeckApproval_acquisitionId_fkey" FOREIGN KEY ("acquisitionId") REFERENCES "Acquisition"("id") ON DELETE CASCADE ON UPDATE CASCADE;
