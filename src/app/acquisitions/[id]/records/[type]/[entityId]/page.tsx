import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageBody, PageHero } from "@/components/ui/page-hero";
import { Card, SectionTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { getCurrentUser } from "@/security/session";
import { getRecordHistory } from "@/modules/governance/register";
import { isRecordType, RECORD_TYPES } from "@/modules/collaboration/records";
import { CollaborationError, getDiscussion } from "@/modules/collaboration/service";
import { loadAcquisitionForPage } from "../../../data";
import { CommentForm, CompleteReviewForm, RequestReviewForm } from "./discussion";

export default function RecordPage({ params }: PageProps<"/acquisitions/[id]/records/[type]/[entityId]">) {
  return (
    <Suspense fallback={<PageHero title="Record" subtitle="Loading…" />}>
      <RecordView params={params} />
    </Suspense>
  );
}

const dateTime = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
const dateOnly = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

/** One record's comments, review requests and history (FR-14, FR-15). */
async function RecordView({ params }: { params: Promise<{ id: string; type: string; entityId: string }> }) {
  const { id, type, entityId } = await params;
  if (!isRecordType(type)) notFound();
  const { acquisition } = await loadAcquisitionForPage(id);
  const user = await getCurrentUser();
  let discussion;
  try {
    discussion = await getDiscussion(user.id, id, type, entityId);
  } catch (e) {
    if (e instanceof CollaborationError) notFound();
    throw e;
  }
  const history = await getRecordHistory(id, type, entityId);
  const { record } = discussion;

  return (
    <>
      <PageHero eyebrow={`${acquisition.codeName} · ${RECORD_TYPES[type].label}`} title={record.title} subtitle="Comments, review requests and every recorded change to this record." />
      <PageBody>
        <p className="text-sm">
          <Link href={record.whereHref} className="text-teal-700 underline">← {record.whereLabel}</Link>
        </p>

        <Card>
          <SectionTitle title="Review requests" />
          {discussion.requests.length === 0 ? (
            <p className="text-[15px] text-ink-muted">Nobody has been asked to review this yet.</p>
          ) : (
            <ul className="divide-y divide-line" aria-label="Review requests">
              {discussion.requests.map((r) => (
                <li key={r.id} className="py-3">
                  <div className="flex flex-wrap items-center gap-2 text-[15px] text-ink">
                    <Badge tone={r.status === "OPEN" ? "warning" : "good"}>{r.status === "OPEN" ? "Open" : "Reviewed"}</Badge>
                    {r.requestedBy} asked {r.assignee}
                    {r.dueOn && <span className="text-sm text-ink-muted">by {dateOnly.format(r.dueOn)}</span>}
                  </div>
                  {r.note && <p className="mt-1 text-sm text-ink-muted">{r.note}</p>}
                  {r.status === "DONE" && r.doneAt && (
                    <p className="mt-1 text-sm text-ink-muted">
                      Reviewed {dateTime.format(r.doneAt)}{r.doneNote ? `: ${r.doneNote}` : ""}
                    </p>
                  )}
                  {r.status === "OPEN" && r.isMine && <CompleteReviewForm acquisitionId={id} requestId={r.id} />}
                </li>
              ))}
            </ul>
          )}
          {discussion.canCollaborate && discussion.people.length > 0 && (
            <div className="mt-4 border-t border-line pt-4">
              <RequestReviewForm acquisitionId={id} type={type} id={entityId} people={discussion.people} />
            </div>
          )}
        </Card>

        <Card>
          <SectionTitle title="Comments" description={`${discussion.comments.length} ${discussion.comments.length === 1 ? "comment" : "comments"}`} />
          {discussion.comments.length > 0 && (
            <ul className="mb-4 divide-y divide-line" aria-label="Comments">
              {discussion.comments.map((c) => (
                <li key={c.id} className="py-3">
                  <div className="text-sm text-ink-muted">
                    <span className="font-medium text-ink">{c.author}</span> · {dateTime.format(c.at)}
                    {c.mentions.length > 0 && <> · mentioned {c.mentions.map((m) => `@${m}`).join(", ")}</>}
                  </div>
                  <p className="mt-1 text-[15px] whitespace-pre-line text-ink">{c.body}</p>
                </li>
              ))}
            </ul>
          )}
          {discussion.canCollaborate ? (
            <CommentForm acquisitionId={id} type={type} id={entityId} people={discussion.people} />
          ) : (
            <p className="text-sm text-ink-muted">Viewers can read comments but not add them.</p>
          )}
        </Card>

        <Card>
          <SectionTitle title="History" />
          {history.length === 0 ? (
            <p className="text-[15px] text-ink-muted">No recorded changes yet.</p>
          ) : (
            <ol className="relative space-y-4 border-l border-line pl-5" aria-label="History">
              {history.map((r) => (
                <li key={r.id}>
                  <div className="font-medium text-ink">{r.label}</div>
                  {r.detail && <div className="text-sm text-ink-muted">{r.detail}</div>}
                  <div className="text-xs text-ink-muted">
                    {dateTime.format(r.at)}
                    {r.who && ` · ${r.who}`}
                  </div>
                </li>
              ))}
            </ol>
          )}
        </Card>
      </PageBody>
    </>
  );
}
