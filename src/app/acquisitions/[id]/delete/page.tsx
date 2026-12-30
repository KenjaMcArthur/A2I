import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageBody, PageHero } from "@/components/ui/page-hero";
import { Card, SectionTitle } from "@/components/ui/card";
import { AccessDeniedError } from "@/security/access";
import { getCurrentUser } from "@/security/session";
import { getDeletionSummary } from "@/modules/acquisitions/service";
import { loadAcquisitionForPage } from "../data";
import { DeletionBlocked } from "../retention/deletion-blocked";
import { DeleteForm } from "./delete-form";

export default function DeletePage({ params }: PageProps<"/acquisitions/[id]/delete">) {
  return (
    <Suspense fallback={<PageHero title="Delete acquisition" subtitle="Loading…" />}>
      <Delete params={params} />
    </Suspense>
  );
}

async function Delete({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { acquisition } = await loadAcquisitionForPage(id);
  const user = await getCurrentUser();
  let summary;
  try {
    summary = await getDeletionSummary(user.id, id);
  } catch (e) {
    // Viewers and functional leads can't delete; they get the same "not found" as anyone without access.
    if (e instanceof AccessDeniedError) notFound();
    throw e;
  }
  const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

  return (
    <>
      <PageHero eyebrow={acquisition.codeName} title="Delete acquisition" subtitle="This permanently removes the acquisition and everything in it." />
      <PageBody>
        <Card className="border-critical/40">
          <SectionTitle title={`Delete ${acquisition.codeName}?`} description="This can't be undone." />
          <p className="text-[15px] text-ink">Everything in this acquisition is deleted for everyone who can see it:</p>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-[15px] text-ink" aria-label="What will be deleted">
            <li>{plural(summary.documents, "document", "documents")} and their stored files</li>
            <li>{plural(summary.facts, "fact", "facts")} with their evidence and review decisions</li>
            <li>Assessments: thesis, findings, {plural(summary.risks, "risk", "risks")}, maturity and due diligence questions</li>
            <li>Integration plan: mandate, operating model, {plural(summary.activities, "activity", "activities")}, Day 1 readiness, obligations and handover</li>
            <li>Value creation: {plural(summary.opportunities, "growth initiative", "growth initiatives")}, business cases, envelope and roadmap</li>
            <li>Approvals, and access for {plural(summary.members, "member", "members")}</li>
          </ul>
          <p className="mt-3 text-sm text-ink-muted">
            Decks are made on request and never stored, so there are none to delete. The audit trail keeps a record of who deleted it and when.
          </p>
          {/* Backups made before today still hold the deal until they are removed. */}
          <p className="mt-2 text-sm text-ink-muted">Backups made earlier still hold it, encrypted, until they are removed as set under Settings.</p>
          <div className="mt-5">
            {acquisition.deletionLockReason ? (
              <DeletionBlocked acquisitionId={id} reason={acquisition.deletionLockReason} />
            ) : (
              <DeleteForm acquisitionId={id} codeName={acquisition.codeName} />
            )}
          </div>
          <Link href={`/acquisitions/${id}`} className="mt-4 inline-block text-sm text-teal-700 underline">
            Cancel and go back
          </Link>
        </Card>
      </PageBody>
    </>
  );
}
