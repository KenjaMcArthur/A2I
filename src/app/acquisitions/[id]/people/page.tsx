import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AlertTriangle, CheckCircle2 } from "lucide-react";
import { PageBody, PageHero } from "@/components/ui/page-hero";
import { Card, SectionTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { AccessDeniedError } from "@/security/access";
import { getCurrentUser } from "@/security/session";
import { WORKSTREAMS } from "@/modules/assessment/library";
import { formatNumber } from "@/modules/knowledge-base/values";
import { GUIDANCE_CHECKED_ON } from "@/modules/people/library";
import { getSharedMessages } from "@/modules/people/messages";
import { getChangePlan, getPeople, type People } from "@/modules/people/queries";
import { dayToDate } from "@/modules/planning/dependencies";
import { RETENTION_LABELS } from "@/modules/people/roles";
import { loadAcquisitionForPage } from "../data";
import { ChangesTab, CheckInsTab, dayText, MessagesTab, MessageText } from "./change-tabs";
import { AddRole, CheckControls, OfferDecision, ProposeOffer, ProposeRoles, RoleControls, StartChecks } from "./controls";

/**
 * People (D-34): key roles, retention, employment checks, the communication plan, changes and staff check-ins. Only the
 * HR lead, Integration Manager and Portfolio Director can open it. The acquired company's leaders see only the messages
 * shared with them, once their access is released. Anyone else sees "not found".
 */
const TABS = [
  { key: "roles", label: "Key roles" },
  { key: "retention", label: "Retention" },
  { key: "checks", label: "Employment checks" },
  { key: "messages", label: "Communication plan" },
  { key: "changes", label: "Changes" },
  { key: "check-ins", label: "Staff check-ins" },
] as const;
type Tab = (typeof TABS)[number]["key"];

const STATUS = { PROPOSED: ["warning", "Proposed"], APPROVED: ["good", "Approved"], REJECTED: ["critical", "Rejected"], SUPERSEDED: ["neutral", "Superseded"] } as const;
const dateFmt = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const months = (n: number | null) => (n === null ? "Not known" : `${n} month${n === 1 ? "" : "s"}`);
const workstreams = WORKSTREAMS.map((w) => ({ key: w.key, name: w.name }));

export default function PeoplePage({ params, searchParams }: PageProps<"/acquisitions/[id]/people">) {
  return (
    <Suspense fallback={<PageHero title="People" subtitle="Loading…" />}>
      <PeopleView params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function PeopleView({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { id } = await params;
  const requested = (await searchParams).tab;
  const tab: Tab = TABS.find((t) => t.key === requested)?.key ?? "roles";
  const { acquisition } = await loadAcquisitionForPage(id);
  const user = await getCurrentUser();
  let p: People;
  try {
    p = await getPeople(user.id, id);
  } catch (e) {
    if (e instanceof AccessDeniedError) return <SharedMessages userId={user.id} id={id} codeName={acquisition.codeName} />;
    throw e;
  }
  const plan = tab === "messages" || tab === "changes" || tab === "check-ins" ? await getChangePlan(user.id, id) : null;
  const tiles = [
    { label: "Approved key roles", value: String(p.summary.approved) },
    { label: "Critical roles with a gap", value: String(p.summary.criticalGaps) },
    { label: "Retention offers to decide", value: String(p.summary.offersWaiting) },
    { label: "Employment checks answered", value: p.checksApply ? `${p.summary.checksAnswered} of ${p.checksTotal}` : "UK deals only" },
  ];

  return (
    <>
      <PageHero eyebrow={acquisition.codeName} title="People" subtitle="Key roles, messages and change. Only the HR lead, Integration Manager and Portfolio Director can see this page." />
      <PageBody>
        {!p.canEdit && (
          <p role="status" className="rounded-lg bg-surface px-4 py-2 text-sm text-ink">
            {p.hasHrLead ? "The HR lead makes changes on this page." : "The Integration Manager makes changes on this page until an HR lead joins the team."}
            {p.canApproveRetention && " You decide retention offers, messages up to Day 1 and changes to the mandate."}
            {p.canDescribeChange && " You draft messages, describe changes and act on check-ins."}
          </p>
        )}
        <ul className="grid grid-cols-2 gap-4 md:grid-cols-4" aria-label="People summary">
          {tiles.map((t) => (
            <li key={t.label} className="rounded-card border border-line bg-card p-4">
              <div className="text-2xl font-semibold text-ink">{t.value}</div>
              <div className="text-sm text-ink-muted">{t.label}</div>
            </li>
          ))}
        </ul>
        <nav aria-label="People sections" className="flex flex-wrap gap-2 border-b border-line">
          {TABS.map((t) => (
            <Link
              key={t.key}
              href={`/acquisitions/${id}/people?tab=${t.key}`}
              aria-current={t.key === tab ? "page" : undefined}
              className={cn("-mb-px border-b-2 px-4 py-2 text-sm font-semibold", t.key === tab ? "border-teal-700 text-teal-800" : "border-transparent text-ink-muted hover:text-ink")}
            >
              {t.label}
            </Link>
          ))}
        </nav>
        {tab === "roles" && <RolesTab p={p} id={id} />}
        {tab === "retention" && <RetentionTab p={p} id={id} />}
        {tab === "checks" && <ChecksTab p={p} id={id} />}
        {plan && tab === "messages" && <MessagesTab plan={plan} rights={p} id={id} />}
        {plan && tab === "changes" && <ChangesTab plan={plan} rights={p} id={id} />}
        {plan && tab === "check-ins" && <CheckInsTab plan={plan} rights={p} id={id} />}
      </PageBody>
    </>
  );
}

/** What the acquired company's leaders see: the messages they are asked to deliver, and nothing else from this page. */
async function SharedMessages({ userId, id, codeName }: { userId: string; id: string; codeName: string }) {
  let shared;
  try {
    shared = await getSharedMessages(userId, id);
  } catch (e) {
    if (e instanceof AccessDeniedError) notFound();
    throw e;
  }
  return (
    <>
      <PageHero eyebrow={codeName} title="Messages to deliver" subtitle="Approved messages the deal team has shared with you." />
      <PageBody>
        <Card>
          {shared.messages.length === 0 ? (
            <p className="text-[15px] text-ink-muted">Nothing has been shared with you yet.</p>
          ) : (
            <ul className="divide-y divide-line" aria-label="Messages to deliver">
              {shared.messages.map((m) => (
                <li key={m.id} className="py-4" data-testid="shared-message">
                  <span className="font-semibold text-ink">{m.title}</span>
                  <p className="mt-1 text-sm text-ink">{dayText(m.day, shared.completion ? dayToDate(shared.completion, m.day) : null)}</p>
                  <MessageText m={m} />
                </li>
              ))}
            </ul>
          )}
        </Card>
      </PageBody>
    </>
  );
}

function RolesTab({ p, id }: { p: People; id: string }) {
  return (
    <>
      {p.canEdit && (
        <Card>
          <SectionTitle title="Find key roles" description="Read a document that describes roles, or add one yourself. Reading a second document adds to roles still waiting for review." />
          <ProposeRoles acquisitionId={id} documents={p.documents} />
          <AddRole acquisitionId={id} documents={p.documents} workstreams={workstreams} />
        </Card>
      )}
      <Card>
        <SectionTitle title="Key roles" description="Code checks each role for a missing stand-in and for a leaving date that is too early for the handover. It rates the gap in the role, never the person." />
        {p.hiddenRoles > 0 && (
          <p className="mb-3 text-sm text-warning">
            <AlertTriangle className="mr-1 inline size-4" aria-hidden />
            {p.hiddenRoles} more {p.hiddenRoles === 1 ? "role quotes" : "roles quote"} a document you can&apos;t open. Ask the Integration Manager to mark it &ldquo;HR and people&rdquo; on the Documents page.
          </p>
        )}
        {p.roles.length === 0 ? (
          <p className="text-[15px] text-ink-muted">No key roles yet.</p>
        ) : (
          <ul className="divide-y divide-line" aria-label="Key roles">
            {p.roles.map((r) => {
              const [tone, label] = STATUS[r.status];
              const verified = r.citations.every((c) => c.quoteVerified);
              return (
                <li key={r.id} className="py-4" data-testid="key-role">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-ink">{r.title}</span>
                    <Badge>{r.workstreamName}</Badge>
                    <Badge tone={tone}>{label}</Badge>
                    {r.critical && r.gaps.length > 0 ? <Badge tone="critical">Critical gap</Badge> : r.gaps.length > 0 ? <Badge tone="warning">Gap</Badge> : r.critical && <Badge tone="teal">Critical role</Badge>}
                  </div>
                  <p className="mt-1 text-sm text-ink">{r.why}</p>
                  {r.gaps.map((g) => (
                    <p key={g} className="mt-1 text-sm text-critical"><AlertTriangle className="mr-1 inline size-4" aria-hidden />{g}</p>
                  ))}
                  {r.timing && <p className="mt-1 text-sm text-ink">{r.timing}</p>}
                  <dl className="mt-2 grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2 lg:grid-cols-3">
                    {[
                      ["Holder", r.vacant ? "Vacant" : (r.holderName ?? "Not named")],
                      ["Stand-in", r.standIn ?? "Nobody"],
                      ["Notice period", months(r.noticeMonths)],
                      ["Leaves after completion", r.leavesAfterMonths === null ? "Not known" : `After ${months(r.leavesAfterMonths)}`],
                      ["Handover needs", months(r.handoverMonths)],
                      ["Retention", r.offer === "APPROVED" ? "Offer approved" : r.offer === "PROPOSED" ? "Offer proposed" : RETENTION_LABELS[r.retention]],
                    ].map(([k, v]) => (
                      <div key={k}><dt className="inline text-ink-muted">{k}: </dt><dd className="inline text-ink">{v}</dd></div>
                    ))}
                  </dl>
                  {r.reviewNote && <p className="mt-1 text-sm text-ink-muted">Note: {r.reviewNote}</p>}
                  {r.statedBy && <p className="mt-2 text-sm text-ink-muted">Management statement: {r.statedBy}{r.statedOn && `, ${dateFmt.format(r.statedOn)}`}</p>}
                  <ul className="mt-2 space-y-1">
                    {r.citations.map((c, n) => (
                      <li key={n} className="text-sm text-ink-muted">
                        {c.quoteVerified ? <CheckCircle2 className="mr-1 inline size-4 text-good" aria-label="Quote verified" /> : <AlertTriangle className="mr-1 inline size-4 text-critical" aria-label="Quote, number or name not found in source" />}
                        &ldquo;{c.quote}&rdquo;{" "}
                        <Link href={`/acquisitions/${id}/documents/${c.versionId}`} className="text-teal-700 underline">{c.documentTitle}, {c.locator}</Link>
                      </li>
                    ))}
                  </ul>
                  {p.canEdit && (r.status === "PROPOSED" || r.status === "APPROVED") && (
                    <RoleControls
                      acquisitionId={id}
                      id={r.id}
                      status={r.status}
                      verified={verified}
                      workstreams={workstreams}
                      values={{ title: r.title, workstream: r.workstream, holderName: r.holderName, vacant: r.vacant, critical: r.critical, why: r.why, noticeMonths: r.noticeMonths, standIn: r.standIn, leavesAfterMonths: r.leavesAfterMonths, handoverMonths: r.handoverMonths, retention: r.retention }}
                    />
                  )}
                </li>
              );
            })}
          </ul>
        )}
        <p className="mt-3 text-sm text-ink-muted">Approved roles with work to do become activities the next time the Integration Manager updates the 100-day plan. Everyone on the deal can read the plan, so those activities never say who may leave.</p>
      </Card>
    </>
  );
}

function RetentionTab({ p, id }: { p: People; id: string }) {
  const available = p.roles.filter((r) => r.status === "APPROVED" && !r.vacant).map((r) => ({ id: r.id, title: r.title }));
  return (
    <>
      <Card>
        <SectionTitle title="Retention offers" description="The HR lead proposes and the Portfolio Director approves. An approved offer adds its total cost the next time the 100-day plan is updated." />
        {p.packages.length === 0 ? (
          <p className="text-[15px] text-ink-muted">No offers yet.</p>
        ) : (
          <ul className="divide-y divide-line" aria-label="Retention offers">
            {p.packages.map((o) => {
              const [tone, label] = STATUS[o.status];
              return (
                <li key={o.id} className="py-4" data-testid="retention-offer">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-ink">{o.title}</span>
                    <Badge tone={tone}>{label}</Badge>
                  </div>
                  <p className="mt-1 text-sm text-ink">Total cost: {formatNumber(o.totalCostGbp, "GBP")} for {o.roles.map((r) => r.title).join(", ")}</p>
                  <p className="mt-1 text-sm text-ink-muted">{o.terms}</p>
                  {o.decisionNote && <p className="mt-1 text-sm text-ink-muted">Decision note: {o.decisionNote}</p>}
                  {p.canApproveRetention && (o.status === "PROPOSED" || o.status === "APPROVED") && <OfferDecision acquisitionId={id} id={o.id} status={o.status} />}
                </li>
              );
            })}
          </ul>
        )}
      </Card>
      {p.canEdit && (
        <Card>
          <SectionTitle title="Propose an offer" description="Give one total for at least two roles, so it never shows one person's pay. Don't write individual amounts." />
          {available.length < 2 ? <p className="text-[15px] text-ink-muted">Approve at least two filled key roles first.</p> : <ProposeOffer acquisitionId={id} roles={available} />}
        </Card>
      )}
    </>
  );
}

function ChecksTab({ p, id }: { p: People; id: string }) {
  if (!p.checksApply) {
    return <Card><p className="text-[15px] text-ink-muted">These questions are about UK employment law, and this deal isn&apos;t in the UK. Take local advice.</p></Card>;
  }
  return (
    <Card>
      <SectionTitle title="Questions for a UK employment lawyer" description="This is not legal advice. A2IK records what the lawyer says and never decides the answer. The 100-day plan can't be approved while a question is open." />
      <p className="mb-3 text-sm text-ink-muted">The summaries were last compared with the official pages on {dateFmt.format(GUIDANCE_CHECKED_ON)}. The rules change during 2027, so check the links again.</p>
      {p.checks.length < p.checksTotal && (p.canEdit ? <StartChecks acquisitionId={id} /> : <p className="text-[15px] text-ink-muted">The questions haven&apos;t been started.</p>)}
      <ul className="divide-y divide-line" aria-label="Employment checks">
        {p.checks.map((c) => (
          <li key={c.id} className="py-4" data-testid={`check-${c.libraryKey}`}>
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold text-ink">{c.question.question}</span>
              <Badge tone={c.answer ? "good" : "warning"}>{c.answer ? "Answered" : "Open"}</Badge>
            </div>
            <p className="mt-1 text-sm text-ink-muted">
              {c.question.guidance} {c.question.sources.map((s) => <a key={s.url} href={s.url} target="_blank" rel="noreferrer" className="mr-2 text-teal-700 underline">{s.label}</a>)}
            </p>
            <p className="mt-1 text-sm text-ink">Owner: {c.owner?.name ?? "Nobody"} · Due: {dueText(c.dueDay)}{c.due && ` (${dateFmt.format(c.due)})`}</p>
            {c.answer && <p className="mt-2 rounded-lg bg-surface p-3 text-sm whitespace-pre-wrap text-ink">{c.answer}<span className="mt-1 block text-ink-muted">{c.answeredBy}{c.answeredOn && `, ${dateFmt.format(c.answeredOn)}`}</span></p>}
            {p.canEdit && <CheckControls acquisitionId={id} id={c.id} answered={c.answer !== null} ownerId={c.ownerId} dueDay={c.dueDay} people={p.people} />}
          </li>
        ))}
      </ul>
    </Card>
  );
}

function dueText(day: number) {
  if (day === 0) return "Day 1";
  return day < 0 ? `${-day} days before completion` : `${day} days after completion`;
}
