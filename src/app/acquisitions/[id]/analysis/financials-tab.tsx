import Link from "next/link";
import { AlertTriangle, CheckCircle2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, SectionTitle } from "@/components/ui/card";
import type { Financials } from "@/modules/knowledge-base/financials";

/** Profit, cash and balance sheet by year (D-30). Read only: figures are approved on the document's review page. */
export function FinancialsTab({ f, id }: { f: Financials; id: string }) {
  if (f.groups.length === 0) {
    return (
      <Card>
        <p className="text-[15px] text-ink-muted">No yearly figures yet. Upload the financial pack and the balance sheet and cash flow workbook, then read them on the Documents page.</p>
      </Card>
    );
  }
  const checks = [...f.checks.flatMap((c) => c.items.map((i) => ({ ...i, versionId: c.versionId, title: c.title }))), ...f.reportedCheck.map((i) => ({ ...i, versionId: null, title: null }))];
  const failed = checks.filter((c) => !c.ok);
  return (
    <>
      {f.groups.map((g) => (
        <Card key={g.title}>
          <SectionTitle title={g.title} description={g.description} />
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-ink-subtle">
                <tr>
                  <th className="py-2 pr-3 text-left">Figure</th>
                  {f.periods.map((p) => <th key={p} className="px-3 text-right">{p}</th>)}
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {g.rows.map((r) => (
                  <tr key={r.key} data-testid={`financial-${r.key}`}>
                    <td className="py-2 pr-3 font-medium text-ink">{r.label}</td>
                    {r.cells.map((c, i) => (
                      <td key={f.periods[i]} className="px-3 py-2 text-right tabular-nums">
                        {c.source ? (
                          <Link href={`/acquisitions/${id}/documents/${c.source.versionId}`} title={c.source.label} className="text-ink underline decoration-line underline-offset-4 hover:text-teal-700">{c.display}</Link>
                        ) : (
                          <span className="text-ink-subtle">{c.display}</span>
                        )}
                        {c.state === "proposed" && <div className="mt-1"><Badge tone="warning">Proposed</Badge></div>}
                        {c.state === "conflict" && <div className="mt-1"><Badge tone="critical">Conflict</Badge></div>}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      ))}

      {f.notes.length > 0 && (
        <Card>
          <SectionTitle title="Worth knowing" description="Worked out by code from approved figures only." />
          <ul className="space-y-1 text-sm text-ink" data-testid="financial-notes">
            {f.notes.map((n) => <li key={n.period + n.text}><span className="font-medium">{n.period}:</span> {n.text}</li>)}
          </ul>
        </Card>
      )}

      {checks.length > 0 && (
        <Card>
          <SectionTitle title="Do the accounts agree with each other?" description="Checks made by code when the workbook was read. A failed check doesn't block approval, but look at it first." />
          <p className="flex items-center gap-2 text-sm text-ink" data-testid="financial-checks">
            {failed.length === 0 ? <CheckCircle2 className="size-4 text-good" aria-hidden /> : <AlertTriangle className="size-4 text-critical" aria-hidden />}
            {failed.length === 0 ? `All ${checks.length} checks agree.` : `${failed.length} of ${checks.length} checks need a look.`}
          </p>
          {failed.length > 0 && (
            <ul className="mt-2 space-y-1 text-sm text-ink">
              {failed.map((c, i) => (
                <li key={i}>
                  <span className="font-medium">{c.topic}:</span> {c.note}{" "}
                  {c.versionId && <Link href={`/acquisitions/${id}/documents/${c.versionId}`} className="text-teal-700 underline">{c.title}</Link>}
                </li>
              ))}
            </ul>
          )}
          <details className="mt-3 text-sm">
            <summary className="cursor-pointer text-ink-muted">Show every check</summary>
            <ul className="mt-2 space-y-1 text-ink-muted">{checks.map((c, i) => <li key={i}>{c.topic}: {c.note}</li>)}</ul>
          </details>
        </Card>
      )}
    </>
  );
}
