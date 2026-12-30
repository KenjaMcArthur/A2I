import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Card, SectionTitle } from "@/components/ui/card";
import {
  CASE_STATUS_LABELS,
  CHOICE_LABELS,
  CHOICES_FOR,
  COMPARABLE_FIELDS,
  DIRECTION_LABELS,
  DRIFT_LABELS,
  showNumber,
  statementKey,
  unitOf,
  type AssumptionState,
  type CaseStatement,
} from "@/modules/investment-case/drift";
import type { getInvestmentCase, InvestmentCase } from "@/modules/investment-case/queries";
import { getField } from "@/modules/profile-fields/catalogue";
import { REVIEW_DAYS, reviewLabel, TARGET_STATUS_LABELS, type TargetStatus } from "@/modules/investment-case/reviews";
import { CheckAssumption, DecideDrift, EditDraft, EnterFigure, LinkActivity, LockCase } from "./case-controls";

/** The investment case (D-36): what the deal was approved on, and every point where it has moved away from that. */
const dateFmt = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const STATUS_TONE = { HOLDING: "good", IN_DOUBT: "warning", BROKEN: "critical", NOT_CHECKED: "neutral" } as const;
const FIELDS = COMPARABLE_FIELDS.map((f) => ({ key: f.key, name: f.label }));
const TARGET_TONE = { NO_FIGURE: "neutral", REACHED: "good", NOT_YET: "warning", MISSED: "critical" } as const;
type Row = InvestmentCase["rows"][number];
type Progress = InvestmentCase["progress"][number];
type OwnProgress = Pick<Progress, "latest" | "position">;

/** "Gross revenue retention (GRR): from 89% to at least 92% by 30 Jun 2028". Null when no number is set. */
function numberText(s: CaseStatement): string | null {
  if (s.targetValue === null || !s.direction) return null;
  const unit = unitOf(s);
  const field = s.fieldKey ? `${getField(s.fieldKey)?.label ?? s.fieldKey}: ` : "";
  const target = `${DIRECTION_LABELS[s.direction].toLowerCase()} ${showNumber(s.targetValue, unit)}`;
  return field + (s.startValue === null ? target : `from ${showNumber(s.startValue, unit)} to ${target}`);
}

function Statement({ s }: { s: CaseStatement }) {
  const numbers = numberText(s);
  return (
    <>
      {s.detail && <p className="mt-1 text-sm text-ink-muted">{s.detail}</p>}
      {s.reworded && <p className="mt-1 text-sm text-ink-muted">Reworded by the deal team, so it differs from the source document.</p>}
      {s.successMeasure && <p className="mt-1 text-sm text-ink"><span className="font-medium">Success measure:</span> {s.successMeasure}</p>}
      {(numbers || s.dueOn) && <p className="mt-1 text-sm text-ink"><span className="font-medium">{s.kind === "OBJECTIVE" ? "Target:" : "Assumed:"}</span> {[numbers, s.dueOn && `by ${dateFmt.format(s.dueOn)}`].filter(Boolean).join(" ")}</p>}
    </>
  );
}

export function CaseTab({ c, id }: { c: Awaited<ReturnType<typeof getInvestmentCase>>; id: string }) {
  if (c.scope === "own") {
    return (
      <Card>
        <SectionTitle title="Your targets" description="Targets from the investment case that you own." />
        {c.targets.length === 0 ? (
          <p className="text-[15px] text-ink-muted">You don&apos;t own any targets on this deal.</p>
        ) : (
          <ul className="divide-y divide-line" aria-label="Your targets">
            {c.targets.map((s) => <li key={s.thesisItemId} className="py-4"><span className="font-semibold text-ink">{s.title}</span><Statement s={s} />{s.progress && <Position p={s.progress} />}</li>)}
          </ul>
        )}
      </Card>
    );
  }
  const current = c.versions[0] ?? null;
  const rows = (kind: "OBJECTIVE" | "ASSUMPTION") => c.rows.filter((r) => r.shown.kind === kind && (!current || r.isLocked));
  return (
    <>
      <VersionCard c={c} id={id} />
      {current && <DriftCard c={c} id={id} />}
      {current && <ReviewsCard c={c} id={id} />}
      {current && c.progress.length > 0 && <AddsUpCard c={c} id={id} />}
      <Card>
        <SectionTitle title="Assumptions" description="What had to be true. Code compares numbers with the latest approved figure. For the rest, a person sets the status and links the evidence." />
        <Rows rows={rows("ASSUMPTION")} c={c} id={id} />
      </Card>
      <Card>
        <SectionTitle title="Objectives" description="What the deal must achieve. Turn each success measure into a starting value, a target, a date and an owner. The owner can change without a new version." />
        <Rows rows={rows("OBJECTIVE")} c={c} id={id} />
      </Card>
      {c.orphans.length > 0 && (
        <Card>
          <SectionTitle title="Locked, but the source is gone" description="The document behind these was deleted. The locked wording stays until a new version is locked." />
          <ul className="divide-y divide-line">
            {c.orphans.map((o) => <li key={o.shown.thesisItemId} className="py-4"><span className="font-semibold text-ink">{o.shown.title}</span>{o.state && <> <Badge tone={STATUS_TONE[o.state.status]}>{CASE_STATUS_LABELS[o.state.status]}</Badge></>}<Statement s={o.shown} /></li>)}
          </ul>
        </Card>
      )}
      {c.versions.length > 0 && <History c={c} />}
    </>
  );
}

