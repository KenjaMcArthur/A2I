import { Suspense } from "react";
import { isNoRecordedAnswer } from "@/ai/types";
import Link from "next/link";
import { ArrowRight, CheckCircle2, FileText } from "lucide-react";
import { PageBody, PageHero } from "@/components/ui/page-hero";
import { Card, SectionTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { RUN_STATUS_LABELS } from "@/lib/labels";
import { EDITOR_ROLES } from "@/security/access";
import { getCurrentUser } from "@/security/session";
import { chunkNoun, getReviewCounts, isSpreadsheet, listDocuments } from "@/modules/documents/service";
import { loadAcquisitionForPage } from "../data";
import { UploadForm } from "./upload-form";
import { ExtractButton } from "./extract-button";
import { ExtractAllButton } from "./extract-all-button";
import { ConfidentialitySelect } from "./confidentiality-select";
import { CONFIDENTIALITY_LABELS } from "@/security/stage-permissions";

export default function DocumentsPage({ params }: PageProps<"/acquisitions/[id]/documents">) {
  return (
    <Suspense fallback={<PageHero title="Documents" subtitle="Loading…" />}>
      <Documents params={params} />
    </Suspense>
  );
}

const dateFormat = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

async function Documents({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { acquisition, role } = await loadAcquisitionForPage(id);
  const user = await getCurrentUser();
  const [documents, counts] = await Promise.all([listDocuments(user.id, id), getReviewCounts(user.id, id)]);
  const canEdit = EDITOR_ROLES.includes(role);
  const hasDocuments = documents.length > 0;

  // What to do next: read the documents that haven't been read, then review what was found.
  // A document with no recorded AI answer would only fail again, so it isn't offered for reading.
  const noRecording = (d: (typeof documents)[number]) => isNoRecordedAnswer(d.versions[0]?.runs[0]?.status === "FAILED" ? d.versions[0].runs[0].error : null);
  const unread = documents.filter((d) => d.versions[0] && !d.versions[0].runs.some((r) => r.status === "SUCCEEDED") && !noRecording(d));
  const unreadable = documents.filter(noRecording).length;
  // Start with the document that has the most to review (usually the Information Memorandum).
  const toReview = documents
    .map((d) => ({ title: d.title, versionId: d.versions[0]?.id, count: counts.get(d.versions[0]?.id ?? "")?.toReview ?? 0 }))
    .filter((d) => d.count > 0)
    .sort((a, b) => b.count - a.count);
  const factsToReview = toReview.reduce((sum, d) => sum + d.count, 0);

  return (
    <>
      <PageHero
        eyebrow={acquisition.codeName}
        title="Documents"
        subtitle="Upload acquisition documents, extract facts with AI, and review every fact against its source."
      />
      <PageBody>
        {/* Empty deal: upload on top, library below. Once there are documents: library on the left, next steps and
            "Upload more documents" on the right. Only the CSS classes change between the two. The upload form keeps its
            place in this tree, because React would otherwise recreate it after the first file of a batch and lose its results. */}
        <div className={hasDocuments ? "grid items-start gap-8 xl:grid-cols-[minmax(0,1fr)_360px]" : "grid gap-8"}>
          <div className={hasDocuments ? "flex min-w-0 flex-col gap-8 xl:order-last" : "min-w-0"}>
            {hasDocuments && (
              <Card>
                <SectionTitle title="Next steps" />
                <div className="flex flex-col gap-4">
                  {toReview.length > 0 ? (
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <p className="text-[15px] text-ink">
                        <strong>{factsToReview}</strong> {factsToReview === 1 ? "fact is" : "facts are"} waiting for your review in{" "}
                        {toReview.length} {toReview.length === 1 ? "document" : "documents"}. Check each against its source, then approve or reject it.
                      </p>
                      <ButtonLink href={`/acquisitions/${id}/documents/${toReview[0].versionId}`}>
                        Review {toReview[0].title} ({toReview[0].count})
                        <ArrowRight className="size-4" aria-hidden />
                      </ButtonLink>
                    </div>
                  ) : (
                    unread.length < documents.length && (
                      <p className="flex items-center gap-2 text-[15px] text-good">
                        <CheckCircle2 className="size-4" aria-hidden /> Every fact found so far has been reviewed.
                      </p>
                    )
                  )}
                  {unreadable > 0 && (
                    <p className="text-sm text-ink-muted">
                      {unreadable} {unreadable === 1 ? "document has" : "documents have"} no recorded AI answer for facts, so {unreadable === 1 ? "it stays" : "they stay"} in
                      the library unread. Business Analysis and the obligations register can still use {unreadable === 1 ? "it" : "them"} where an answer was recorded for
                      that step.
                    </p>
                  )}
                  {unread.length > 0 && (
                    <div className="flex flex-col gap-2">
                      <p className="text-[15px] text-ink-muted">
                        {unread.length} {unread.length === 1 ? "document hasn't" : "documents haven't"} been read yet.
                      </p>
                      {canEdit && (
                        <ExtractAllButton
                          acquisitionId={id}
                          documents={unread.map((d) => ({ versionId: d.versions[0].id, title: d.title }))}
                        />
                      )}
                    </div>
                  )}
                </div>
              </Card>
            )}

            {canEdit && (
              <Card>
                <SectionTitle
                  title={hasDocuments ? "Upload more documents" : "Upload documents"}
                  description="PDF and Word documents, or Excel in the A2IK financial data template. Each one is read as soon as it's uploaded. Use synthetic or authorised public documents only, never real deal material."
                />
                <UploadForm acquisitionId={id} narrow={hasDocuments} />
              </Card>
            )}
          </div>

          <Card>
            <SectionTitle title="Document library" description={`${documents.length} document${documents.length === 1 ? "" : "s"}`} />
            {documents.length === 0 ? (
              <p className="text-[15px] text-ink-muted">
                No documents yet. Upload everything you have for this acquisition above: A2IK reads each document as it arrives
                and proposes facts, with the exact quote they came from, for you to approve.
              </p>
            ) : (
              <>
              {canEdit && (
                <p className="flex flex-wrap gap-4 text-sm">
                  <Link href={`/acquisitions/${id}/documents/access`} className="text-teal-700 underline">
                    See who opened which document
                  </Link>
                  <Link href={`/acquisitions/${id}/retention`} className="text-teal-700 underline">
                    How long to keep this deal
                  </Link>
                </p>
              )}
              <ul className="divide-y divide-line">
                {documents.map((doc) => {
                  const version = doc.versions[0];
                  const run = version?.runs[0];
                  const count = counts.get(version.id);
                  return (
                    <li key={doc.id} className="flex flex-wrap items-center justify-between gap-4 py-4">
                      <div className="flex min-w-0 items-start gap-3">
                        <FileText className="mt-0.5 size-5 shrink-0 text-teal-700" aria-hidden />
                        <div className="min-w-0">
                          <div className="font-semibold text-ink">{doc.title}</div>
                          <div className="mt-0.5 text-sm text-ink-muted">
                            {version.fileName} · {version.pageCount} {chunkNoun(version)} · uploaded {dateFormat.format(version.createdAt)}
                          </div>
                          <div className="mt-2 flex flex-wrap gap-2">
                            <Badge tone="good">Parsed</Badge>
                            {run && run.status === "FAILED" && isNoRecordedAnswer(run.error) ? (
                              <Badge>No recorded answer for facts</Badge>
                            ) : run ? (
                              <Badge tone={run.status === "SUCCEEDED" ? "teal" : run.status === "FAILED" ? "critical" : "warning"}>
                                Extraction: {RUN_STATUS_LABELS[run.status]}
                              </Badge>
                            ) : (
                              <Badge>Not extracted yet</Badge>
                            )}
                            {count && count.toReview > 0 && <Badge tone="warning">{count.toReview} to review</Badge>}
                            {count && count.toReview === 0 && <Badge tone="good">All {count.total} reviewed</Badge>}
                          </div>
                          {canEdit ? (
                            <ConfidentialitySelect acquisitionId={id} documentId={doc.id} title={doc.title} value={doc.confidentiality} />
                          ) : (
                            <p className="mt-2 text-xs text-ink-muted">Who can see it: {CONFIDENTIALITY_LABELS[doc.confidentiality]}</p>
                          )}
                          <p className="mt-2 flex gap-4 text-sm">
                            {/* A plain link, not <Link>: Next.js would fetch a <Link> in advance, which would log an opening that never happened. */}
                            <a className="text-teal-700 underline" href={`/acquisitions/${id}/documents/${version.id}/file`} target="_blank" rel="noopener" aria-label={`Open the original of ${doc.title}`}>
                              Open original
                            </a>
                            {canEdit && (
                              <Link className="text-critical underline" href={`/acquisitions/${id}/documents/${version.id}/delete`} aria-label={`Delete ${doc.title}`}>
                                Delete
                              </Link>
                            )}
                          </p>
                          {run?.status === "FAILED" && run.error && !isNoRecordedAnswer(run.error) && (
                            <p className="mt-1 text-xs text-critical">Last run failed: {run.error}</p>
                          )}
                        </div>
                      </div>
                      <div className="ml-auto flex items-start gap-3">
                        {run?.status === "SUCCEEDED" && (
                          <ButtonLink href={`/acquisitions/${id}/documents/${version.id}`} variant={count?.toReview ? "primary" : "secondary"}>
                            {count?.toReview ? `Review ${count.toReview} ${count.toReview === 1 ? "fact" : "facts"}` : "Review facts"}
                          </ButtonLink>
                        )}
                        {canEdit && (
                          <ExtractButton acquisitionId={id} versionId={version.id} again={run?.status === "SUCCEEDED"} spreadsheet={isSpreadsheet(version)} />
                        )}
                        {!run && !canEdit && (
                          <Link className="text-sm text-teal-700 underline" href={`/acquisitions/${id}/documents/${version.id}`}>
                            View document
                          </Link>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
              </>
            )}
          </Card>
        </div>
      </PageBody>
    </>
  );
}
