import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { workstreamName } from "@/modules/assessment/library";
import { CARD_KINDS, COLUMNS, filterCards, sortCards, type BoardCard, type BoardFilter } from "@/modules/board/columns";
import type { Board } from "@/modules/board/queries";
import { AssignCard, MoveCard } from "./move-card";

/** The Board tab (decision D-31): all the deal's work in four columns, with filters kept in the page address. */
const SHOWN = 6;
const COLUMN_COLOUR = {
  TODO: "bg-todo text-white",
  IN_PROGRESS: "bg-warning-solid text-warning-ink",
  NEEDS_APPROVAL: "bg-info text-white",
  DONE: "bg-good text-white",
} as const;
const dateFmt = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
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
      <div className="grid items-start gap-4 md:grid-cols-2 xl:grid-cols-4">
        {COLUMNS.map((col) => {
          const own = cards.filter((c) => c.column === col.key);
          return (
            <section key={col.key} aria-label={col.label} className="overflow-hidden rounded-card bg-surface px-3 pb-3">
              <h2 className={`-mx-3 flex items-center justify-between px-4 py-2.5 text-base font-bold ${COLUMN_COLOUR[col.key]}`}>
                {col.label} <span className="tabular">{own.length}</span>
              </h2>
              {own.length === 0 ? (
                <p className="px-1 py-3 text-sm text-ink-muted">Nothing here.</p>
              ) : (
                <CardList cards={own.slice(0, SHOWN)} people={board.people} acquisitionId={acquisitionId} label={col.label} />
              )}
              {own.length > SHOWN && (
                <details className="mt-3">
                  <summary className="cursor-pointer px-1 text-sm text-link">Show {own.length - SHOWN} more</summary>
                  <CardList cards={own.slice(SHOWN)} people={board.people} acquisitionId={acquisitionId} label={`More in ${col.label}`} />
                </details>
              )}
            </section>
          );
        })}
      </div>
    </>
  );
}

function CardList({ cards, people, acquisitionId, label }: { cards: BoardCard[]; people: Board["people"]; acquisitionId: string; label: string }) {
  return (
    <ul className="mt-3 space-y-3" aria-label={label}>
      {cards.map((c) => (
        <li key={c.key} className="rounded-lg border border-line bg-card p-3">
          <div className="text-xs text-ink-muted">{kindLabel[c.kind]}</div>
          <Link href={c.href} className="text-sm font-semibold text-ink hover:underline">{c.title}</Link>
          {c.detail && <p className="mt-0.5 text-xs text-ink-muted">{c.detail}</p>}
          <CardFlags card={c} />
          <p className="mt-1 text-xs text-ink-muted">
            {c.owners.length ? c.owners.join(", ") : "No owner"}
            {c.due && ` · ${dateFmt.format(c.due)}`}
          </p>
          {c.move && <MoveCard key={c.move.current} acquisitionId={acquisitionId} title={c.title} move={c.move} />}
          {c.assign && <AssignCard key={`owner-${c.assign.ownerId}`} acquisitionId={acquisitionId} title={c.title} assign={c.assign} people={people} />}
        </li>
      ))}
    </ul>
  );
}

/** Blocked, overdue and critical labels. Finished work shows none. */
export function CardFlags({ card }: { card: BoardCard }) {
  if (card.column === "DONE" || !(card.blocked || card.overdue || card.critical)) return null;
  return (
    <div className="mt-1.5 flex flex-wrap gap-1">
      {card.blocked && <Badge tone="critical">Blocked</Badge>}
      {card.overdue && <Badge tone="critical">Overdue</Badge>}
      {card.critical && <Badge tone="warning">Critical</Badge>}
    </div>
  );
}