function VersionCard({ c, id }: { c: InvestmentCase; id: string }) {
  const current = c.versions[0] ?? null;
  const changes = c.changes ? [...c.changes.added.map((s) => `New: ${s.title}`), ...c.changes.changed.map((s) => `Changed: ${s.title}`), ...c.changes.removed.map((s) => `No longer there: ${s.title}`)] : [];
  const mayLock = c.can.decide && c.investmentApproved && c.rows.length > 0 && (!current || changes.length > 0);
  return (
    <Card>
      <SectionTitle title={current ? `Investment case, version ${current.version}` : "The investment case isn't locked yet"} description="What the deal was approved on. A2IK compares the evidence and the plan with the locked version, never with today's thesis." />
      {current && <p className="text-sm text-ink">Locked by {current.lockedBy} on {dateFmt.format(current.lockedAt)}.{current.reason && ` Reason for the change: ${current.reason}`}</p>}
      {c.paused && <p role="status" className="mt-2 text-sm text-warning">The deal is {c.paused}, so its case can&apos;t be changed.</p>}
      {c.rows.length === 0 && <p className="text-sm text-ink">Approve the objectives and assumptions on the <Link href={`/acquisitions/${id}/analysis?tab=thesis`} className="text-link underline">Investment thesis tab</Link> first.</p>}
      {!current && c.rows.length > 0 && !c.investmentApproved && (
        <p className="text-sm text-ink">Record “Investment approval” on the <Link href={`/acquisitions/${id}?view=summary`} className="text-link underline">Acquisition Overview</Link> before locking. Until then, set the numbers below.</p>
      )}
      {!current && c.rows.length > 0 && c.investmentApproved && !c.can.decide && <p className="text-sm text-ink">Ready for the Portfolio Director to lock.</p>}
      {c.proposed > 0 && <p className="mt-2 text-sm text-warning">{c.proposed} {c.proposed === 1 ? "objective or assumption still waits" : "objectives or assumptions still wait"} for review, so {c.proposed === 1 ? "it isn't" : "they aren't"} in the case.</p>}
      {changes.length > 0 && (
        <div className="mt-3" data-testid="case-changes">
          <p className="text-sm font-medium text-ink">Changes that don&apos;t count until the Portfolio Director locks a new version:</p>
          <ul className="mt-1 list-disc pl-5 text-sm text-ink">{changes.map((x) => <li key={x}>{x}</li>)}</ul>
        </div>
      )}
      {mayLock && <LockCase key={current?.version ?? 0} acquisitionId={id} hash={c.draftHash} next={(current?.version ?? 0) + 1} />}
    </Card>
  );
}

