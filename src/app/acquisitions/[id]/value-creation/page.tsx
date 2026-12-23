import { Suspense } from "react";
import Link from "next/link";
import { AlertTriangle, CheckCircle2 } from "lucide-react";
import { PageBody, PageHero } from "@/components/ui/page-hero";
import { Card, SectionTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { Calculation } from "@/modules/finance";
import { EDITOR_ROLES } from "@/security/access";
import { getCurrentUser } from "@/security/session";
import { WORKSTREAMS } from "@/modules/assessment/library";
import { getGrowth, type GrowthView } from "@/modules/growth/queries";
import { getRoadmap, getThesisCoverage, type Roadmap, type ThesisCoverage } from "@/modules/growth/roadmap";
import { BASIS_LABEL, SCENARIO_LABEL } from "@/modules/growth/library";
import { loadAcquisitionForPage } from "../data";
import {
  AddOpportunity,
  ApproveEnvelope,
  ContingencyForm,
  RoadmapDependencies,
  RoadmapTiming,
  DecideOpportunity,
  EditOpportunity,
  OverlapDecision,
  RankOverride,
  type LinkOption,
  type OpportunityValues,
} from "./controls";

/**
 * Value Creation (milestone 5, part 1): growth opportunities with three-scenario business cases, prioritisation,
 * overlap checks and the investment envelope. People write the opportunities and their estimates; tested code in
 * src/modules/finance does every sum; the Portfolio Director approves. No AI is used on this page.
 */
const TABS = [
  { key: "opportunities", label: "Opportunities" },
  { key: "prioritisation", label: "Prioritisation" },
  { key: "roadmap", label: "Six-month roadmap" },
  { key: "economics", label: "Investment envelope" },
] as const;
type Tab = (typeof TABS)[number]["key"];

type Opportunity = GrowthView["opportunities"][number];

const statusTone = { PROPOSED: "warning", APPROVED: "good", REJECTED: "critical", SUPERSEDED: "neutral" } as const;
const statusLabel = { PROPOSED: "Proposed", APPROVED: "Approved", REJECTED: "Rejected", SUPERSEDED: "Superseded" } as const;
const benefitLabel = { REVENUE: "Revenue", COST_SAVING: "Cost saving" } as const;
const workstreams = WORKSTREAMS.map((w) => ({ key: w.key, name: w.name }));
const gbp = new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP", maximumFractionDigits: 0 });
const money = (n: number | null | undefined) => (n === null || n === undefined ? "n/a" : gbp.format(n));
const dateFmt = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

/** A figure from the finance engine, with its formula on hover so anyone can check it. */
function Figure({ c, suffix }: { c: Calculation; suffix?: string }) {
  const text = c.value === null ? (c.note ?? "n/a") : c.unit === "GBP" ? money(c.value) : `${c.value}${suffix ?? (c.unit === "%" ? "%" : "")}`;
  return <span title={`${c.metric}: ${c.formula}`}>{text}</span>;
}

export default function ValueCreationPage({ params, searchParams }: PageProps<"/acquisitions/[id]/value-creation">) {
  return (
    <Suspense fallback={<PageHero title="Value Creation" subtitle="Loading…" />}>
      <ValueCreation params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function ValueCreation({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { id } = await params;
  const requested = (await searchParams).tab;
  const tab: Tab = TABS.some((t) => t.key === requested) ? (requested as Tab) : "opportunities";
  const { acquisition } = await loadAcquisitionForPage(id);
  const user = await getCurrentUser();
  const [g, roadmap, coverage] = await Promise.all([getGrowth(user.id, id), getRoadmap(user.id, id), getThesisCoverage(user.id, id)]);
  const canEdit = EDITOR_ROLES.includes(g.role);
  const isPd = g.role === "PORTFOLIO_DIRECTOR";
  const t = g.envelope.totals;

  return (
    <>
      <PageHero
        eyebrow={acquisition.codeName}
        title="Value Creation"
        subtitle="Growth and cost initiatives with downside, base and upside business cases. People write the estimates, tested code does the sums, and the Portfolio Director approves."
      />
      <PageBody>
        <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
          {[
            { label: "Opportunities approved", value: `${g.summary.approved} of ${g.summary.approved + g.summary.proposed}` },
            { label: "Total investment (with contingency)", value: t ? money(t.totalInvestment) : "Not calculable" },
            { label: "Run-rate EBITDA from initiatives", value: t ? money(t.runRateEbitda) : "Not calculable" },
            { label: "Investment envelope", value: g.envelope.approval ? (g.envelope.approval.current ? "Approved" : "Changed since approval") : "Not approved" },
          ].map((s) => (
            <Card key={s.label} className="p-4">
              <div className="text-2xl font-semibold text-ink">{s.value}</div>
              <div className="text-sm text-ink-muted">{s.label}</div>
            </Card>
          ))}
        </div>

        <nav aria-label="Value creation sections" className="flex flex-wrap gap-2 border-b border-line">
          {TABS.map((x) => (
            <Link
              key={x.key}
              href={`/acquisitions/${id}/value-creation?tab=${x.key}`}
              aria-current={x.key === tab ? "page" : undefined}
              className={cn(
                "-mb-px border-b-2 px-4 py-2 text-sm font-semibold",
                x.key === tab ? "border-teal-700 text-teal-800" : "border-transparent text-ink-muted hover:text-ink",
              )}
            >
              {x.label}
            </Link>
          ))}
        </nav>

        {tab === "opportunities" && <OpportunitiesTab g={g} id={id} canEdit={canEdit} isPd={isPd} />}
        {tab === "prioritisation" && <PrioritisationTab g={g} id={id} canEdit={canEdit} />}
        {tab === "roadmap" && <RoadmapTab r={roadmap} c={coverage} id={id} canEdit={canEdit} />}
        {tab === "economics" && <EconomicsTab g={g} id={id} isPd={isPd} />}
      </PageBody>
    </>
  );
}

// --- Opportunities --------------------------------------------------------------------------------------------

function linkOptions(g: GrowthView): LinkOption[] {
  return [
    ...g.linkOptions.thesis.map((t) => ({ value: `thesis:${t.id}`, label: `Thesis: ${t.title}` })),
    ...g.linkOptions.findings.map((f) => ({ value: `finding:${f.id}`, label: `Finding: ${f.title}` })),
  ];
}

function valuesOf(o: Opportunity): OpportunityValues {
  const cases = Object.fromEntries(
    o.cases.map((c) => [
      c.scenario,
      { oneOffCost: c.oneOffCost, implementationMonths: c.implementationMonths, recurringCostPerYear: c.recurringCostPerYear, annualBenefit: c.annualBenefit, benefitStartMonth: c.benefitStartMonth, rampMonths: c.rampMonths, basis: c.basis, assumptions: c.assumptions },
    ]),
  ) as OpportunityValues["cases"];
  return {
    typeKey: o.typeKey,
    title: o.title,
    description: o.description,
    workstream: o.workstream,
    benefitType: o.benefitType,
    benefitTarget: o.benefitTarget,
    successMeasure: o.successMeasure,
    link: o.thesisItemId ? `thesis:${o.thesisItemId}` : `finding:${o.findingId}`,
    valueScore: o.valueScore,
    effortScore: o.effortScore,
    speedScore: o.speedScore,
    riskScore: o.riskScore,
    alignmentScore: o.alignmentScore,
    cases,
  };
}

function OpportunitiesTab({ g, id, canEdit, isPd }: { g: GrowthView; id: string; canEdit: boolean; isPd: boolean }) {
  const links = linkOptions(g);
  const formProps = { acquisitionId: id, types: g.types, workstreams, links, documents: g.documents };
  return (
    <>
      <Card>
        <SectionTitle
          title="How the figures work"
          description={
            g.margin
              ? `Revenue benefits are turned into EBITDA with the approved gross margin of ${g.margin.value}% (${g.margin.period}). Payback, three-year ROI and the six-month benefit come from the tested finance engine. Hover over a figure to see its formula.`
              : "Revenue benefits need an approved gross margin (approve revenue and gross profit for the same year on Business Analysis). Until then revenue cases show as not calculable. Cost savings are calculated now."
          }
        />
      </Card>

      {canEdit && (
        <Card>
          <SectionTitle
            title="Propose an opportunity"
            description="Start from a type in the starter library. Every opportunity must link to an approved thesis item or finding. A quote from a document is optional, and checked against the stored text when given."
          />
          {links.length === 0 ? (
            <p className="text-sm text-ink-muted">Approve at least one thesis item or finding on Business Analysis first.</p>
          ) : (
            <AddOpportunity {...formProps} />
          )}
        </Card>
      )}

      {g.opportunities.length === 0 ? (
        <Card>
          <p className="text-[15px] text-ink-muted">No opportunities yet.</p>
        </Card>
      ) : (
        <Card>
          <SectionTitle title="Opportunities" description="Open one to see its business case by scenario, sensitivity and evidence." />
          <ul className="divide-y divide-line">
            {g.opportunities.map((o) => (
              <li key={o.id} className="py-3" data-testid={`opportunity-${o.ref}`}>
                <details>
                  <summary className="flex cursor-pointer flex-wrap items-center gap-2 text-[15px] text-ink">
                    <span className="font-mono text-xs text-ink-muted">{o.ref}</span>
                    <span className="font-medium">{o.title}</span>
                    <Badge tone={statusTone[o.status]}>{statusLabel[o.status]}</Badge>
                    <Badge tone="teal">{benefitLabel[o.benefitType]}</Badge>
                    {!o.countBenefit && <Badge tone="warning">Benefit left out of totals</Badge>}
                  </summary>
                  <OpportunityDetail o={o} />
                  <Link href={`/acquisitions/${id}/records/opportunity/${o.id}`} className="mt-2 inline-block text-xs text-teal-700 underline">Comments and history</Link>
                  {o.status !== "REJECTED" && canEdit && <EditOpportunity {...formProps} id={o.id} refLabel={o.ref} values={valuesOf(o)} approved={o.status === "APPROVED"} />}
                  {o.status === "PROPOSED" && isPd && <DecideOpportunity acquisitionId={id} id={o.id} refLabel={o.ref} />}
                  {o.status === "PROPOSED" && !isPd && <p className="mt-3 text-sm text-ink-muted">Waiting for the Portfolio Director to approve or reject.</p>}
                </details>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}

function OpportunityDetail({ o }: { o: Opportunity }) {
  const base = o.cases.find((c) => c.scenario === "BASE")!;
  return (
    <div className="mt-3 grid gap-4 pl-1 text-sm text-ink-muted">
      <div className="grid gap-1">
        <p className="text-ink">{o.description}</p>
        <p>Type: {o.typeTitle} · Workstream: {o.workstreamName} · Benefit from: {o.benefitTarget}</p>
        <p>Success measure: {o.successMeasure}</p>
        <p>Linked to {o.link.kind.toLowerCase()}: {o.link.title}</p>
        {o.decisionNote && <p>Decision note: {o.decisionNote}</p>}
        {o.overlapNote && <p>Overlap decision: {o.overlapNote}</p>}
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[720px] text-left text-sm" aria-label={`Business case for ${o.ref}`}>
          <thead className="text-xs uppercase tracking-wide text-ink-muted">
            <tr>
              <th className="py-1 pr-3">Scenario</th>
              <th className="py-1 pr-3">One-off cost</th>
              <th className="py-1 pr-3">Annual benefit{o.benefitType === "REVENUE" ? " (revenue)" : ""}</th>
              <th className="py-1 pr-3">Run-rate EBITDA</th>
              <th className="py-1 pr-3">First six months</th>
              <th className="py-1 pr-3">Payback</th>
              <th className="py-1 pr-3">3-year ROI</th>
              <th className="py-1">Basis</th>
            </tr>
          </thead>
          <tbody className="text-ink">
            {o.cases.map((c) => (
              <tr key={c.scenario} className="border-t border-line align-top">
                <td className="py-2 pr-3 font-medium">{SCENARIO_LABEL[c.scenario]}</td>
                <td className="py-2 pr-3">{money(c.oneOffCost)}</td>
                <td className="py-2 pr-3">{money(c.annualBenefit)}</td>
                {c.results ? (
                  <>
                    <td className="py-2 pr-3"><Figure c={c.results.runRate} /></td>
                    <td className="py-2 pr-3"><Figure c={c.results.sixMonth} /></td>
                    <td className="py-2 pr-3">{c.results.payback.value === null ? c.results.payback.note : `Month ${c.results.payback.value}`}</td>
                    <td className="py-2 pr-3"><Figure c={c.results.roi} /></td>
                  </>
                ) : (
                  <td colSpan={4} className="py-2 pr-3 text-ink-muted">Not calculable until a gross margin is approved</td>
                )}
                <td className="py-2"><Badge>{BASIS_LABEL[c.basis]}</Badge></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {base.results?.sensitivity && (
        <p>
          Sensitivity (base case): with benefit {base.results.sensitivity.pct}% lower, payback{" "}
          {base.results.sensitivity.benefitDown.payback.value === null ? "is not reached in 36 months" : `is month ${base.results.sensitivity.benefitDown.payback.value}`} and ROI is{" "}
          <Figure c={base.results.sensitivity.benefitDown.roi} />; with costs {base.results.sensitivity.pct}% higher, payback{" "}
          {base.results.sensitivity.costUp.payback.value === null ? "is not reached in 36 months" : `is month ${base.results.sensitivity.costUp.payback.value}`} and ROI is{" "}
          <Figure c={base.results.sensitivity.costUp.roi} />.
        </p>
      )}

      <div className="grid gap-1">
        <p className="font-medium text-ink">Assumptions</p>
        <ul className="list-disc pl-5">
          {o.cases.map((c) => (
            <li key={c.scenario}>
              {SCENARIO_LABEL[c.scenario]}: {c.assumptions} (spent over {c.implementationMonths} months; benefit from month {c.benefitStartMonth}, full after {c.rampMonths} more; recurring cost {money(c.recurringCostPerYear)} a year)
            </li>
          ))}
        </ul>
      </div>

      {o.citations.length > 0 && (
        <div className="grid gap-1">
          <p className="font-medium text-ink">Evidence</p>
          {o.citations.map((c, n) => (
            <blockquote key={n} className="border-l-2 border-teal-600 pl-3">
              “{c.quote}”
              <span className="block text-xs">
                {c.documentTitle}, {c.locator} · {c.quoteVerified ? "quote checked against the document" : "quote not found in the document"}
              </span>
            </blockquote>
          ))}
        </div>
      )}
    </div>
  );
}

// --- Prioritisation -----------------------------------------------------------------------------------------

function PrioritisationTab({ g, id, canEdit }: { g: GrowthView; id: string; canEdit: boolean }) {
  if (g.ranking.length === 0) {
    return (
      <Card>
        <p className="text-[15px] text-ink-muted">Nothing to rank yet. Proposed and approved opportunities appear here.</p>
      </Card>
    );
  }
  return (
    <>
      {g.overlaps.length > 0 && (
        <Card className={g.overlaps.some((o) => !o.resolved) ? "border-warning/40" : undefined}>
          <SectionTitle
            title="Overlapping benefits"
            description="These initiatives claim the same kind of benefit from the same group, so the same money could be counted twice. Decide for each: leave its benefit out of the totals, or record why the benefits are separate."
          />
          <ul className="grid gap-4">
            {g.overlaps.map((grp, n) => (
              <li key={n} className="grid gap-3 rounded-lg bg-surface p-4" data-testid={`overlap-${n + 1}`}>
                <p className="text-sm text-ink">
                  {grp.resolved ? <CheckCircle2 className="mr-1 inline size-4 text-good" aria-hidden /> : <AlertTriangle className="mr-1 inline size-4 text-warning" aria-hidden />}
                  {benefitLabel[grp.benefitType as keyof typeof benefitLabel] ?? grp.benefitType} from “{grp.target}”: {grp.items.map((i) => `${i.ref} ${i.title}`).join("; ")}.{" "}
                  {grp.resolved ? "Decided." : "Needs a decision."}
                </p>
                <ul className="grid gap-1 text-sm text-ink-muted">
                  {grp.items.map((i) => (
                    <li key={i.id}>
                      {i.ref}: {i.countBenefit ? "benefit counted" : "benefit left out of the totals"}
                      {i.overlapNote ? `. ${i.overlapNote}` : ""}
                    </li>
                  ))}
                </ul>
                {canEdit && grp.items.map((i) => <OverlapDecision key={i.id} acquisitionId={id} id={i.id} refLabel={i.ref} counted={i.countBenefit} note={i.overlapNote} />)}
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card>
        <SectionTitle title="Ranking" description={`Priority score = ${g.priorityFormula}. The weights are illustrative A2IK defaults. A person can pin an initiative to a rank, with a reason.`} />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-left text-sm" aria-label="Opportunity ranking">
            <thead className="text-xs uppercase tracking-wide text-ink-muted">
              <tr>
                <th className="py-1 pr-3">Rank</th>
                <th className="py-1 pr-3">Opportunity</th>
                <th className="py-1 pr-3">Value</th>
                <th className="py-1 pr-3">Effort</th>
                <th className="py-1 pr-3">Speed</th>
                <th className="py-1 pr-3">Risk</th>
                <th className="py-1 pr-3">Alignment</th>
                <th className="py-1 pr-3">Score</th>
                <th className="py-1">Status</th>
              </tr>
            </thead>
            <tbody className="text-ink">
              {g.ranking.map((r) => (
                <tr key={r.id} className="border-t border-line align-top">
                  <td className="py-2 pr-3 font-semibold">
                    {r.rank}
                    {r.rankOverride !== null && <span className="ml-1 text-xs font-normal text-ink-muted" title={r.overrideReason ?? undefined}>(pinned)</span>}
                  </td>
                  <td className="py-2 pr-3">
                    <span className="font-mono text-xs text-ink-muted">{r.ref}</span> {r.title}
                    {canEdit && <div><RankOverride acquisitionId={id} id={r.id} refLabel={r.ref} current={r.rankOverride} /></div>}
                  </td>
                  <td className="py-2 pr-3">{r.valueScore}</td>
                  <td className="py-2 pr-3">{r.effortScore}</td>
                  <td className="py-2 pr-3">{r.speedScore}</td>
                  <td className="py-2 pr-3">{r.riskScore}</td>
                  <td className="py-2 pr-3">{r.alignmentScore}</td>
                  <td className="py-2 pr-3 font-semibold">{r.score}</td>
                  <td className="py-2"><Badge tone={statusTone[r.status]}>{statusLabel[r.status]}</Badge></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Card>
        <SectionTitle title="Value against effort" description="Top left is the best place to be: high value for low effort. Dot labels are opportunity references." />
        <ImpactEffortChart g={g} />
      </Card>
    </>
  );
}

/** A small SVG scatter: effort (1 to 5) across, value (1 to 5) up. Dots that share a spot are nudged apart. */
function ImpactEffortChart({ g }: { g: GrowthView }) {
  const size = 320;
  const pad = 40;
  const step = (size - pad * 2) / 4;
  const x = (effort: number) => pad + (effort - 1) * step;
  const y = (value: number) => size - pad - (value - 1) * step;
  const seen = new Map<string, number>();
  return (
    <svg viewBox={`0 0 ${size} ${size}`} className="h-80 w-80 max-w-full" role="img" aria-label="Value against effort chart">
      <rect x={pad} y={pad} width={size - pad * 2} height={size - pad * 2} className="fill-surface" />
      <line x1={size / 2} y1={pad} x2={size / 2} y2={size - pad} className="stroke-line" />
      <line x1={pad} y1={size / 2} x2={size - pad} y2={size / 2} className="stroke-line" />
      <text x={size / 2} y={size - 8} textAnchor="middle" className="fill-ink-muted text-[11px]">Effort (1 low to 5 high)</text>
      <text x={12} y={size / 2} textAnchor="middle" transform={`rotate(-90 12 ${size / 2})`} className="fill-ink-muted text-[11px]">Value (1 low to 5 high)</text>
      {g.ranking.map((r) => {
        const key = `${r.effortScore}|${r.valueScore}`;
        const n = seen.get(key) ?? 0;
        seen.set(key, n + 1);
        const cx = x(r.effortScore) + n * 10;
        const cy = y(r.valueScore) - n * 10;
        return (
          <g key={r.id}>
            <circle cx={cx} cy={cy} r={7} className={r.status === "APPROVED" ? "fill-teal-600" : "fill-accent-blue"} opacity={0.85} />
            <text x={cx + 10} y={cy + 4} className="fill-ink text-[11px]">{r.ref}</text>
          </g>
        );
      })}
    </svg>
  );
}

// --- Six-month roadmap -------------------------------------------------------------------------------------

const ROADMAP_DAYS = 180;
const phaseTone = { QUICK_WIN: "good", SPANS: "teal", LATER: "neutral" } as const;

function RoadmapTab({ r, c, id, canEdit }: { r: Roadmap; c: ThesisCoverage; id: string; canEdit: boolean }) {
  const pct = (day: number) => (Math.min(ROADMAP_DAYS, Math.max(0, day)) / ROADMAP_DAYS) * 100;
  return (
    <>
      <Card>
        <SectionTitle
          title="Thesis coverage"
          description="Each approved objective should be addressed by a 100-day plan activity or an approved growth initiative. Checked by code."
        />
        {c.total === 0 ? (
          <p className="text-sm text-ink-muted">No approved thesis objectives yet.</p>
        ) : (
          <>
            <p className="mb-3 text-sm text-ink" data-testid="thesis-coverage">{c.covered} of {c.total} objectives addressed.</p>
            <ul className="divide-y divide-line">
              {c.rows.map((row) => (
                <li key={row.id} className="grid gap-1 py-2 text-sm">
                  <p className="text-ink">
                    {row.covered ? <CheckCircle2 className="mr-1 inline size-4 text-good" aria-hidden /> : <AlertTriangle className="mr-1 inline size-4 text-warning" aria-hidden />}
                    <span className="font-medium">{row.title}</span>
                    {!row.covered && <span className="ml-2"><Badge tone="warning">Not yet addressed</Badge></span>}
                  </p>
                  {row.activities.length > 0 && <p className="text-ink-muted">100-day plan: {row.activities.join("; ")}</p>}
                  {row.initiatives.length > 0 && <p className="text-ink-muted">Growth initiatives: {row.initiatives.join("; ")}</p>}
                </li>
              ))}
            </ul>
          </>
        )}
      </Card>

      {r.items.length === 0 ? (
        <Card>
          <p className="text-[15px] text-ink-muted">No approved initiatives yet. Approved opportunities appear here on Days 1 to 180.</p>
        </Card>
      ) : (
        <>
          <Card>
            <SectionTitle
              title="Roadmap, Days 1 to 180"
              description="Each approved initiative runs from Day 1 for its implementation months unless a person sets other days. Quick wins finish within the first 100 days."
            />
            {r.conflicts > 0 && (
              <p className="mb-3 text-sm text-ink"><AlertTriangle className="mr-1 inline size-4 text-warning" aria-hidden />{r.conflicts} timing conflict{r.conflicts === 1 ? "" : "s"}: an initiative starts before something it depends on ends.</p>
            )}
            <div className="overflow-x-auto">
              <div className="min-w-[720px]">
                <div className="flex gap-3 text-xs text-ink-muted" aria-hidden>
                  <div className="w-64 shrink-0" />
                  <div className="relative h-6 flex-1">
                    <div className="absolute top-0 h-full border-l border-line pl-1" style={{ left: 0, width: `${pct(100)}%` }}>Days 1 to 100</div>
                    <div className="absolute top-0 h-full border-l border-line pl-1" style={{ left: `${pct(100)}%`, width: `${100 - pct(100)}%` }}>Days 101 to 180</div>
                  </div>
                </div>
                <ul aria-label="Roadmap timeline" className="space-y-1">
                  {r.items.map((i) => (
                    <li key={i.id} className="flex items-center gap-3">
                      <div className="w-64 shrink-0 truncate text-sm text-ink" title={i.title}>
                        <span className="font-mono text-xs text-ink-muted">{i.ref}</span> {i.title}
                      </div>
                      <div className="relative h-5 flex-1 rounded bg-surface">
                        <div className="absolute top-0 h-full border-l-2 border-ink/30" style={{ left: `${pct(100)}%` }} aria-hidden />
                        <div
                          className={cn("absolute top-0.5 h-4 rounded", i.phase === "QUICK_WIN" ? "bg-teal-600" : "bg-accent-blue", i.needs.some((n) => n.conflict) && "ring-2 ring-warning")}
                          style={{ left: `${pct(i.startDay)}%`, width: `${Math.max(0.6, pct(i.endDay + 1) - pct(i.startDay))}%` }}
                          title={`${i.ref}: Day ${i.startDay + 1} to Day ${i.endDay + 1}`}
                        />
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </Card>

          <Card>
            <SectionTitle title="Initiatives" description="Set when each initiative runs and what it depends on. Loops are refused; starting before a prerequisite ends is allowed but flagged." />
            <ul className="divide-y divide-line">
              {r.items.map((i) => (
                <li key={i.id} className="grid gap-3 py-3" data-testid={`roadmap-${i.ref}`}>
                  <div className="flex flex-wrap items-center gap-2 text-[15px] text-ink">
                    <span className="font-mono text-xs text-ink-muted">{i.ref}</span>
                    <span className="font-medium">{i.title}</span>
                    <Badge tone={phaseTone[i.phase]}>{i.phaseLabel}</Badge>
                    <span className="text-sm text-ink-muted">Day {i.startDay + 1} to Day {i.endDay + 1}{i.timingSet ? " (set by a person)" : " (default)"}</span>
                  </div>
                  {canEdit ? (
                    <>
                      <RoadmapTiming acquisitionId={id} id={i.id} refLabel={i.ref} fromDay={i.startDay + 1} toDay={i.endDay + 1} timingSet={i.timingSet} />
                      <RoadmapDependencies
                        acquisitionId={id}
                        id={i.id}
                        refLabel={i.ref}
                        needs={i.needs.map((n) => ({ id: n.id, label: n.label, conflict: n.conflict }))}
                        options={r.prerequisiteOptions.filter((o) => o.value !== `initiative:${i.id}`)}
                      />
                    </>
                  ) : (
                    <p className="text-sm text-ink-muted">Depends on: {i.needs.length ? i.needs.map((n) => n.label).join("; ") : "nothing"}</p>
                  )}
                </li>
              ))}
            </ul>
          </Card>
        </>
      )}
    </>
  );
}

// --- Investment envelope --------------------------------------------------------------------------------------

function EconomicsTab({ g, id, isPd }: { g: GrowthView; id: string; isPd: boolean }) {
  const e = g.envelope;
  const t = e.totals;
  const unestimated = e.activities.filter((a) => a.effortDays === null || a.costGbp === null).length;
  return (
    <>
      <Card>
        <SectionTitle
          title="Investment envelope"
          description="What the integration and the approved initiatives cost and return, in one place. It covers the 100-day plan's one-off costs and each approved opportunity's base case. The Portfolio Director approves it; any later change to what it covers needs approval again."
        />
        {t ? (
          <dl className="grid gap-x-8 gap-y-2 text-sm md:grid-cols-2" aria-label="Envelope totals">
            {[
              ["100-day plan one-off costs", money(t.planOneOff)],
              ["Growth initiatives one-off costs", money(t.growthOneOff)],
              [`Contingency (${e.contingencyPct}%)`, money(t.contingency)],
              ["Total investment", money(t.totalInvestment)],
              ["Recurring cost a year", money(t.recurringCostPerYear)],
              ["Annual benefit at run-rate (EBITDA)", money(t.annualBenefit)],
              ["Benefit in the first six months", money(t.sixMonthBenefit)],
              ["Run-rate EBITDA after recurring costs", money(t.runRateEbitda)],
            ].map(([k, v]) => (
              <div key={k} className="flex justify-between gap-4 border-b border-line py-1">
                <dt className="text-ink-muted">{k}</dt>
                <dd className="font-semibold text-ink">{v}</dd>
              </div>
            ))}
          </dl>
        ) : (
          <p className="text-sm text-ink-muted">Not calculable until a gross margin is approved (revenue benefits need it).</p>
        )}
        {t && <p className="mt-3 text-xs text-ink-muted">Formula: {t.formula}. Benefits of initiatives left out after an overlap decision count as zero; their costs still count.</p>}
      </Card>

      <Card className={e.problems.length ? "border-warning/40" : undefined}>
        <SectionTitle title="Approval" description="Checked by code. The envelope can be approved once nothing below is outstanding." />
        {e.problems.length > 0 ? (
          <ul className="mb-4 space-y-1 text-sm text-ink" aria-label="Envelope problems">
            {e.problems.map((p) => (
              <li key={p}><AlertTriangle className="mr-1 inline size-4 text-warning" aria-hidden />{p}</li>
            ))}
          </ul>
        ) : (
          <p className="mb-4 text-sm text-ink"><CheckCircle2 className="mr-1 inline size-4 text-good" aria-hidden />Nothing outstanding.</p>
        )}
        {e.approval && (
          <p className="mb-4 text-sm text-ink" data-testid="envelope-status">
            {e.approval.current ? "Approved" : "Changed since approval"}: last approved by {e.approval.by} on {dateFmt.format(e.approval.at)}
            {e.approval.note ? ` (“${e.approval.note}”)` : ""}.
            {!e.approval.current && " Something it covers has changed, so it needs approving again."}
          </p>
        )}
        {isPd ? (
          <div className="grid gap-6">
            <ContingencyForm acquisitionId={id} value={e.contingencyPct} />
            {!e.approval?.current && <ApproveEnvelope acquisitionId={id} ready={e.problems.length === 0} />}
          </div>
        ) : (
          <p className="text-sm text-ink-muted">Only the Portfolio Director sets the contingency and approves the envelope.</p>
        )}
      </Card>

      <Card>
        <SectionTitle
          title="Plan costs and effort"
          description={`Generated activities carry illustrative effort and cost estimates from the activity rules; people can change them on Integration. ${unestimated ? `${unestimated} activit${unestimated === 1 ? "y has" : "ies have"} no estimate yet.` : ""}`}
        />
        {e.activities.length === 0 ? (
          <p className="text-sm text-ink-muted">The 100-day plan has no activities yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-left text-sm" aria-label="Plan costs">
              <thead className="text-xs uppercase tracking-wide text-ink-muted">
                <tr>
                  <th className="py-1 pr-3">Activity</th>
                  <th className="py-1 pr-3">Effort (days)</th>
                  <th className="py-1">One-off cost</th>
                </tr>
              </thead>
              <tbody className="text-ink">
                {e.activities.map((a) => (
                  <tr key={a.ref} className="border-t border-line">
                    <td className="py-1.5 pr-3"><span className="font-mono text-xs text-ink-muted">{a.ref}</span> {a.title}</td>
                    <td className="py-1.5 pr-3">{a.effortDays ?? "Not estimated"}</td>
                    <td className="py-1.5">{a.costGbp === null ? "Not estimated" : money(a.costGbp)}</td>
                  </tr>
                ))}
                <tr className="border-t border-line font-semibold">
                  <td className="py-1.5 pr-3">Total</td>
                  <td className="py-1.5 pr-3">{e.activities.reduce((s, a) => s + (a.effortDays ?? 0), 0)}</td>
                  <td className="py-1.5">{t ? money(t.planOneOff) : "See envelope"}</td>
                </tr>
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}
