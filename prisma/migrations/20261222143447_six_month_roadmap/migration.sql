-- AlterTable
ALTER TABLE "Opportunity" ADD COLUMN     "roadmapDays" INTEGER,
ADD COLUMN     "roadmapStartDay" INTEGER;

-- CreateTable
CREATE TABLE "RoadmapDependency" (
    "id" TEXT NOT NULL,
    "opportunityId" TEXT NOT NULL,
    "prerequisiteActivityId" TEXT,
    "prerequisiteOpportunityId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RoadmapDependency_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "RoadmapDependency_opportunityId_prerequisiteActivityId_key" ON "RoadmapDependency"("opportunityId", "prerequisiteActivityId");

-- CreateIndex
CREATE UNIQUE INDEX "RoadmapDependency_opportunityId_prerequisiteOpportunityId_key" ON "RoadmapDependency"("opportunityId", "prerequisiteOpportunityId");

-- AddForeignKey
ALTER TABLE "RoadmapDependency" ADD CONSTRAINT "RoadmapDependency_opportunityId_fkey" FOREIGN KEY ("opportunityId") REFERENCES "Opportunity"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RoadmapDependency" ADD CONSTRAINT "RoadmapDependency_prerequisiteActivityId_fkey" FOREIGN KEY ("prerequisiteActivityId") REFERENCES "Activity"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RoadmapDependency" ADD CONSTRAINT "RoadmapDependency_prerequisiteOpportunityId_fkey" FOREIGN KEY ("prerequisiteOpportunityId") REFERENCES "Opportunity"("id") ON DELETE CASCADE ON UPDATE CASCADE;
