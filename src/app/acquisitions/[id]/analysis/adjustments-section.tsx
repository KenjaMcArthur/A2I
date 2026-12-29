import Link from "next/link";
import { AlertTriangle, CheckCircle2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, SectionTitle } from "@/components/ui/card";
import { comparison, type Adjustments } from "@/modules/knowledge-base/adjustments";
import { formatNumber } from "@/modules/knowledge-base/values";
import { AdjustmentReview, AdjustmentSources } from "./adjustment-controls";

/** Adjustments to EBITDA and debt-like items, below the yearly figures on the Financials tab (D-30 part 2). */
const KINDS = [
  { kind: "ADJUSTMENT", title: "Adjustments to EBITDA", description: "What the sellers added back to profit, and how much of it diligence supports. A supported amount of £0 means the claim isn't accepted." },
  { kind: "DEBT_LIKE", title: "Debt-like items", description: "Amounts the company owes that a buyer may treat as debt, although they aren't loans." },
] as const;
const STATUS = { PROPOSED: ["warning", "Proposed"], APPROVED: ["good", "Approved"], REJECTED: ["critical", "Rejected"], SUPERSEDED: ["neutral", "Superseded"] } as const;
const gbp = (n: number) => formatNumber(n, "GBP")!;

export function AdjustmentsSection({ data, id, canEdit, periods }: { data: Adjustments; id: string; canEdit: boolean; periods: string[] }) {
  return (
    <>
      <Card>
        <SectionTitle title="Adjustments and debt-like items" description="Read from the financial due diligence report, or added by hand. Each needs an exact quote that holds its amounts, checked by code. Code works out the totals from approved items only." />
        {canEdit && <AdjustmentSources acquisitionId={id} documents={data.documents} periods={periods} />}
        {data.items.length === 0 && !canEdit && <p className="text-[15px] text-ink-muted">No adjustments or debt-like items you can see.</p>}
      </Card>

      {(data.totals.length > 0 || data.needs.length > 0) && (
        <Card>
          <SectionTitle title="Totals from approved items" />
          <ul className="divide-y divide-line">
            {data.totals.map((t) => (
              <li key={t.period + t.label} className="py-3 text-sm" data-testid="adjustment-total">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="font-medium text-ink">{t.label}, {t.period}</span>
                  <span className="text-lg font-semibold tabular-nums text-ink">{gbp(t.calculation.value!)}</span>
                </div>
                <p className="mt-1 text-ink-muted">{Object.entries(t.calculation.inputs).map(([k, v]) => `${k} ${gbp(v)}`).join(" · ")}</p>
                {t.waiting > 0 && <p className="mt-1 text-ink-muted">Not final: {t.waiting} {t.waiting === 1 ? "item still waits" : "items still wait"} for review.</p>}
                {t.stated && (
                  <p className="mt-1 text-ink">
                    {t.stated.agrees ? <CheckCircle2 className="mr-1 inline size-4 text-good" aria-hidden /> : <AlertTriangle className="mr-1 inline size-4 text-critical" aria-hidden />}
                    {comparison(t)}
                  </p>
                )}
              </li>
            ))}
          </ul>
          {data.needs.map((n) => <p key={n} className="mt-2 text-sm text-ink-muted">{n}</p>)}
        </Card>
      )}

      {KINDS.map((k) => {
        const items = data.items.filter((i) => i.kind === k.kind);
        if (items.length === 0) return null;
        return (
          <Card key={k.kind}>
            <SectionTitle title={k.title} description={k.description} />
            <ul className="divide-y divide-line">
              {items.map((i) => {
                const verified = i.citations.length > 0 && i.citations.every((c) => c.quoteVerified);
                const [tone, status] = STATUS[i.status];
                return (
                  <li key={i.id} className="py-4" data-testid="adjustment">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-ink">{i.title}</span>
                      <Badge>{i.period}</Badge>
                      <Badge tone={tone}>{status}</Badge>
                      {!i.runId && <Badge>Added by hand</Badge>}
                    </div>
                    <p className="mt-1 text-sm text-ink">
                      {k.kind === "ADJUSTMENT" && <>Sellers: {i.sellersAmount === null ? "no claim" : gbp(i.sellersAmount)} · </>}
                      {k.kind === "ADJUSTMENT" ? "Supported" : "Amount"}: <span className="font-medium">{gbp(i.supportedAmount)}</span>
                    </p>
                    <p className="mt-1 text-sm text-ink-muted">{i.reason}</p>
                    {i.reviewNote && <p className="mt-1 text-sm text-ink-muted">{i.status === "REJECTED" ? "Rejected" : "Amount corrected"}: {i.reviewNote}</p>}
                    <ul className="mt-2 space-y-1">
                      {i.citations.map((c, n) => (
                        <li key={n} className="text-sm text-ink-muted">
                          {c.quoteVerified ? <CheckCircle2 className="mr-1 inline size-4 text-good" aria-label="Quote verified" /> : <AlertTriangle className="mr-1 inline size-4 text-critical" aria-label="Quote or amount not found in source" />}
                          &ldquo;{c.quote}&rdquo;{" "}
                          <Link href={`/acquisitions/${id}/documents/${c.versionId}`} className="text-teal-700 underline">{c.documentTitle}, {c.locator}</Link>
                        </li>
                      ))}
                    </ul>
                    <Link href={`/acquisitions/${id}/records/adjustment/${i.id}`} className="mt-1 inline-block text-xs text-teal-700 underline">Comments and history</Link>
                    {canEdit && (i.status === "PROPOSED" || i.status === "APPROVED") && <AdjustmentReview acquisitionId={id} id={i.id} title={i.title} status={i.status} verified={verified} supportedAmount={i.supportedAmount} />}
                  </li>
                );
              })}
            </ul>
          </Card>
        );
      })}
    </>
  );
}
