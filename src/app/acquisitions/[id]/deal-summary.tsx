import Link from "next/link";
import { Card, SectionTitle } from "@/components/ui/card";
import { workstreamName } from "@/modules/assessment/library";
import type { Board } from "@/modules/board/queries";
import { CardFlags } from "./board-tab";

/** The top of the Summary tab (decision D-31): how close, what to decide, what is in trouble, which workstreams. */
const SHOWN = 8;
const dateFmt = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

function dayOne(days: number | null, completion: Date | null) {
  if (days === null || !completion) return { value: "Not set", label: "Expected completion date" };
  const on = dateFmt.format(completion);
  if (days > 0) return { value: `${days} day${days === 1 ? "" : "s"}`, label: `To Day 1 (${on})` };
  // Day 0 in the plan is the completion day, which people call Day 1.
  return { value: `Day ${1 - days}`, label: `Day 1 was ${days === 0 ? "today" : on}` };
}

export function StatTiles({ board }: { board: Board }) {
  const s = board.summary;
  const tiles = [
    dayOne(s.daysToCompletion, s.completion),
    { value: s.planTotal ? `${s.planDone} of ${s.planTotal}` : "No plan yet", label: "Plan activities done" },
    { value: `${s.gatesPassed} of ${s.gatesTotal}`, label: "Approval gates passed" },
    { value: String(s.waiting), label: "Waiting for approval" },
    { value: String(s.troubled), label: "Overdue or blocked" },
  ];
  return (
    <ul aria-label="Headline figures" className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-5">
      {tiles.map((t) => (
        <li key={t.label} className="rounded-card border border-line bg-card p-4">
          <div className="tabular text-2xl font-semibold text-ink">{t.value}</div>
          <div className="text-sm text-ink-muted">{t.label}</div>
        </li>
      ))}
    </ul>
  );
}

export function DealSummary({ board, acquisitionId }: { board: Board; acquisitionId: string }) {
  const { decisions, attention, workstreams } = board.summary;
  return (
    <>
      <div className="grid items-start gap-6 xl:grid-cols-2">
        <Card>
          <SectionTitle title="Needs your decision" />
          {decisions.length === 0 ? (
            <p className="text-[15px] text-ink-muted">Nothing is waiting for your decision.</p>
          ) : (
            <ul aria-label="Needs your decision" className="divide-y divide-line">
              {decisions.map((c) => (
                <li key={c.key} className="py-2.5">
                  <Link href={c.href} className="text-[15px] text-teal-700 underline">{c.title}</Link>
                  {c.detail && <span className="text-sm text-ink-muted"> · {c.detail}</span>}
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card>
          <SectionTitle title="Needs attention" description="Unfinished work that is blocked, overdue or critical." />
          {attention.length === 0 ? (
            <p className="text-[15px] text-ink-muted">Nothing is blocked, overdue or critical.</p>
          ) : (
            <ul aria-label="Needs attention" className="divide-y divide-line">
              {attention.slice(0, SHOWN).map((c) => (
                <li key={c.key} className="py-2.5">
                  <Link href={c.href} className="text-[15px] text-ink hover:underline">{c.title}</Link>
                  <CardFlags card={c} />
                </li>
              ))}
            </ul>
          )}
          {attention.length > SHOWN && (
            <Link href={`/acquisitions/${acquisitionId}?view=board`} className="mt-3 inline-block text-sm text-teal-700 underline">
              {attention.length - SHOWN} more on the board
            </Link>
          )}
        </Card>
      </div>
      {workstreams.length > 0 && (
        <Card>
          <SectionTitle title="Progress by workstream" description="Cards for plan activities and due diligence. Day 1 items, reviews and grouped approvals are on the board." />
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs text-ink-muted">
                <tr>
                  {["Workstream", "To do", "In progress", "Needs approval", "Done", "Overdue or blocked"].map((h) => (
                    <th key={h} scope="col" className="py-2 pr-4 font-medium">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="tabular divide-y divide-line text-ink">
                {workstreams.map((w) => (
                  <tr key={w.workstream}>
                    <th scope="row" className="py-2 pr-4 font-normal">
                      <Link href={`/acquisitions/${acquisitionId}?view=board&ws=${w.workstream}`} className="text-teal-700 underline">{workstreamName(w.workstream)}</Link>
                    </th>
                    {[w.todo, w.inProgress, w.needsApproval, w.done].map((n, i) => <td key={i} className="py-2 pr-4">{n}</td>)}
                    <td className={w.troubled ? "py-2 pr-4 font-semibold text-critical" : "py-2 pr-4"}>{w.troubled}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </>
  );
}
