import { AlertTriangle } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, SectionTitle } from "@/components/ui/card";
import type { MessageAudience } from "@/generated/prisma/enums";
import { AUDIENCES, DIFFICULTIES, MIN_RESPONSES, STATEMENTS, teamName, TEAMS } from "@/modules/people/change-plan";
import type { ChangePlan } from "@/modules/people/queries";
import { AddChange, AddMessage, ChangeControls, CheckInControls, MessageControls, RecordCheckIn } from "./change-controls";

/** The communication plan, change list and staff check-ins (D-34 part 2). */
export type PeopleRights = { canEdit: boolean; canDescribeChange: boolean; canApproveRetention: boolean };

const audiences = Object.entries(AUDIENCES).map(([key, name]) => ({ key, name }));
const dateFmt = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const MESSAGE_STATUS = { DRAFT: ["warning", "Draft"], CHECKED: ["accent", "Checked by HR"], APPROVED: ["good", "Approved"] } as const;
const DIFFICULTY_TONE = { LOW: "good", MEDIUM: "warning", HIGH: "critical" } as const;

function Warning({ children }: { children: React.ReactNode }) {
  return <p className="mt-1 text-sm text-warning"><AlertTriangle className="mr-1 inline size-4" aria-hidden />{children}</p>;
}

export function dayText(day: number, date: Date | null) {
  const words = day === 0 ? "Day 1" : day < 0 ? `${-day} ${day === -1 ? "day" : "days"} before completion` : `${day} ${day === 1 ? "day" : "days"} after completion`;
  return date ? `${dateFmt.format(date)} (${words})` : words;
}

/** The wording itself, shown the same way to the deal team and to the acquired leaders. */
export function MessageText({ m }: { m: { audience: MessageAudience; body: string; likelyQuestions: string | null; senderRole: string } }) {
  return (
    <>
      <p className="mt-1 text-sm text-ink-muted">For: {AUDIENCES[m.audience]} · Delivered by: {m.senderRole}</p>
      <p className="mt-2 rounded-lg bg-surface p-3 text-sm whitespace-pre-wrap text-ink">{m.body}</p>
      {m.likelyQuestions && (
        <details className="mt-2 text-sm">
          <summary className="cursor-pointer text-link">Likely questions</summary>
          <p className="mt-1 whitespace-pre-wrap text-ink">{m.likelyQuestions}</p>
        </details>
      )}
    </>
  );
}

export function MessagesTab({ plan, rights, id }: { plan: ChangePlan; rights: PeopleRights; id: string }) {
  return (
    <>
      <Card>
        <SectionTitle title="Communication plan" description="Who hears what, from whom and when. A2IK never sends a message." help="HR checks each message, then a different person approves it. Dates move with the completion date." />
        {plan.messages.length === 0 ? (
          <p className="text-[15px] text-ink-muted">No messages yet.</p>
        ) : (
          <ul className="divide-y divide-line" aria-label="Messages">
            {plan.messages.map((m) => {
              const [tone, status] = MESSAGE_STATUS[m.status];
              return (
                <li key={m.id} className="py-4" data-testid="message">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-ink">{m.title}</span>
                    <Badge tone={tone}>{status}</Badge>
                    {m.sharedAt && <Badge tone="accent">Shared with acquired leadership</Badge>}
                  </div>
                  <p className="mt-1 text-sm text-ink">{dayText(m.day, m.date)}</p>
                  {m.warning && <Warning>{m.warning}</Warning>}
                  <MessageText m={m} />
                  {m.returnNote && <Warning>Sent back: {m.returnNote}</Warning>}
                  <p className="mt-2 text-sm text-ink-muted">
                    HR check: {m.checkedBy ?? "not yet"} · Approval: {m.approvedBy ?? (m.day <= 0 ? "not yet, by the Portfolio Director" : "not yet, by the Portfolio Director or Integration Manager")}
                  </p>
                  <MessageControls
                    acquisitionId={id}
                    m={{ id: m.id, version: m.version, status: m.status, shared: m.sharedAt !== null, audience: m.audience, title: m.title, body: m.body, likelyQuestions: m.likelyQuestions, senderRole: m.senderRole, day: m.day }}
                    audiences={audiences}
                    can={{ edit: rights.canDescribeChange, check: rights.canEdit, approve: m.canApprove, sendBack: m.canSendBack, share: plan.canShare }}
                  />
                </li>
              );
            })}
          </ul>
        )}
      </Card>
      {rights.canDescribeChange && (
        <Card>
          <SectionTitle title="Draft a message" description="Messages dated up to Day 1 need the Portfolio Director's approval." />
          <AddMessage acquisitionId={id} audiences={audiences} />
        </Card>
      )}
    </>
  );
}

