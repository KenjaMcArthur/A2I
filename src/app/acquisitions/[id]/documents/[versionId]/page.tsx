import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AlertTriangle, ArrowRight, CheckCircle2, CircleHelp, XCircle } from "lucide-react";
import { PageBody, PageHero } from "@/components/ui/page-hero";
import { Card, SectionTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { CONFIDENCE_LABELS, FACT_STATUS_LABELS, SOURCE_TYPE_LABELS } from "@/lib/labels";
import { EDITOR_ROLES } from "@/security/access";
import { getCurrentUser } from "@/security/session";
import { chunkNoun, getReviewCounts, getVersionForReview, listDocuments } from "@/modules/documents/service";
import { ButtonLink } from "@/components/ui/button";
import { logDocumentView } from "@/modules/documents/originals";
import { listFactsForVersion, type VersionFact } from "@/modules/knowledge-base/queries";
import { getProfile } from "@/modules/knowledge-base/profile";
import { highlightSegments } from "@/modules/knowledge-base/quote";
import { formatNumber, slotKey } from "@/modules/knowledge-base/values";
import { FIELD_GROUPS, getField } from "@/modules/profile-fields/catalogue";
import { loadAcquisitionForPage } from "../../data";
import { FactActions } from "./fact-actions";
import { BulkApprove, BulkTick } from "@/components/bulk-approve";
import { approveFactsAction } from "@/modules/knowledge-base/actions";

const BULK_FORM = "approve-ticked-facts";

export default function ReviewPage({ params }: PageProps<"/acquisitions/[id]/documents/[versionId]">) {
  return (
    <Suspense fallback={<PageHero title="Review facts" subtitle="Loading…" />}>
      <Review params={params} />
    </Suspense>
  );
}

const statusTone = { PROPOSED: "warning", APPROVED: "good", REJECTED: "critical", SUPERSEDED: "neutral" } as const;

type GapNote = { topic: string; note: string; page: number | null };

async function Review({ params }: { params: Promise<{ id: string; versionId: string }> }) {
  const { id, versionId } = await params;
  const { acquisition, role } = await loadAcquisitionForPage(id);
  const user = await getCurrentUser();
  const version = await getVersionForReview(user.id, id, versionId);
  if (!version) notFound();
  await logDocumentView(user.id, id, { id: versionId, title: version.document.title });

  const [facts, profile, documents, counts] = await Promise.all([
    listFactsForVersion(user.id, id, versionId),
    getProfile(user.id, id),
    listDocuments(user.id, id),
    getReviewCounts(user.id, id),
  ]);
  // The next document with facts still waiting, so the person can go straight on to it.
  const next = documents
    .map((d) => ({ title: d.title, versionId: d.versions[0]?.id ?? "", count: counts.get(d.versions[0]?.id ?? "")?.toReview ?? 0 }))
    .find((d) => d.count > 0 && d.versionId !== versionId);
  const canEdit = EDITOR_ROLES.includes(role);
  const run = version.runs.find((r) => r.status === "SUCCEEDED");
  const conflictSlots = new Set(profile.fields.flatMap((f) => f.conflictSlots));
  const live = facts.filter((f) => f.status !== "SUPERSEDED");
  const count = (s: VersionFact["status"]) => live.filter((f) => f.status === s).length;
  const gaps = (run?.aiNotedGaps ?? []) as GapNote[];

  // Quotes to highlight on each page: every verified quote of a live fact.
  const quotesByPage = new Map<number, string[]>();
  for (const f of live) {
    for (const e of f.evidence) {
      if (!e.quoteVerified) continue;
      quotesByPage.set(e.chunk.index, [...(quotesByPage.get(e.chunk.index) ?? []), e.quote]);
    }
  }

  return (
    <>
      <PageHero
        eyebrow={`${acquisition.codeName} · Documents`}
        title={version.document.title}
        subtitle={`${version.fileName} · ${version.pageCount} ${chunkNoun(version)}`}
      />
      <PageBody>
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <Link href={`/acquisitions/${id}/documents`} className="text-teal-700 underline">
            ← All documents
          </Link>
          {run && run.provider === "spreadsheet-template" && (
            <span className="text-ink-muted">Read by code from a known workbook layout ({run.promptVersion}). No AI was used.</span>
          )}
          {run && run.provider !== "spreadsheet-template" && (
            <span className="text-ink-muted">
              Extracted by {run.provider} / {run.model} · prompt {run.promptVersion}
              {run.inputTokens !== null && ` · ${run.inputTokens} in / ${run.outputTokens} out tokens`}
              {run.estimatedCostUsd !== null && ` · about $${Number(run.estimatedCostUsd).toFixed(2)}`}
            </span>
          )}
        </div>

        <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
          {[
            { label: "Awaiting review", value: count("PROPOSED"), tone: "text-warning" },
            { label: "Approved", value: count("APPROVED"), tone: "text-good" },
            { label: "Rejected", value: count("REJECTED"), tone: "text-critical" },
            { label: "Missing required fields", value: profile.missing.length, tone: "text-ink" },
          ].map((s) => (
            <Card key={s.label} className="p-4">
              <div className={`text-2xl font-semibold ${s.tone}`}>{s.value}</div>
              <div className="text-sm text-ink-muted">{s.label}</div>
            </Card>
          ))}
        </div>

        {run && count("PROPOSED") === 0 && (
          <Card className="flex flex-wrap items-center justify-between gap-3">
            <p className="flex items-center gap-2 text-[15px] text-good">
              <CheckCircle2 className="size-4" aria-hidden /> Every fact in this document has been reviewed.
            </p>
            {next ? (
              <ButtonLink href={`/acquisitions/${id}/documents/${next.versionId}`}>
                Next: {next.title} ({next.count} to review)
                <ArrowRight className="size-4" aria-hidden />
              </ButtonLink>
            ) : (
              <ButtonLink href={`/acquisitions/${id}`} variant="secondary">
                No other document is waiting: see the company profile
                <ArrowRight className="size-4" aria-hidden />
              </ButtonLink>
            )}
          </Card>
        )}
        {run && count("PROPOSED") > 0 && next && (
          <p className="text-sm text-ink-muted">
            After this one:{" "}
            <Link href={`/acquisitions/${id}/documents/${next.versionId}`} className="text-teal-700 underline">
              {next.title} ({next.count} to review)
            </Link>
          </p>
        )}

        {!run && (
          <Card>
            <p className="text-[15px] text-ink-muted">This document hasn&apos;t been through extraction yet. Its contents are shown below.</p>
          </Card>
        )}

        {canEdit && count("PROPOSED") > 0 && <BulkApprove formId={BULK_FORM} noun="facts" action={approveFactsAction.bind(null, id)} />}

        <div className="grid gap-8 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <div className="flex flex-col gap-6">
            {FIELD_GROUPS.map((group) => {
              const inGroup = live.filter((f) => getField(f.fieldKey)?.group === group);
              if (inGroup.length === 0) return null;
              return (
                <Card key={group}>
                  <SectionTitle title={group} />
                  <ul className="divide-y divide-line">
                    {inGroup.map((fact) => (
                      <FactRow
                        key={fact.id}
                        fact={fact}
                        acquisitionId={id}
                        canEdit={canEdit}
                        inConflict={conflictSlots.has(slotKey(fact))}
                      />
                    ))}
                  </ul>
                </Card>
              );
            })}

            <Card>
              <SectionTitle
                title="Missing information"
                description="Required profile fields with no fact yet. Worked out by code from the field catalogue, not by AI."
              />
              {profile.missing.length === 0 ? (
                <p className="text-sm text-ink-muted">Every required field has at least one fact.</p>
              ) : (
                <ul className="flex flex-wrap gap-2">
                  {profile.missing.map((f) => (
                    <li key={f.key}>
                      <Badge tone="warning">{f.label}</Badge>
                    </li>
                  ))}
                </ul>
              )}
              {gaps.length > 0 && (
                <div className="mt-5">
                  <h3 className="text-sm font-semibold text-ink">
                    {run?.provider === "spreadsheet-template" ? "Checks by code" : "Gaps the AI noticed (not verified)"}
                  </h3>
                  <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-ink-muted">
                    {gaps.map((g, i) => (
                      <li key={i}>
                        <span className="font-medium text-ink">{g.topic}:</span> {g.note}
                        {g.page !== null && ` (page ${g.page})`}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </Card>
          </div>

          <div>
            <div className="lg:sticky lg:top-6">
              <Card className="p-0">
                <div className="border-b border-line px-5 py-3 text-sm font-semibold text-ink">Source document</div>
                <div className="max-h-[75vh] overflow-y-auto px-5 py-3">
                  {version.chunks.map((chunk) => (
                    <section key={chunk.id} id={`page-${chunk.index}`} className="scroll-mt-4 border-b border-line py-4 last:border-0">
                      <h3 className="mb-2 text-xs font-semibold tracking-wider text-ink-subtle uppercase">{chunk.locator}</h3>
                      <p className="text-sm leading-relaxed whitespace-pre-wrap text-ink-muted">
                        {highlightSegments(chunk.text, quotesByPage.get(chunk.index) ?? []).map((seg, i) =>
                          seg.highlighted ? (
                            <mark key={i} className="rounded bg-teal-50 px-0.5 text-ink">
                              {seg.text}
                            </mark>
                          ) : (
                            <span key={i}>{seg.text}</span>
                          ),
                        )}
                      </p>
                    </section>
                  ))}
                </div>
              </Card>
            </div>
          </div>
        </div>
      </PageBody>
    </>
  );
}

function FactRow({ fact, acquisitionId, canEdit, inConflict }: { fact: VersionFact; acquisitionId: string; canEdit: boolean; inConflict: boolean }) {
  const field = getField(fact.fieldKey);
  const verified = fact.evidence.length > 0 && fact.evidence.every((e) => e.quoteVerified);
  const display = formatNumber(fact.valueNumber, fact.unit) ?? fact.valueText;
  const review = fact.reviews[0];
  const calc = fact.calculation as { formula: string; inputs: Record<string, number>; note?: string } | null;

  return (
    <li className="py-4" data-testid={`fact-${fact.fieldKey}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="text-xs font-semibold tracking-wider text-ink-subtle uppercase">{field?.label ?? fact.fieldKey}</div>
          <div className="mt-0.5 text-base font-semibold text-ink">
            {display}
            {fact.period && <span className="ml-2 text-sm font-normal text-ink-muted">{fact.period}</span>}
          </div>
          {display !== fact.valueText && <div className="text-sm text-ink-muted">As stated: {fact.valueText}</div>}
          <Link href={`/acquisitions/${acquisitionId}/records/fact/${fact.id}`} className="text-xs text-teal-700 underline">
            Comments and history
          </Link>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <Badge tone={statusTone[fact.status]}>{FACT_STATUS_LABELS[fact.status]}</Badge>
          <Badge>{SOURCE_TYPE_LABELS[fact.sourceType]}</Badge>
          <Badge>{CONFIDENCE_LABELS[fact.confidence]}</Badge>
          {inConflict && (
            <Badge tone="critical">
              <AlertTriangle className="mr-1 size-3" aria-hidden />
              Conflicting values
            </Badge>
          )}
        </div>
      </div>

      {fact.evidence.map((ev) => (
        <blockquote key={ev.id} className="mt-2 border-l-2 border-line pl-3 text-sm text-ink-muted">
          &ldquo;{ev.quote}&rdquo;
          <div className="mt-1 flex items-center gap-2 text-xs">
            <a href={`#page-${ev.chunk.index}`} className="text-teal-700 underline">
              {ev.chunk.locator}
            </a>
            {ev.quoteVerified ? (
              <span className="inline-flex items-center gap-1 text-good">
                <CheckCircle2 className="size-3.5" aria-hidden /> Quote found in source
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-critical">
                <XCircle className="size-3.5" aria-hidden /> Quote not found in source: cannot be approved
              </span>
            )}
          </div>
        </blockquote>
      ))}

      {calc && (
        <div className="mt-2 rounded-lg bg-surface px-3 py-2 text-xs text-ink-muted" data-testid="calculation">
          <div>
            <span className="font-semibold text-ink">Calculation:</span> {calc.formula}
          </div>
          <div className="mt-0.5">
            Inputs:{" "}
            {Object.entries(calc.inputs)
              .map(([k, v]) => `${k} ${v.toLocaleString("en-GB")}`)
              .join(", ")}
          </div>
          {calc.note && <div className="mt-0.5">{calc.note}</div>}
        </div>
      )}

      {review && fact.status !== "PROPOSED" && (
        <p className="mt-2 inline-flex items-center gap-1 text-xs text-ink-muted">
          <CircleHelp className="size-3.5" aria-hidden />
          {FACT_STATUS_LABELS[fact.status]} by {review.reviewer.name}
          {review.reason && `: ${review.reason}`}
        </p>
      )}

      {canEdit && fact.status === "PROPOSED" && verified && !inConflict && (
        <div className="mt-3">
          <BulkTick formId={BULK_FORM} id={fact.id} label={field?.label ?? fact.fieldKey} />
        </div>
      )}

      {canEdit && fact.status === "PROPOSED" && (
        <FactActions
          acquisitionId={acquisitionId}
          factId={fact.id}
          fieldLabel={field?.label ?? fact.fieldKey}
          numeric={field?.type !== "text"}
          canApprove={verified}
          initial={{
            valueText: fact.valueText,
            valueNumber: fact.valueNumber === null ? "" : String(Number(fact.valueNumber)),
            period: fact.period ?? "",
          }}
        />
      )}
    </li>
  );
}
