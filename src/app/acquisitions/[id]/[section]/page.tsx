import { Suspense } from "react";
import { notFound } from "next/navigation";
import { PageBody, PageHero } from "@/components/ui/page-hero";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ACQUISITION_SECTIONS } from "@/components/layout/nav-items";
import { loadAcquisitionForPage } from "../data";

const DESCRIPTIONS: Record<string, string> = {
  documents: "Upload acquisition documents, see how each was parsed, and review the facts extracted from them.",
  analysis: "Due diligence, financial performance, risks and operational maturity, each linked to its evidence.",
  integration: "Integration mandate, target operating model, Day 1 readiness and the 100-day plan.",
  "value-creation": "Six-month growth initiatives, business cases, scenarios and integration economics.",
  presentation: "Build the executive PowerPoint from approved data, review slides and export an editable file.",
};

export default function SectionPage({ params }: PageProps<"/acquisitions/[id]/[section]">) {
  return (
    <Suspense fallback={<PageHero title="Loading…" />}>
      <Section params={params} />
    </Suspense>
  );
}

async function Section({ params }: { params: Promise<{ id: string; section: string }> }) {
  const { id, section } = await params;
  const item = ACQUISITION_SECTIONS.find((s) => s.segment === section && s.segment !== "");
  if (!item) notFound();
  const { acquisition } = await loadAcquisitionForPage(id);

  return (
    <>
      <PageHero eyebrow={acquisition.codeName} title={item.label} subtitle={DESCRIPTIONS[section]} />
      <PageBody>
        <Card>
          <Badge tone="warning">Planned for milestone {item.milestone}</Badge>
          <p className="mt-3 text-[15px] text-ink-muted">
            This section is part of the approved scope but isn&apos;t built yet. It appears in the navigation now so the
            structure of the workspace is visible from the start.
          </p>
        </Card>
      </PageBody>
    </>
  );
}
