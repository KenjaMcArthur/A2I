import { Suspense } from "react";
import Link from "next/link";
import { AlertTriangle, CheckCircle2 } from "lucide-react";
import { PageBody, PageHero } from "@/components/ui/page-hero";
import { Card, SectionTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { CONFIDENCE_LABELS } from "@/lib/labels";
import { EDITOR_ROLES } from "@/security/access";
import { getCurrentUser } from "@/security/session";
import { getAssessment, getDdOptions, type Assessment, type CitationView } from "@/modules/assessment/queries";
import { ANSWER_ROLES } from "@/modules/assessment/dd";
import { MATURITY_LEVELS, RISK_SCORING, maturityLabel } from "@/modules/assessment/library";
import { getField } from "@/modules/profile-fields/catalogue";
import { loadAcquisitionForPage } from "../data";
import { CaseTab } from "./case-tab";
import { getInvestmentCase } from "@/modules/investment-case/queries";
import { FinancialsTab } from "./financials-tab";
import { AdjustmentsSection } from "./adjustments-section";
import { getAdjustments } from "@/modules/knowledge-base/adjustments";
import { getFinancials } from "@/modules/knowledge-base/financials";
import { AddMissingDdButton, ApproveReject, DdQuestionControls, MaturityReview, ProposeButton, RiskReview, StartDdButton } from "./review-controls";
import { BulkApprove, BulkTick } from "@/components/bulk-approve";
import { approveTickedAction } from "@/modules/assessment/actions";
import { AcceptRisk, ObligationReview, ProposeObligations } from "./obligation-controls";
import { getObligations, obligationSourceDocuments, type ObligationView } from "@/modules/planning/obligations";

/**
 * Business Analysis (milestone 3): investment thesis, due diligence, findings and risks, and maturity.
 * Summary first, detail behind tabs (progressive disclosure). Scores and percentages come from tested code.
 */
const TABS = [
  { key: "thesis", label: "Investment thesis" },
  { key: "case", label: "Investment case" },
  { key: "financials", label: "Financials" },
  { key: "dd", label: "Due diligence" },
  { key: "risks", label: "Findings and risks" },
  { key: "maturity", label: "Maturity" },
  { key: "obligations", label: "Obligations" },
] as const;
type Tab = (typeof TABS)[number]["key"];

const statusTone = { PROPOSED: "warning", APPROVED: "good", REJECTED: "critical", SUPERSEDED: "neutral" } as const;
const statusLabel = { PROPOSED: "Proposed", APPROVED: "Approved", REJECTED: "Rejected", SUPERSEDED: "Superseded" } as const;
const bandTone = { HIGH: "critical", MEDIUM: "warning", LOW: "good" } as const;
const ddTone = { OPEN: "neutral", ANSWERED: "warning", ACCEPTED: "good", NOT_APPLICABLE: "neutral" } as const;
const ddLabel = { OPEN: "Open", ANSWERED: "Answered, awaiting acceptance", ACCEPTED: "Accepted", NOT_APPLICABLE: "Not applicable" } as const;

export default function AnalysisPage({ params, searchParams }: PageProps<"/acquisitions/[id]/analysis">) {
  return (
    <Suspense fallback={<PageHero title="Business Analysis" subtitle="Loading…" />}>
      <Analysis params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Analysis({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { id } = await params;
  const requested = (await searchParams).tab;
  const tab: Tab = TABS.some((t) => t.key === requested) ? (requested as Tab) : "thesis";
  const { acquisition, role } = await loadAcquisitionForPage(id);
  const user = await getCurrentUser();
  const [a, options, obligations, obligationDocs, financials, adjustments, investmentCase] = await Promise.all([
    getAssessment(user.id, id),
    getDdOptions(user.id, id),
    getObligations(user.id, id),
    obligationSourceDocuments(user.id, id),
    tab === "financials" ? getFinancials(user.id, id) : null,
    tab === "financials" ? getAdjustments(user.id, id) : null,
    tab === "case" ? getInvestmentCase(user.id, id) : null,
  ]);
  const canEdit = EDITOR_ROLES.includes(role);

  const objectives = a.thesis.filter((t) => t.kind === "OBJECTIVE");
  const approvedRisks = a.risks.filter((r) => r.status === "APPROVED");
  const awaiting = [...a.thesis, ...a.findings, ...a.risks].filter((r) => r.status === "PROPOSED").length + a.maturity.reduce((n, m) => n + m.proposals.length, 0);

  return (
    <>
      <PageHero
        eyebrow={acquisition.codeName}
        title="Business Analysis"
        subtitle="Investment thesis, due diligence, findings, risks and operational maturity, each linked to its evidence."
      />
      <PageBody>
        <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
          {[
            { label: "Thesis objectives approved", value: `${objectives.filter((o) => o.status === "APPROVED").length} of ${objectives.length}` },
            { label: "Due diligence complete", value: a.ddCompleteness.percent === null ? "Not started" : `${a.ddCompleteness.percent}%` },
            { label: "High risks (approved)", value: String(approvedRisks.filter((r) => r.band === "HIGH").length) },
            { label: "Awaiting your review", value: String(awaiting) },
          ].map((s) => (
            <Card key={s.label} className="p-4">
              <div className="text-2xl font-semibold text-ink">{s.value}</div>
              <div className="text-sm text-ink-muted">{s.label}</div>
            </Card>
          ))}
        </div>

        {canEdit && (
          <Card>
            <SectionTitle
              title="Propose from documents"
              description="Reads each Word or PDF document that hasn't been through this step and proposes thesis items, findings, risks and maturity ratings, each with exact quotes checked by code. Recorded AI answers only (no paid AI): documents without a recording are skipped. Nothing is approved until you approve it."
            />
            <ProposeButton acquisitionId={id} />
          </Card>
        )}

        <nav aria-label="Analysis sections" className="flex flex-wrap gap-2 border-b border-line">
          {TABS.map((t) => (
            <Link
              key={t.key}
              href={`/acquisitions/${id}/analysis?tab=${t.key}`}
              aria-current={t.key === tab ? "page" : undefined}
              className={cn(
                "-mb-px border-b-2 px-4 py-2 text-sm font-semibold",
                t.key === tab ? "border-teal-700 text-teal-800" : "border-transparent text-ink-muted hover:text-ink",
              )}
            >
              {t.label}
            </Link>
          ))}
        </nav>

        {tab === "thesis" && <ThesisTab a={a} id={id} canEdit={canEdit} />}
        {investmentCase && <CaseTab c={investmentCase} id={id} />}
        {financials && <FinancialsTab f={financials} id={id} />}
        {financials && adjustments && <AdjustmentsSection data={adjustments} id={id} canEdit={canEdit} periods={financials.periods} />}
        {tab === "dd" && <DdTab a={a} id={id} canEdit={canEdit} canAnswer={ANSWER_ROLES.includes(role)} options={options} />}
        {tab === "risks" && <RisksTab a={a} id={id} canEdit={canEdit} isPd={role === "PORTFOLIO_DIRECTOR"} />}
        {tab === "maturity" && <MaturityTab a={a} id={id} canEdit={canEdit} />}
        {tab === "obligations" && <ObligationsTab obligations={obligations} documents={obligationDocs} id={id} canEdit={canEdit} />}
      </PageBody>
    </>
  );
}

function Citations({ citations, id }: { citations: CitationView[]; id: string }) {
  return (
    <ul className="mt-2 space-y-1">
      {citations.map((c, i) => (
        <li key={i} className="text-sm text-ink-muted">
          {c.quoteVerified ? (
            <CheckCircle2 className="mr-1 inline size-4 text-good" aria-label="Quote verified" />
          ) : (
            <AlertTriangle className="mr-1 inline size-4 text-critical" aria-label="Quote not found in source" />
          )}
          &ldquo;{c.quote}&rdquo;{" "}
          <Link href={`/acquisitions/${id}/documents/${c.versionId}`} className="text-teal-700 underline">
            {c.documentTitle}, {c.locator}
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** The tick box for batch approval: only on proposed records whose quotes were all found in the source. */
function Tick({ form, record }: { form: string; record: { id: string; title: string; status: string; citations: CitationView[] } }) {
  if (record.status !== "PROPOSED" || record.citations.length === 0 || !record.citations.every((c) => c.quoteVerified)) return null;
  return <div className="mt-2"><BulkTick formId={form} id={record.id} label={record.title} /></div>;
}

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="text-[15px] text-ink-muted">{children}</p>;
}

function ThesisTab({ a, id, canEdit }: { a: Assessment; id: string; canEdit: boolean }) {
  if (a.thesis.length === 0) return <Card><Empty>No thesis items yet. Upload the investment thesis document, then propose from documents.</Empty></Card>;
  const groups = [
    { kind: "RATIONALE", title: "Rationale", description: "Why the acquirer is buying." },
    { kind: "OBJECTIVE", title: "Objectives", description: "What the acquirer wants to achieve, and how success is measured. Each objective shows whether the 100-day plan or an approved growth initiative addresses it." },
    { kind: "ASSUMPTION", title: "Key assumptions", description: "What must be true. Diligence findings can challenge them." },
  ] as const;
  return (
    <>
      {canEdit && a.thesis.some((t) => t.status === "PROPOSED") && <BulkApprove formId="approve-ticked-thesis" noun="thesis items" action={approveTickedAction.bind(null, id, "thesis")} />}
      {groups.map((g) => {
        const items = a.thesis.filter((t) => t.kind === g.kind);
        if (items.length === 0) return null;
        return (
          <Card key={g.kind}>
            <SectionTitle title={g.title} description={g.description} />
            <ul className="divide-y divide-line">
              {items.map((t) => (
                <li key={t.id} className="py-4" data-testid="thesis-item">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-ink">{t.title}</span>
                    <Badge tone={statusTone[t.status]}>{statusLabel[t.status]}</Badge>
                    {t.kind === "OBJECTIVE" && t.inPlan && <Badge tone="good">In the 100-day plan</Badge>}
                    {t.kind === "OBJECTIVE" && t.inGrowth && <Badge tone="good">In the growth plan</Badge>}
                    {t.kind === "OBJECTIVE" && !t.inPlan && !t.inGrowth && <Badge tone="warning">Not yet addressed by a plan</Badge>}
                  </div>
                  <p className="mt-1 text-sm text-ink-muted">{t.detail}</p>
                  {t.successMeasure && <p className="mt-1 text-sm text-ink"><span className="font-medium">Success measure:</span> {t.successMeasure}</p>}
                  <Citations citations={t.citations} id={id} />
                  {canEdit && <Tick form="approve-ticked-thesis" record={t} />}
                  {canEdit && t.status === "PROPOSED" && (
                    <ApproveReject acquisitionId={id} kind="thesis" id={t.id} title={t.title} verified={t.citations.every((c) => c.quoteVerified)} />
                  )}
                </li>
              ))}
            </ul>
          </Card>
        );
      })}
    </>
  );
}

function DdTab({ a, id, canEdit, canAnswer, options }: { a: Assessment; id: string; canEdit: boolean; canAnswer: boolean; options: Awaited<ReturnType<typeof getDdOptions>> }) {
  if (!a.ddStarted) {
    return (
      <Card>
        <Empty>{a.ddMissing.total} questions across all 16 workstreams are ready to add from the A2IK question library. Only the {a.ddMissing.critical} critical ones must be closed before the plan can be approved; the rest can be answered as information arrives.</Empty>
        {canEdit && <div className="mt-4"><StartDdButton acquisitionId={id} /></div>}
      </Card>
    );
  }
  const factOptions = options.facts.map((f) => ({ id: f.id, label: `${getField(f.fieldKey)?.label ?? f.fieldKey}: ${f.valueText}${f.period ? ` (${f.period})` : ""}` }));
  return (
    <>
      <Card>
        <SectionTitle title="Completeness by workstream" description="A question is complete when its answer is accepted, or it is marked not applicable. Worked out by code." />
        <table className="w-full text-sm">
          <thead className="text-left text-ink-subtle">
            <tr><th className="py-2 pr-3">Workstream</th><th className="px-3">Complete</th><th className="px-3">Awaiting acceptance</th><th className="px-3">Critical outstanding</th><th className="px-3">Overdue</th></tr>
          </thead>
          <tbody className="divide-y divide-line">
            {a.ddByWorkstream.map((w) => (
              <tr key={w.workstream} data-testid={`dd-${w.workstream}`}>
                <td className="py-2 font-medium text-ink">{w.name}</td>
                <td className="px-3">{w.percent}% ({w.complete} of {w.total})</td>
                <td className="px-3">{w.answered}</td>
                <td className="px-3">{w.criticalOutstanding}</td>
                <td className="px-3">{w.overdue}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
      {canEdit && a.ddMissing.total > 0 && (
        <Card>
          <SectionTitle title="Questions not in this deal yet" />
          <AddMissingDdButton acquisitionId={id} total={a.ddMissing.total} critical={a.ddMissing.critical} />
        </Card>
      )}
      {a.ddByWorkstream.map((w) => (
        <Card key={w.workstream}>
          <details data-testid={`dd-questions-${w.workstream}`}>
            <summary className="cursor-pointer font-semibold text-ink">
              {w.workstream} {w.name}
              <span className="ml-2 text-sm font-normal text-ink-muted">
                {w.complete} of {w.total} complete{w.criticalOutstanding > 0 ? `, ${w.criticalOutstanding} critical outstanding` : ""}
              </span>
            </summary>
            <ul className="mt-2 divide-y divide-line">
              {a.questions.filter((q) => q.workstream === w.workstream).map((q) => (
                <li key={q.id} className="py-4" data-testid={`question-${q.libraryKey}`}>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-semibold text-ink-subtle">{q.libraryKey}</span>
                    {q.priority === "CRITICAL" && <Badge tone="critical">Critical</Badge>}
                    {q.priority === "HIGH" && <Badge tone="warning">High</Badge>}
                    <Badge tone={ddTone[q.status]}>{ddLabel[q.status]}</Badge>
                    {q.owner && <span className="text-xs text-ink-muted">Owner: {q.owner.name}</span>}
                    {q.dueDate && <span className="text-xs text-ink-muted">Due {q.dueDate.toISOString().slice(0, 10)}</span>}
                  </div>
                  <p className="mt-1 font-medium text-ink">{q.text}</p>
                  {q.guidance && <p className="text-sm text-ink-subtle">{q.guidance}</p>}
                  {q.answer && (
                    <div className="mt-2 rounded-lg bg-surface p-3 text-sm text-ink">
                      {q.answer}
                      {q.supportingFacts.length > 0 && (
                        <p className="mt-1 text-ink-muted">Evidence: {q.supportingFacts.map((f) => `${getField(f.fieldKey)?.label ?? f.fieldKey}: ${f.valueText}`).join("; ")}</p>
                      )}
                      {q.answeredBy && <p className="mt-1 text-xs text-ink-subtle">Answered by {q.answeredBy.name}{q.acceptedBy ? `, accepted by ${q.acceptedBy.name}` : ""}</p>}
                    </div>
                  )}
                  <DdQuestionControls
                    acquisitionId={id}
                    id={q.id}
                    status={q.status}
                    canAnswer={canAnswer}
                    canAccept={canEdit}
                    facts={factOptions}
                    members={options.members}
                    initial={{ answer: q.answer ?? "", factIds: q.supportingFacts.map((f) => f.id), ownerId: q.owner?.id ?? "", dueDate: q.dueDate?.toISOString().slice(0, 10) ?? "" }}
                  />
                </li>
              ))}
            </ul>
          </details>
        </Card>
      ))}
    </>
  );
}

function RisksTab({ a, id, canEdit, isPd }: { a: Assessment; id: string; canEdit: boolean; isPd: boolean }) {
  const bands = RISK_SCORING.bands.map((b) => `${b.label} ${b.min} to ${b.max}`).join(", ");
  return (
    <>
      <Card>
        <SectionTitle
          title="Risk register"
          description={`Score = likelihood x highest impact, each 1 to 5, calculated by code. Bands: ${bands}. These thresholds are illustrative and not yet validated (decision D-12). Low confidence never lowers a score. Approving a risk confirms it is real and correctly described; it does not accept the risk.`}
        />
        {a.risks.length === 0 ? (
          <Empty>No risks yet. Upload the due diligence notes, then propose from documents.</Empty>
        ) : (
          <>
          {canEdit && a.risks.some((r) => r.status === "PROPOSED") && <BulkApprove formId="approve-ticked-risks" noun="risks" action={approveTickedAction.bind(null, id, "risk")} />}
          <ul className="divide-y divide-line">
            {a.risks.map((r) => (
              <li key={r.id} className="py-4" data-testid="risk">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone={bandTone[r.band]}>{r.bandLabel} {r.score}</Badge>
                  <span className="font-semibold text-ink">{r.title}</span>
                  <Badge tone={statusTone[r.status]}>{statusLabel[r.status]}</Badge>
                  {r.escalate && <Badge tone="critical">Escalate</Badge>}
                  {r.acceptedAt && <Badge tone="teal">Accepted by the Portfolio Director</Badge>}
                </div>
                <p className="mt-1 text-sm text-ink-muted">{r.workstreamName} · {r.formula} · urgency {r.urgency} · confidence {CONFIDENCE_LABELS[r.confidence].toLowerCase()}</p>
                <p className="mt-1 text-sm text-ink">{r.description}</p>
                <p className="mt-1 text-sm text-ink-muted"><span className="font-medium text-ink">If it happens:</span> {r.consequence}</p>
                <p className="mt-1 text-sm text-ink-muted"><span className="font-medium text-ink">Mitigation:</span> {r.mitigation}{r.ownerRole ? ` (owner: ${r.ownerRole})` : ""}</p>
                {r.finding && <p className="mt-1 text-sm text-ink-muted"><span className="font-medium text-ink">From finding:</span> {r.finding.title}</p>}
                <Citations citations={r.citations} id={id} />
                <Link href={`/acquisitions/${id}/records/risk/${r.id}`} className="mt-1 inline-block text-xs text-teal-700 underline">Comments and history</Link>
                {canEdit && <Tick form="approve-ticked-risks" record={r} />}
                {canEdit && r.status === "PROPOSED" && (
                  <RiskReview acquisitionId={id} id={r.id} title={r.title} verified={r.citations.every((c) => c.quoteVerified)} initial={{ likelihood: r.likelihood, urgency: r.urgency, impacts: r.impacts, mitigation: r.mitigation }} />
                )}
                {r.acceptedAt && r.acceptanceReason && <p className="mt-1 text-sm text-ink-muted"><span className="font-medium text-ink">Accepted because:</span> {r.acceptanceReason}</p>}
                {isPd && r.status === "APPROVED" && !r.acceptedAt && <AcceptRisk acquisitionId={id} id={r.id} title={r.title} />}
              </li>
            ))}
          </ul>
          </>
        )}
      </Card>
      <Card>
        <SectionTitle title="Findings" description="What diligence found: issues, gaps in evidence, and strengths." />
        {a.findings.length === 0 ? (
          <Empty>No findings yet.</Empty>
        ) : (
          <>
          {canEdit && a.findings.some((f) => f.status === "PROPOSED") && <BulkApprove formId="approve-ticked-findings" noun="findings" action={approveTickedAction.bind(null, id, "finding")} />}
          <ul className="divide-y divide-line">
            {a.findings.map((f) => (
              <li key={f.id} className="py-4" data-testid="finding">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone={f.kind === "STRENGTH" ? "good" : f.kind === "GAP" ? "warning" : "neutral"}>{f.kind === "STRENGTH" ? "Strength" : f.kind === "GAP" ? "Evidence gap" : "Issue"}</Badge>
                  <span className="font-semibold text-ink">{f.title}</span>
                  <Badge tone={statusTone[f.status]}>{statusLabel[f.status]}</Badge>
                </div>
                <p className="mt-1 text-sm text-ink-muted">{f.workstreamName} · {f.detail}</p>
                <Citations citations={f.citations} id={id} />
                <Link href={`/acquisitions/${id}/records/finding/${f.id}`} className="mt-1 inline-block text-xs text-teal-700 underline">Comments and history</Link>
                {canEdit && <Tick form="approve-ticked-findings" record={f} />}
                {canEdit && f.status === "PROPOSED" && (
                  <ApproveReject acquisitionId={id} kind="finding" id={f.id} title={f.title} verified={f.citations.every((c) => c.quoteVerified)} />
                )}
              </li>
            ))}
          </ul>
          </>
        )}
      </Card>
    </>
  );
}

function MaturityTab({ a, id, canEdit }: { a: Assessment; id: string; canEdit: boolean }) {
  return (
    <Card>
      <SectionTitle
        title="Operational maturity by function"
        description={`Levels: ${MATURITY_LEVELS.map((m) => (m.level ? `${m.level} ${m.label}` : m.label)).join(", ")}. Current levels need evidence; targets are set by people because they depend on size, operating model and strategy. Kept separate from risk.`}
      />
      <ul className="divide-y divide-line">
        {a.maturity.map((m) => (
          <li key={m.workstream} className="py-4" data-testid={`maturity-${m.workstream}`}>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold text-ink-subtle">{m.workstream}</span>
              <span className="font-semibold text-ink">{m.name}</span>
              {m.approved ? (
                <>
                  <Badge tone="good">Current: {m.approved.currentLevel ?? "?"} {maturityLabel(m.approved.currentLevel)}</Badge>
                  <Badge tone="teal">Target: {m.approved.targetLevel} {maturityLabel(m.approved.targetLevel)}</Badge>
                </>
              ) : m.proposals.length === 0 ? (
                <Badge>Unknown: insufficient evidence</Badge>
              ) : (
                <Badge tone="warning">Proposed: {m.proposals[0].currentLevel ?? "?"} {maturityLabel(m.proposals[0].currentLevel)}</Badge>
              )}
            </div>
            {m.approved && (
              <>
                <p className="mt-1 text-sm text-ink-muted">{m.approved.rationale}</p>
                <p className="mt-1 text-sm text-ink-muted"><span className="font-medium text-ink">Why this target:</span> {m.approved.targetReason}</p>
              </>
            )}
            {!m.approved &&
              m.proposals.slice(0, 1).map((p) => (
                <div key={p.id}>
                  <p className="mt-1 text-sm text-ink-muted">{p.rationale}</p>
                  <Citations citations={p.citations} id={id} />
                  {canEdit && <MaturityReview acquisitionId={id} id={p.id} name={m.name} currentLevel={p.currentLevel} verified={p.citations.every((c) => c.quoteVerified)} />}
                </div>
              ))}
          </li>
        ))}
      </ul>
    </Card>
  );
}

const obligationKinds = [
  { kind: "CONDITION_PRECEDENT", title: "Conditions to completion", description: "Must be met before completion can happen." },
  { kind: "PRE_CLOSE", title: "Before completion", description: "How the business must be run between signing and completion." },
  { kind: "POST_CLOSE", title: "After completion", description: "What must be done after completion, by its deadline." },
  { kind: "COMMITMENT", title: "Commitments", description: "Promises to the sellers, employees or others. Discretionary ones are marked." },
] as const;

function ObligationsTab({ obligations, documents, id, canEdit }: { obligations: ObligationView[]; documents: { versionId: string; title: string; alreadyRead: boolean }[]; id: string; canEdit: boolean }) {
  return (
    <>
      <Card>
        <SectionTitle
          title="Contractual obligations"
          description="Conditions, obligations and commitments from transaction documents, each with an exact quote checked by code. A person validates each one; validation is a business check, not legal advice. Validated obligations that aren't discretionary become critical activities in the 100-day plan, ending on their deadline."
        />
        {canEdit && <ProposeObligations acquisitionId={id} documents={documents} />}
      </Card>
      {obligations.length === 0 ? (
        <Card><Empty>No obligations yet. Upload the draft SPA extract, then propose obligations from it.</Empty></Card>
      ) : (
        obligationKinds.map((g) => {
          const items = obligations.filter((o) => o.kind === g.kind);
          if (items.length === 0) return null;
          return (
            <Card key={g.kind}>
              <SectionTitle title={g.title} description={g.description} />
              <ul className="divide-y divide-line">
                {items.map((o) => (
                  <li key={o.id} className="py-4" data-testid="obligation">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-ink">{o.title}</span>
                      <Badge tone={o.status === "APPROVED" ? "good" : statusTone[o.status]}>{o.status === "APPROVED" ? "Validated" : statusLabel[o.status]}</Badge>
                      {o.discretionary && <Badge>Discretionary</Badge>}
                      {o.activityRef && <Badge tone="teal">In the plan: {o.activityRef}</Badge>}
                    </div>
                    <p className="mt-1 text-sm text-ink">{o.detail}</p>
                    <p className="mt-1 text-sm text-ink-muted">
                      Deadline: {o.deadlineText}
                      {o.dueDay !== null && ` (day ${o.dueDay} from completion)`} · Owner: {o.ownerRole ?? "not set"}
                    </p>
                    {o.validationNote && <p className="mt-1 text-sm text-ink-muted">Changed on validation: {o.validationNote}</p>}
                    <Citations citations={o.citations} id={id} />
                    <Link href={`/acquisitions/${id}/records/obligation/${o.id}`} className="mt-1 inline-block text-xs text-teal-700 underline">Comments and history</Link>
                    {canEdit && o.status === "PROPOSED" && (
                      <ObligationReview acquisitionId={id} id={o.id} title={o.title} verified={o.citations.every((c) => c.quoteVerified)} dueDay={o.dueDay} ownerRole={o.ownerRole} />
                    )}
                  </li>
                ))}
              </ul>
            </Card>
          );
        })
      )}
    </>
  );
}
