import { Suspense } from "react";
import Link from "next/link";
import { Download } from "lucide-react";
import { PageBody, PageHero } from "@/components/ui/page-hero";
import { Card, SectionTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { getCurrentUser } from "@/security/session";
import { DECISION_KINDS, getDecisionRegister, HISTORY_TYPES } from "@/modules/governance/register";
import { loadAcquisitionForPage } from "../data";

export default function DecisionsPage({ params, searchParams }: PageProps<"/acquisitions/[id]/decisions">) {
  return (
    <Suspense fallback={<PageHero title="Decision register" subtitle="Loading…" />}>
      <Decisions params={params} searchParams={searchParams} />
    </Suspense>
  );
}

const dateFormat = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
const KIND_TONE = { Approval: "good", Rejection: "critical", "Risk acceptance": "warning", Permission: "teal", "Other decision": "neutral" } as const;
const HISTORY_SEGMENT = Object.fromEntries(Object.entries(HISTORY_TYPES).map(([segment, type]) => [type, segment]));

async function Decisions({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { id } = await params;
  const query = await searchParams;
  const kind = typeof query.kind === "string" && (DECISION_KINDS as readonly string[]).includes(query.kind) ? query.kind : undefined;
  const who = typeof query.who === "string" && query.who ? query.who : undefined;
  const { acquisition } = await loadAcquisitionForPage(id);
  const user = await getCurrentUser();
  const { rows, people } = await getDecisionRegister(user.id, id, { kind, who });
  const csv = `/acquisitions/${id}/decisions/csv?${new URLSearchParams({ ...(kind ? { kind } : {}), ...(who ? { who } : {}) })}`;

  return (
    <>
      <PageHero eyebrow={acquisition.codeName} title="Decision register" subtitle="Every approval, rejection, risk acceptance and permission change: who decided, when and why. Read from the audit trail." />
      <PageBody>
        <Card>
          <form className="flex flex-wrap items-end gap-3" aria-label="Filter decisions">
            <label className="text-sm font-medium text-ink">
              Kind
              <select name="kind" defaultValue={kind ?? ""} className="mt-1 block rounded-lg border border-line bg-card px-3 py-2 text-sm">
                <option value="">All kinds</option>
                {DECISION_KINDS.map((k) => (
                  <option key={k} value={k}>{k}</option>
                ))}
              </select>
            </label>
            <label className="text-sm font-medium text-ink">
              Decided by
              <select name="who" defaultValue={who ?? ""} className="mt-1 block rounded-lg border border-line bg-card px-3 py-2 text-sm">
                <option value="">Anyone</option>
                {people.map((p) => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))}
              </select>
            </label>
            <button type="submit" className="rounded-lg border border-line bg-card px-4 py-2 text-sm font-medium text-ink hover:bg-surface">
              Filter
            </button>
            <a href={csv} className="ml-auto inline-flex items-center gap-1.5 text-sm text-teal-700 underline" download>
              <Download className="size-4" aria-hidden /> Download CSV
            </a>
          </form>
        </Card>
        <Card>
          <SectionTitle title="Decisions" description={`${rows.length} ${rows.length === 1 ? "decision" : "decisions"}, newest first`} />
          {rows.length === 0 ? (
            <p className="text-[15px] text-ink-muted">No decisions recorded{kind || who ? " for this filter" : " yet"}.</p>
          ) : (
            <ul className="divide-y divide-line" aria-label="Decisions">
              {rows.map((r) => (
                <li key={r.id} className="flex flex-wrap items-start justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone={KIND_TONE[r.kind]}>{r.kind}</Badge>
                      <span className="font-medium text-ink">{r.label}</span>
                    </div>
                    {r.detail && <p className="mt-1 text-sm text-ink-muted">{r.detail}</p>}
                    {HISTORY_SEGMENT[r.entityType] && (
                      <Link href={`/acquisitions/${id}/history/${HISTORY_SEGMENT[r.entityType]}/${r.entityId}`} className="text-xs text-teal-700 underline">
                        History
                      </Link>
                    )}
                  </div>
                  <div className="text-right text-sm text-ink-muted">
                    <div>{r.who}</div>
                    <div>{dateFormat.format(r.at)}</div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </PageBody>
    </>
  );
}
