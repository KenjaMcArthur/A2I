import { Suspense } from "react";
import { notFound } from "next/navigation";
import { PageBody, PageHero } from "@/components/ui/page-hero";
import { Card } from "@/components/ui/card";
import { getCurrentUser } from "@/security/session";
import { getRecordHistory, HISTORY_TYPES, type HistoryType } from "@/modules/governance/register";
import { loadAcquisitionForPage } from "../../../data";

export default function HistoryPage({ params }: PageProps<"/acquisitions/[id]/history/[type]/[entityId]">) {
  return (
    <Suspense fallback={<PageHero title="History" subtitle="Loading…" />}>
      <History params={params} />
    </Suspense>
  );
}

const dateFormat = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
const TYPE_WORD: Record<HistoryType, string> = { fact: "Fact", risk: "Risk", activity: "Activity", opportunity: "Growth initiative" };

async function History({ params }: { params: Promise<{ id: string; type: string; entityId: string }> }) {
  const { id, type, entityId } = await params;
  if (!(type in HISTORY_TYPES)) notFound();
  const { acquisition } = await loadAcquisitionForPage(id);
  const user = await getCurrentUser();
  const history = await getRecordHistory(user.id, id, type as HistoryType, entityId);
  if (!history) notFound();

  return (
    <>
      <PageHero eyebrow={`${acquisition.codeName} · ${TYPE_WORD[type as HistoryType]} history`} title={history.title} subtitle="Every recorded change to this record, oldest first, from the audit trail." />
      <PageBody>
        <Card>
          <ol className="relative space-y-4 border-l border-line pl-5" aria-label="History">
            {history.rows.map((r) => (
              <li key={r.id}>
                <div className="font-medium text-ink">{r.label}</div>
                {r.detail && <div className="text-sm text-ink-muted">{r.detail}</div>}
                <div className="text-xs text-ink-muted">
                  {dateFormat.format(r.at)}
                  {r.who && ` · ${r.who}`}
                </div>
              </li>
            ))}
          </ol>
        </Card>
      </PageBody>
    </>
  );
}
