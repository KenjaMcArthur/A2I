import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageBody, PageHero } from "@/components/ui/page-hero";
import { Card, SectionTitle } from "@/components/ui/card";
import { EDITOR_ROLES } from "@/security/access";
import { reviewIsDue } from "@/modules/acquisitions/retention";
import { loadAcquisitionForPage } from "../data";
import { DeletionLockForm, ReviewDateForm } from "./retention-forms";

export default function RetentionPage({ params }: PageProps<"/acquisitions/[id]/retention">) {
  return (
    <Suspense fallback={<PageHero title="Keep or delete" subtitle="Loading…" />}>
      <Retention params={params} />
    </Suspense>
  );
}

const dateFmt = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

async function Retention({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { acquisition, role } = await loadAcquisitionForPage(id);
  if (!EDITOR_ROLES.includes(role)) notFound();
  const { reviewOn, deletionLockReason } = acquisition;
  const due = reviewIsDue(reviewOn);

  return (
    <>
      <PageHero eyebrow={acquisition.codeName} title="Keep or delete" subtitle="How long this deal and its documents stay in A2IK. A2IK never deletes anything by itself." />
      <PageBody>
        <Card>
          <SectionTitle
            title={due ? "Time to decide" : "Review date"}
            description={reviewOn ? `${due ? "The review date was" : "A person decides again on"} ${dateFmt.format(reviewOn)}.` : "No review date is set."}
          />
          <p className="mb-4 text-[15px] text-ink">
            {due ? "Choose one: keep the deal by setting a new date, archive it, or delete it." : "On that day, My actions asks you to keep, archive or delete the deal."}
          </p>
          <ReviewDateForm acquisitionId={id} reviewOn={reviewOn?.toISOString().slice(0, 10) ?? ""} due={due} />
          <p className="mt-4 flex flex-wrap gap-4 text-sm">
            <Link href={`/acquisitions/${id}?view=summary`} className="text-teal-700 underline">
              Archive: record the Archived stage
            </Link>
            <Link href={`/acquisitions/${id}/delete`} className="text-critical underline">
              Delete this acquisition
            </Link>
          </p>
          <p className="mt-3 text-sm text-ink-muted">
            An archived deal keeps its documents, so set its next review date too. New deals start with a review after one year. That is only a
            starting point: how long real documents may be kept is a question for a solicitor or data protection adviser.
          </p>
        </Card>
        <Card>
          <SectionTitle title="Block deletion" description="For example during a dispute, when nothing may be lost." />
          <p className="mb-4 text-[15px] text-ink">
            {deletionLockReason ? (
              <>
                <strong>Deletion is blocked:</strong> {deletionLockReason}
              </>
            ) : (
              "Deletion is allowed. While it is blocked, neither the deal nor any of its documents can be deleted."
            )}
          </p>
          <DeletionLockForm acquisitionId={id} locked={deletionLockReason !== null} />
        </Card>
      </PageBody>
    </>
  );
}