export function ChangesTab({ plan, rights, id }: { plan: ChangePlan; rights: PeopleRights; id: string }) {
  return (
    <>
      <Card>
        <SectionTitle title="What changes for teams" description="The Integration Manager describes each change and HR rates its effect. The Portfolio Director approves those that alter the mandate." />
        {plan.busy.length > 0 && (
          <div className="mb-3" data-testid="busy-teams">
            {plan.busy.map((b) => <Warning key={`${b.team}-${b.month}`}>{b.team}: {b.changes.length} changes in {b.month} ({b.changes.join(", ")}).</Warning>)}
          </div>
        )}
        {plan.changes.length === 0 ? (
          <p className="text-[15px] text-ink-muted">No changes yet.</p>
        ) : (
          <ul className="divide-y divide-line" aria-label="Changes">
            {plan.changes.map((c) => (
              <li key={c.id} className="py-4" data-testid="change">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-ink">{c.title}</span>
                  {c.difficulty ? <Badge tone={DIFFICULTY_TONE[c.difficulty]}>{DIFFICULTIES[c.difficulty]} effect</Badge> : <Badge tone="warning">Not rated</Badge>}
                  {c.altersMandate && <Badge tone={c.approvedAt ? "good" : "warning"}>{c.approvedAt ? "Mandate change approved" : "Alters the mandate, not approved"}</Badge>}
                </div>
                <p className="mt-1 text-sm text-ink">{c.teams.map(teamName).join(", ")} · {dayText(c.startDay, c.date)}</p>
                {c.leadersConcern && <p className="mt-1 text-sm text-ink">Acquired leaders say: {c.leadersConcern}</p>}
                {c.support && <p className="mt-1 text-sm text-ink">Support: {c.support}</p>}
                <ChangeControls
                  acquisitionId={id}
                  c={{ id: c.id, version: c.version, title: c.title, teams: c.teams, startDay: c.startDay, altersMandate: c.altersMandate, leadersConcern: c.leadersConcern, difficulty: c.difficulty, support: c.support }}
                  teams={TEAMS}
                  can={{ edit: rights.canDescribeChange, rate: rights.canEdit, approve: rights.canApproveRetention && c.altersMandate && c.ratedAt !== null && c.approvedAt === null }}
                />
              </li>
            ))}
          </ul>
        )}
      </Card>
      {rights.canDescribeChange && (
        <Card>
          <SectionTitle title="Add a change" />
          <AddChange acquisitionId={id} teams={TEAMS} />
        </Card>
      )}
    </>
  );
}

export function CheckInsTab({ plan, rights, id }: { plan: ChangePlan; rights: PeopleRights; id: string }) {
  const next = plan.checkInsDue[0];
  return (
    <>
      <Card>
        <SectionTitle title="Staff check-ins" description={`Four short statements at Day 30, 60 and 100. Run the survey outside A2IK and type in company-wide totals. A2IK has nowhere to keep a name or a single answer, and refuses fewer than ${MIN_RESPONSES} answers.`} />
        {plan.checkIns.length === 0 ? (
          <p className="text-[15px] text-ink-muted">No check-ins recorded yet.{!next && " The first is due 30 days into the deal, once completion is recorded."}</p>
        ) : (
          <table className="w-full text-left text-sm" aria-label="Share of people who agree">
            <thead>
              <tr className="border-b border-line text-ink-muted">
                <th className="py-2 pr-4 font-medium">Share who agree</th>
                {plan.checkIns.map((c) => <th key={c.id} className="py-2 pr-4 font-medium">Day {c.day} ({c.responses} answers)</th>)}
              </tr>
            </thead>
            <tbody>
              {plan.trend.map((s) => (
                <tr key={s.key} className="border-b border-line text-ink">
                  <td className="py-2 pr-4">{s.text}</td>
                  {s.results.map((r) => (
                    <td key={r.day} className="py-2 pr-4">
                      {r.agree}%{r.change !== null && <span className={r.change < 0 ? "text-critical" : "text-ink-muted"}> ({r.change === 0 ? "no change" : `${r.change > 0 ? "up" : "down"} ${Math.abs(r.change)} points`})</span>}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {plan.checkIns.map((c) => (
          <div key={c.id} className="mt-4" data-testid={`check-in-${c.day}`}>
            <p className="text-sm text-ink"><span className="font-semibold">After Day {c.day}:</span> {c.action ?? "The Integration Manager hasn't said what happens next."}</p>
            <CheckInControls acquisitionId={id} id={c.id} day={c.day} action={c.action} can={{ act: rights.canDescribeChange, remove: rights.canEdit }} />
          </div>
        ))}
      </Card>
      {next && rights.canEdit && (
        <Card>
          <SectionTitle title={`Record the Day ${next.day} check-in`} description={`Due ${dateFmt.format(next.due)}.`} />
          <RecordCheckIn acquisitionId={id} day={next.day} statements={STATEMENTS} minimum={MIN_RESPONSES} />
        </Card>
      )}
    </>
  );
}
