-- CreateTable
CREATE TABLE "DeckTemplate" (
    "id" TEXT NOT NULL,
    "acquisitionId" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "storagePath" TEXT NOT NULL,
    "reading" JSONB NOT NULL,
    "uploadedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DeckTemplate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DeckTheme" (
    "acquisitionId" TEXT NOT NULL,
    "themeKey" TEXT NOT NULL,
    "templateId" TEXT,
    "layoutPart" TEXT,
    "updatedById" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DeckTheme_pkey" PRIMARY KEY ("acquisitionId")
);

-- CreateIndex
CREATE INDEX "DeckTemplate_acquisitionId_createdAt_idx" ON "DeckTemplate"("acquisitionId", "createdAt");

-- AddForeignKey
ALTER TABLE "DeckTemplate" ADD CONSTRAINT "DeckTemplate_acquisitionId_fkey" FOREIGN KEY ("acquisitionId") REFERENCES "Acquisition"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DeckTheme" ADD CONSTRAINT "DeckTheme_acquisitionId_fkey" FOREIGN KEY ("acquisitionId") REFERENCES "Acquisition"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DeckTheme" ADD CONSTRAINT "DeckTheme_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "DeckTemplate"("id") ON DELETE SET NULL ON UPDATE CASCADE;
