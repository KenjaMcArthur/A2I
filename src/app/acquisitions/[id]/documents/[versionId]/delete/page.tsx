import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageBody, PageHero } from "@/components/ui/page-hero";
import { Card, SectionTitle } from "@/components/ui/card";
import { AccessDeniedError } from "@/security/access";
import { getCurrentUser } from "@/security/session";
import { getDocumentDeletion } from "@/modules/documents/delete";
import { loadAcquisitionForPage } from "../../../data";
import { DeletionBlocked } from "../../../retention/deletion-blocked";
import { DeleteDocumentForm } from "./delete-document-form";

export default function DeleteDocumentPage({ params }: PageProps<"/acquisitions/[id]/documents/[versionId]/delete">) {
  return (
    <Suspense fallback={<PageHero title="Delete document" subtitle="Loading…" />}>
      <DeleteDocument params={params} />
    </Suspense>
  );
}

async function DeleteDocument({ params }: { params: Promise<{ id: string; versionId: string }> }) {
  const { id, versionId } = await params;
  const { acquisition } = await loadAcquisitionForPage(id);
  const user = await getCurrentUser();
  let deletion;
  try {
    deletion = await getDocumentDeletion(user.id, id, versionId);
  } catch (e) {
    if (e instanceof AccessDeniedError) notFound(); // people who can't delete get the same "not found" as anyone without access
    throw e;
  }
  if (!deletion) notFound();
  const approved = deletion.groups.flatMap((g) => g.rows).filter((r) => r.approved).length;

  return (
    <>
      <PageHero eyebrow={acquisition.codeName} title="Delete document" subtitle="This permanently removes the document and what rests on it alone." />
      <PageBody>
        <Card className="border-critical/40">
          <SectionTitle title={`Delete "${deletion.title}"?`} description={`${deletion.fileName}. This can't be undone.`} />
          {deletion.groups.length === 0 ? (
            <p className="text-[15px] text-ink">No facts or other records rest on this document.</p>
          ) : (
            <>
              <p className="text-[15px] text-ink">
                These records have no other source, so they are deleted too.{" "}
                <strong>{approved === 0 ? "None of them is approved." : `${approved} ${approved === 1 ? "is" : "are"} approved.`}</strong>
              </p>
              <ul aria-label="What will be deleted" className="mt-3 flex flex-col gap-2 text-[15px] text-ink">
                {deletion.groups.map((g) => {
                  const approvedRows = g.rows.filter((r) => r.approved);
                  return (
                    <li key={g.label}>
                      {g.label}: {g.rows.length} ({approvedRows.length} approved)
                      {approvedRows.length > 0 && (
                        <details className="mt-1 text-sm text-ink-muted">
                          <summary className="cursor-pointer text-teal-700">Show the approved ones</summary>
                          <ul className="mt-1 max-h-60 list-disc overflow-auto pl-5">
                            {approvedRows.map((r) => (
                              <li key={r.id}>{r.title}</li>
                            ))}
                          </ul>
                        </details>
                      )}
                    </li>
                  );
                })}
              </ul>
            </>
          )}
          <p className="mt-3 text-sm text-ink-muted">
            Records that also cite another document stay. Due diligence answers that lose all their facts go back for acceptance, plan activities
            that came from a deleted record are flagged, and approvals of the plan, the investment envelope or the deck may need giving again. The
            locked investment case keeps its wording. The
            audit trail keeps the document&apos;s title and who deleted it.
          </p>
          <div className="mt-5">
            {acquisition.deletionLockReason ? (
              <DeletionBlocked acquisitionId={id} reason={acquisition.deletionLockReason} />
            ) : (
              <DeleteDocumentForm acquisitionId={id} versionId={versionId} title={deletion.title} />
            )}
          </div>
          <Link href={`/acquisitions/${id}/documents`} className="mt-4 inline-block text-sm text-teal-700 underline">
            Cancel and go back
          </Link>
        </Card>
      </PageBody>
    </>
  );
}
