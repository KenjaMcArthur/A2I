import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { workstreamName } from "@/modules/assessment/library";
import { CARD_KINDS, COLUMNS, filterCards, GROUPS, groupOf, sortCards, type BoardCard, type BoardFilter } from "@/modules/board/columns";
import type { Board } from "@/modules/board/queries";
import { AssignCard, MoveCard } from "./move-card";

/** The Board tab (decision D-31): all the deal's work as rows, grouped by when it is due, with a solid
 * block for its status (D-35). Filters are kept in the page address. */
const SHOWN = 8;
const STATUS = {
  TODO: "bg-todo text-white",
  IN_PROGRESS: "bg-warning-solid text-warning-ink",
  NEEDS_APPROVAL: "bg-info text-white",
  DONE: "bg-good text-white",
  BLOCKED: "bg-critical text-white",
} as const;
const EDGE = {
  DECISIONS: "border-l-info",
  UP_TO_DAY_1: "border-l-group-1",
  DAYS_1_TO_30: "border-l-group-2",
  AFTER_DAY_30: "border-l-group-3",
  NO_DATE: "border-l-todo",
  DONE: "border-l-good",
} as const;
const dateFmt = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const columnLabel = Object.fromEntries(COLUMNS.map((c) => [c.key, c.label]));
const kindLabel = Object.fromEntries(CARD_KINDS.map((k) => [k.key, k.label]));
const select = "mt-1 block max-w-56 rounded-lg border border-line bg-card px-3 py-2 text-sm";

export function BoardTab({ board, acquisitionId, filter }: { board: Board; acquisitionId: string; filter: BoardFilter }) {
  if (board.cards.length === 0) {
    return (
      <Card>
        <p className="font-medium text-ink">Nothing on the board yet</p>
        <p className="mt-1 text-[15px] text-ink-muted">
          Work appears here by itself as the deal moves on. Start by{" "}
          <Link href={`/acquisitions/${acquisitionId}/documents`} className="text-link underline">uploading its documents</Link>.
        </p>
      </Card>
    );
  }
  const cards = sortCards(filterCards(board.cards, filter));
  const workstreams = [...new Set(board.cards.flatMap((c) => (c.workstream ? [c.workstream] : [])))].sort();
  const owners = [...new Set(board.cards.flatMap((c) => c.owners))].sort((a, b) => a.localeCompare(b, "en"));

  return (
    <>
      <Card>
        <form className="flex flex-wrap items-end gap-3" aria-label="Filter the board">
          <input type="hidden" name="view" value="board" />
          <label className="text-sm font-medium text-ink">
            Workstream
            <select key={filter.workstream} name="ws" defaultValue={filter.workstream ?? ""} className={select}>
              <option value="">All workstreams</option>
              {workstreams.map((w) => <option key={w} value={w}>{workstreamName(w)}</option>)}
            </select>
          </label>
          <label className="text-sm font-medium text-ink">
            Owner
            <select key={filter.owner} name="owner" defaultValue={filter.owner ?? ""} className={select}>
              <option value="">Anyone</option>
              {owners.map((o) => <option key={o} value={o}>{o}</option>)}
            </select>
          </label>
          <label className="text-sm font-medium text-ink">
            Type of work
            <select key={filter.kind} name="kind" defaultValue={filter.kind ?? ""} className={select}>
              <option value="">All types</option>
              {CARD_KINDS.map((k) => <option key={k.key} value={k.key}>{k.label}</option>)}
            </select>
          </label>
          <label className="flex items-center gap-2 py-2 text-sm font-medium text-ink">
            <input key={String(filter.mine)} type="checkbox" name="mine" value="1" defaultChecked={filter.mine} /> Only mine
          </label>
          <button type="submit" className="rounded-lg border border-line bg-card px-4 py-2 text-sm font-medium text-ink hover:bg-surface">Filter</button>
          <Link href={`/acquisitions/${acquisitionId}?view=board`} className="py-2 text-sm text-link underline">Clear</Link>
        </form>
      </Card>
      <StatusBar cards={cards} />
      {cards.length === 0 && <p className="text-[15px] text-ink-muted">Nothing matches these filters.</p>}
      {GROUPS.map((group) => {
        const own = cards.filter((c) => groupOf(c) === group.key);
        if (own.length === 0) return null;
        const rows = (some: BoardCard[], label: string) => <Rows cards={some} label={label} edge={EDGE[group.key]} people={board.people} acquisitionId={acquisitionId} />;
        return (
          <section key={group.key} aria-label={group.label}>
            <h2 className="mb-2 text-xl font-bold tracking-tight text-ink">
              {group.label} <span className="tabular text-base font-normal text-ink-muted">{own.length}</span>
            </h2>
            {group.key === "DONE" ? (
              <details>
                <summary className="cursor-pointer text-sm font-medium text-link">Show finished work</summary>
                <div className="mt-2">{rows(own, group.label)}</div>
              </details>
            ) : (
              <>
                {rows(own.slice(0, SHOWN), group.label)}
                {own.length > SHOWN && (
                  <details className="mt-2">
                    <summary className="cursor-pointer text-sm font-medium text-link">Show {own.length - SHOWN} more</summary>
                    <div className="mt-2">{rows(own.slice(SHOWN), `More in ${group.label}`)}</div>
                  </details>
                )}
              </>
            )}
          </section>
        );
      })}
    </>
  );
}