function DriftCard({ c, id }: { c: InvestmentCase; id: string }) {
  const links = c.links.map((l) => ({ key: `${l.sourceType}:${l.sourceId}`, name: l.label }));
  return (
    <Card>
      <SectionTitle title="Where the deal has moved away from the case" description="Found by code. The plan can't be approved while a broken assumption has no decision from the Portfolio Director." />
      {c.drifts.length === 0 ? (
        <p className="text-[15px] text-ink-muted">Nothing found. {c.rows.some((r) => r.state?.status === "NOT_CHECKED") && "Some assumptions haven't been checked yet."}</p>
      ) : (
        <ul className="divide-y divide-line" aria-label="Drift">
          {c.drifts.map((d) => (
            <li key={d.key} className="py-4" data-testid="drift">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold text-ink">{d.title}</span>
                <Badge tone={d.kind === "BROKEN_ASSUMPTION" ? "critical" : d.serious ? "warning" : "neutral"}>{DRIFT_LABELS[d.kind]}</Badge>
                {d.decision && <Badge tone={d.open ? "warning" : "good"}>{d.open ? "Case change not locked yet" : `Decided: ${CHOICE_LABELS[d.decision.choice].toLowerCase()}`}</Badge>}
                {!d.decision && d.serious && <Badge tone="warning">Needs a decision</Badge>}
              </div>
              <p className="mt-1 text-sm text-ink">{d.detail}</p>
              {d.decision && <p className="mt-1 text-sm text-ink-muted">{CHOICE_LABELS[d.decision.choice]}, {d.decidedBy}, {dateFmt.format(d.decision.decidedAt)}: {d.decision.reason}</p>}
              <div className="mt-2 flex flex-wrap items-start gap-2">
                {c.can.decide && <DecideDrift key={d.decision?.id ?? "open"} acquisitionId={id} drift={{ key: d.key, title: d.title, decided: d.decision !== null }} choices={CHOICES_FOR[d.kind].map((k) => ({ key: k, name: CHOICE_LABELS[k] }))} />}
                {c.can.edit && d.activityId && <LinkActivity acquisitionId={id} activity={{ id: d.activityId, title: d.title }} options={links} />}
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function TargetBadge({ status }: { status: TargetStatus }) {
  return <Badge tone={TARGET_TONE[status]}>{TARGET_STATUS_LABELS[status]}</Badge>;
}

/** Where one target stands on its latest figure. */
function Position({ p }: { p: OwnProgress }) {
  return (
    <div className="mt-1 text-sm text-ink">
      <TargetBadge status={p.position.status} />
      {p.latest && (
        <p className="mt-1">
          {p.position.explanation} <span className="text-ink-muted">{reviewLabel(p.latest.day)} review, as of {dateFmt.format(p.latest.asOf)}. Source: {p.latest.source}</span>
        </p>
      )}
    </div>
  );
}

function ReviewsCard({ c, id }: { c: InvestmentCase; id: string }) {
  const due = c.reviewsDue.map((r) => ({ key: String(r.day), name: reviewLabel(r.day) }));
  return (
    <Card>
      <SectionTitle title="Reviews after Day 1" description="Enter the latest figure for each target and say where it comes from. Code works out the gap." help="Reviews open at Day 30, 60 and 100 and at six months, counted from completion. Six months is the last one. To correct a figure, enter it again for the same review." />
      {due.length === 0 && <p className="text-sm text-ink-muted">The first review opens 30 days into the deal, once completion is recorded.</p>}
      {c.withoutTarget.length > 0 && <p className="mt-2 text-sm text-warning">No target number yet, so these can&apos;t be followed: {c.withoutTarget.join("; ")}.</p>}
      <ul className="divide-y divide-line" aria-label="Target reviews">
        {c.progress.map((p) => {
          const unit = unitOf(p.target);
          return (
            <li key={p.target.thesisItemId} className="py-4" data-testid="target-review">
              <span className="font-semibold text-ink">{p.target.title}</span>
              <p className="mt-1 text-sm text-ink"><span className="font-medium">Target:</span> {numberText(p.target)}{p.target.dueOn && ` by ${dateFmt.format(p.target.dueOn)}`}</p>
              <Position p={p} />
              {p.readings.length > 0 && (
                <details className="mt-2 text-sm">
                  <summary className="cursor-pointer text-link">Every figure entered ({p.readings.length})</summary>
                  <ul className="mt-1 list-disc pl-5 text-ink">
                    {p.readings.map((r) => (
                      <li key={r.id}>
                        {reviewLabel(r.day)}: {r.measure === p.measure ? showNumber(r.value, unit) : r.value}, as of {dateFmt.format(r.asOf)}. Source: {r.source}. Entered by {r.by} on {dateFmt.format(r.recordedAt)}.{r.note && ` ${r.note}`}
                        {!r.counts && <span className="text-ink-muted"> {r.measure === p.measure ? "Replaced by a later entry." : "No longer counts, because the target now measures something else."}</span>}
                      </li>
                    ))}
                  </ul>
                </details>
              )}
              {c.can.edit && due.length > 0 && <EnterFigure acquisitionId={id} target={{ id: p.target.thesisItemId, title: p.target.title, measure: p.measure, unit }} reviews={due} />}
            </li>
          );
        })}
      </ul>
      {REVIEW_DAYS.length === due.length && <p className="mt-2 text-sm text-ink-muted">All reviews have opened. A2IK doesn&apos;t follow targets after six months.</p>}
    </Card>
  );
}

function AddsUpCard({ c, id }: { c: InvestmentCase; id: string }) {
  return (
    <Card>
      <SectionTitle title="Does the work add up?" description="The benefit of the approved growth initiatives beside the rise each target needs." help="It uses each base case for a full year once everything runs, which may be after the target date. It counts the initiatives alone, not normal growth. Only revenue and EBITDA targets can be compared, because that is how initiatives are valued." />
      <ul className="divide-y divide-line" aria-label="Does the work add up?">
        {c.progress.map(({ target, work: w }) => (
          <li key={target.thesisItemId} className="py-4" data-testid="adds-up">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold text-ink">{target.title}</span>
              {w.comparable ? <Badge tone={w.gap >= 0 ? "good" : "critical"}>{w.gap >= 0 ? "Adds up" : "Falls short"}</Badge> : <Badge>Not calculable</Badge>}
            </div>
            <p className="mt-1 text-sm text-ink">
              {w.comparable
                ? `The target needs ${showNumber(w.needed, "GBP")} more. ${w.initiatives} approved ${w.initiatives === 1 ? "initiative brings" : "initiatives bring"} ${showNumber(w.benefit, "GBP")} of ${w.measure}${w.gap === 0 ? ", exactly enough" : `, ${showNumber(Math.abs(w.gap), "GBP")} ${w.gap > 0 ? "more than needed" : "too little"}`}.`
                : w.why}
            </p>
          </li>
        ))}
      </ul>
      <Link href={`/acquisitions/${id}/value-creation?tab=opportunities`} className="mt-2 inline-block text-sm text-link underline">Open the growth initiatives</Link>
    </Card>
  );
}

function StatusLine({ state, check }: { state: AssumptionState; check: Row["check"] }) {
  return (
    <>
      {state.explanation && <p className="mt-1 text-sm text-ink">{state.explanation}</p>}
      {check && (
        <div className="mt-1 text-sm text-ink">
          Checked by {check.by} on {dateFmt.format(check.checkedAt)}.{check.note && ` ${check.note}`}
          <ul className="list-disc pl-5 text-ink-muted">{check.evidenceLabels.map((e) => <li key={e}>{e}</li>)}</ul>
        </div>
      )}
    </>
  );
}

function Rows({ rows, c, id }: { rows: Row[]; c: InvestmentCase; id: string }) {
  if (rows.length === 0) return <p className="text-[15px] text-ink-muted">None approved yet.</p>;
  const people = c.people.map((p) => ({ key: p.id, name: p.name }));
  const evidence = c.evidence.map((e) => ({ key: e.ref, name: e.label }));
  return (
    <ul className="divide-y divide-line">
      {rows.map((r) => {
        const s = r.shown;
        const d = r.statement;
        const objective = s.kind === "OBJECTIVE";
        return (
          <li key={s.thesisItemId} className="py-4" data-testid="case-item">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold text-ink">{s.title}</span>
              {r.state && <Badge tone={STATUS_TONE[r.state.status]}>{CASE_STATUS_LABELS[r.state.status]}</Badge>}
              {r.state?.byCode && <Badge>Compared by code</Badge>}
              {r.changeWaiting && <Badge tone="warning">Change not locked yet</Badge>}
            </div>
            <Statement s={s} />
            {r.state && <StatusLine state={r.state} check={r.check} />}
            {objective && r.latest && <p className="mt-1 text-sm text-ink-muted">Latest approved figure{r.latest.period ? ` (${r.latest.period})` : ""}: {showNumber(r.latest.value, unitOf(s))}</p>}
            {objective && <p className="mt-1 text-sm text-ink-muted">Owner: {r.owner?.name ?? "nobody yet"}</p>}
            {c.can.edit && (
              <div className="mt-2 flex flex-wrap items-start gap-2">
                {r.state && !r.byCode && <CheckAssumption acquisitionId={id} item={{ id: s.thesisItemId, title: s.title, statementKey: statementKey(s) }} evidence={evidence} />}
                <EditDraft
                  acquisitionId={id}
                  item={{ id: s.thesisItemId, title: s.title, original: r.original, objective }}
                  v={{ wording: r.wording, fieldKey: d.fieldKey, unit: d.unit, direction: d.direction, startValue: d.startValue, targetValue: d.targetValue, dueOn: d.dueOn?.toISOString().slice(0, 10) ?? null, ownerId: r.owner?.id ?? null }}
                  fields={FIELDS}
                  people={people}
                />
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function History({ c }: { c: InvestmentCase }) {
  return (
    <Card>
      <SectionTitle title="Every version" description="Locked versions are never edited or replaced." />
      {c.versions.map((v) => (
        <details key={v.id} className="border-t border-line py-3" data-testid={`case-version-${v.version}`}>
          <summary className="cursor-pointer text-[15px] text-ink">Version {v.version}, locked by {v.lockedBy} on {dateFmt.format(v.lockedAt)}{v.reason && `: ${v.reason}`}</summary>
          <ul className="mt-2 divide-y divide-line">
            {v.items.map((s) => <li key={s.id} className="py-3"><span className="font-medium text-ink">{s.title}</span> <span className="text-sm text-ink-muted">({s.kind === "OBJECTIVE" ? "objective" : "assumption"})</span><Statement s={s} /></li>)}
          </ul>
        </details>
      ))}
    </Card>
  );
}
