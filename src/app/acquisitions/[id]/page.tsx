import { Suspense } from "react";
import Link from "next/link";
import { io } from "next/cache";
import { Trash2 } from "lucide-react";
import { PageBody, PageHero } from "@/components/ui/page-hero";
import { Card, SectionTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { StageTimeline } from "@/components/ui/stage-timeline";
import { DEAL_STAGE_LABELS, ROLE_LABELS } from "@/lib/labels";
import { getCurrentUser } from "@/security/session";
import { getProfile } from "@/modules/knowledge-base/profile";
import { loadAcquisitionForPage } from "./data";
import { CompanyProfileCard } from "./company-profile-card";
import { StageRecorder } from "./stage-recorder";
import { EDITOR_ROLES } from "@/security/access";
import { cn } from "@/lib/utils";
import type { BoardFilter } from "@/modules/board/columns";
import { getBoard, type Board } from "@/modules/board/queries";
import type { AcquisitionRole } from "@/generated/prisma/enums";
import { BoardTab } from "./board-tab";
import { DealSummary, StatTiles } from "./deal-summary";
import { getStageHistory, RECORDABLE_STAGES } from "@/modules/planning/stages";

const dateFmt = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

/**
 * Acquisition Overview: a Summary tab and a Board tab (decision D-31). People who want the position (Portfolio
 * Directors and viewers) open on the summary; people who work through the items open on the board.
 */
const SUMMARY_FIRST: AcquisitionRole[] = ["PORTFOLIO_DIRECTOR", "VIEWER"];
const VIEWS = [
  { key: "summary", label: "Summary" },
  { key: "board", label: "Board" },
] as const;
type Query = Record<string, string | string[] | undefined>;

export default function AcquisitionOverviewPage({ params, searchParams }: PageProps<"/acquisitions/[id]">) {
  return (
    <Suspense fallback={<PageHero eyebrow="Acquisition" title="Loading…" />}>
      <Overview params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Overview({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Query> }) {
  const { id } = await params;
  const { acquisition: a, role } = await loadAcquisitionForPage(id);
  const user = await getCurrentUser();
  const query = await searchParams;
  const one = (name: string) => (typeof query[name] === "string" && query[name] ? query[name] : undefined);
  const view = VIEWS.find((v) => v.key === query.view)?.key ?? (SUMMARY_FIRST.includes(role) ? "summary" : "board");
  await io(); // the board compares due dates with today, so this is per-request work
  const board = await getBoard(user.id, id, new Date());
  const filter: BoardFilter = { workstream: one("ws"), owner: one("owner"), kind: one("kind"), mine: query.mine === "1" };

  return (
    <>
      <PageHero
        eyebrow={a.codeName}
        title="Acquisition Overview"
        subtitle={
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span>{a.sector}</span>
            <span aria-hidden>|</span>
            <span>{a.country}</span>
            <span aria-hidden>|</span>
            <span>{DEAL_STAGE_LABELS[a.stage]}</span>
          </span>
        }
      />
      <PageBody>
        {board.paused && (
          <p role="status" className="rounded-lg bg-warning/10 px-4 py-2 text-sm text-ink">This deal is {board.paused}, so its work can&apos;t be moved and nothing counts as overdue.</p>
        )}
        <StatTiles board={board} />
        <nav aria-label="Overview sections" className="flex flex-wrap gap-2 border-b border-line">
          {VIEWS.map((v) => (
            <Link
              key={v.key}
              href={`/acquisitions/${id}?view=${v.key}`}
              aria-current={v.key === view ? "page" : undefined}
              className={cn("-mb-px border-b-2 px-4 py-2 text-sm font-semibold", v.key === view ? "border-primary text-link" : "border-transparent text-ink-muted hover:text-ink")}
            >
              {v.label}
            </Link>
          ))}
          <span className="ml-auto self-center">
            <Badge tone="accent">Your role: {ROLE_LABELS[role]}</Badge>
          </span>
        </nav>
        {view === "board" ? <BoardTab board={board} acquisitionId={id} filter={filter} /> : <SummaryTab a={a} role={role} userId={user.id} board={board} />}
      </PageBody>
    </>
  );
}

async function SummaryTab({ a, role, userId, board }: { a: Awaited<ReturnType<typeof loadAcquisitionForPage>>["acquisition"]; role: AcquisitionRole; userId: string; board: Board }) {
  const [profile, history] = await Promise.all([getProfile(userId, a.id), getStageHistory(userId, a.id)]);
  return (
    <>
      <DealSummary board={board} acquisitionId={a.id} codeName={a.codeName} />
      <Card>
        <div className="flex items-start justify-between gap-4">
          <SectionTitle title="Executive summary" />
          <div className="flex gap-2">
            {a.isSynthetic && <Badge>Synthetic data</Badge>}
          </div>
        </div>
        <p className="text-[15px] text-ink-muted">
          The executive summary is slide 1 of the deck in{" "}
          <Link href={`/acquisitions/${a.id}/presentation`} className="text-link underline">
            Presentation Studio
          </Link>
          . It is written by code from approved records only, like the company profile below, and anything not yet approved
          shows as draft.
        </p>
      </Card>

      <CompanyProfileCard acquisitionId={a.id} profile={profile} />

      <Card>
        <SectionTitle title="Acquisition to integration timeline" />
        <StageTimeline stage={a.stage} />
        <div className="mt-6 grid gap-4">
          <div>
            <h3 className="text-sm font-semibold text-ink">Recorded milestones</h3>
            {history.length === 0 ? (
              <p className="mt-1 text-sm text-ink-muted">None recorded yet.</p>
            ) : (
              <ul className="mt-1 space-y-1 text-sm text-ink" aria-label="Recorded milestones">
                {history.map((e) => (
                  <li key={e.id}>
                    <span className="font-medium">{DEAL_STAGE_LABELS[e.stage]}</span>: {dateFmt.format(e.occurredOn)}
                    {e.note ? <span className="text-ink-muted"> ({e.note})</span> : null}
                  </li>
                ))}
              </ul>
            )}
          </div>
          {EDITOR_ROLES.includes(role) && (
            <StageRecorder acquisitionId={a.id} stages={RECORDABLE_STAGES.map((s) => ({ key: s, label: DEAL_STAGE_LABELS[s] }))} />
          )}
          <p className="text-xs text-ink-muted">A2IK records transaction milestones confirmed by the deal owner. It does not execute or authorise a transaction.</p>
        </div>
      </Card>

      {EDITOR_ROLES.includes(role) && (
        <div className="flex flex-wrap justify-end gap-4">
          <Link href={`/acquisitions/${a.id}/retention`} className="text-sm text-link underline">
            How long to keep this deal
          </Link>
          <Link href={`/acquisitions/${a.id}/delete`} className="inline-flex items-center gap-1.5 text-sm text-critical underline">
            <Trash2 className="size-4" aria-hidden /> Delete this acquisition
          </Link>
        </div>
      )}
    </>
  );
}
