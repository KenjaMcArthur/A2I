-- AlterTable
ALTER TABLE "DeckSlideSetting" ADD COLUMN     "arrangement" TEXT,
ADD COLUMN     "figuresSeen" JSONB,
ADD COLUMN     "notes" TEXT,
ADD COLUMN     "position" INTEGER,
ADD COLUMN     "takeaway" TEXT,
ADD COLUMN     "wordsById" TEXT;

-- CreateTable
CREATE TABLE "DeckComment" (
    "id" TEXT NOT NULL,
    "acquisitionId" TEXT NOT NULL,
    "slideNumber" INTEGER NOT NULL,
    "text" TEXT NOT NULL DEFAULT '',
    "x" DOUBLE PRECISION NOT NULL,
    "y" DOUBLE PRECISION NOT NULL,
    "w" DOUBLE PRECISION NOT NULL,
    "h" DOUBLE PRECISION NOT NULL,
    "updatedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DeckComment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "DeckComment_acquisitionId_slideNumber_idx" ON "DeckComment"("acquisitionId", "slideNumber");

-- AddForeignKey
ALTER TABLE "DeckComment" ADD CONSTRAINT "DeckComment_acquisitionId_fkey" FOREIGN KEY ("acquisitionId") REFERENCES "Acquisition"("id") ON DELETE CASCADE ON UPDATE CASCADE;