/** One bar for all the work shown: how much is in each status. The words below carry the same numbers. */
function StatusBar({ cards }: { cards: BoardCard[] }) {
  const parts = [
    ...[...COLUMNS].reverse().map((c) => ({ key: c.key, label: c.label, n: cards.filter((x) => x.column === c.key && !x.blocked).length })),
    { key: "BLOCKED" as const, label: "Blocked", n: cards.filter((x) => x.blocked).length },
  ].filter((p) => p.n > 0);
  return (
    <div>
      <div className="flex h-6 overflow-hidden rounded" aria-hidden>
        {parts.map((p) => <span key={p.key} className={STATUS[p.key]} style={{ width: `${(p.n / cards.length) * 100}%` }} />)}
      </div>
      <ul className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm text-ink" aria-label="Work by status">
        {parts.map((p) => (
          <li key={p.key} className="flex items-center gap-1.5">
            <span className={`size-3 rounded-sm ${STATUS[p.key]}`} aria-hidden /> {p.label} <span className="tabular font-semibold">{p.n}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

const cell = "border border-line px-3 py-2 align-top";

function Rows({ cards, people, acquisitionId, label, edge }: { cards: BoardCard[]; people: Board["people"]; acquisitionId: string; label: string; edge: string }) {
  return (
    <div className="overflow-x-auto">
      {/* Fixed column widths, so the groups line up with each other. */}
      <table aria-label={label} className="w-full min-w-[60rem] table-fixed border-collapse text-left text-sm">
        <thead className="text-[13px] text-ink-muted">
          <tr>
            <th scope="col" className={`${cell} border-l-8 ${edge} font-medium`}>Work</th>
            <th scope="col" className={`${cell} w-44 font-medium`}>Workstream</th>
            <th scope="col" className={`${cell} w-44 font-medium`}>Owner</th>
            <th scope="col" className={`${cell} w-28 font-medium`}>Due</th>
            <th scope="col" className={`${cell} w-36 text-center font-medium`}>Status</th>
            <th scope="col" className={`${cell} w-44 font-medium`}>Change</th>
          </tr>
        </thead>
        <tbody>
          {cards.map((c) => (
            <tr key={c.key}>
              <th scope="row" className={`${cell} border-l-8 ${edge} font-normal`}>
                <Link href={c.href} className="text-[15px] font-semibold text-ink hover:underline">{c.title}</Link>
                <p className="mt-0.5 text-[13px] text-ink-muted">{[kindLabel[c.kind], c.detail].filter(Boolean).join(" · ")}</p>
                <CardFlags card={c} showBlocked={false} />
              </th>
              <td className={cell}>{c.workstream ? workstreamName(c.workstream) : ""}</td>
              <td className={c.owners.length ? cell : `${cell} text-ink-muted`}>{c.owners.length ? c.owners.join(", ") : "No owner"}</td>
              <td className={`${cell} tabular`}>{c.due ? dateFmt.format(c.due) : ""}</td>
              <td className={`border border-line px-3 py-2 text-center align-middle font-semibold ${STATUS[c.blocked ? "BLOCKED" : c.column]}`}>{c.blocked ? "Blocked" : columnLabel[c.column]}</td>
              <td className={cell}>
                {c.move && <MoveCard key={c.move.current} acquisitionId={acquisitionId} title={c.title} move={c.move} />}
                {c.assign && <AssignCard key={`owner-${c.assign.ownerId}`} acquisitionId={acquisitionId} title={c.title} assign={c.assign} people={people} />}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Blocked, overdue and critical labels. Finished work shows none. The board's Status column already says "Blocked". */
export function CardFlags({ card, showBlocked = true }: { card: BoardCard; showBlocked?: boolean }) {
  const blocked = card.blocked && showBlocked;
  if (card.column === "DONE" || !(blocked || card.overdue || card.critical)) return null;
  return (
    <div className="mt-1.5 flex flex-wrap gap-1">
      {blocked && <Badge tone="critical">Blocked</Badge>}
      {card.overdue && <Badge tone="critical">Overdue</Badge>}
      {card.critical && <Badge tone="warning">Critical</Badge>}
    </div>
  );
}
