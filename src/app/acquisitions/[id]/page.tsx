import { Suspense } from "react";
import Link from "next/link";
import { FileText, ListChecks, ShieldCheck, Trash2 } from "lucide-react";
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
import { getStageHistory, RECORDABLE_STAGES } from "@/modules/planning/stages";

const dateFmt = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

export default function AcquisitionOverviewPage({ params }: PageProps<"/acquisitions/[id]">) {
  return (
    <Suspense fallback={<PageHero eyebrow="Acquisition" title="Loading…" />}>
      <Overview params={params} />
    </Suspense>
  );
}

async function Overview({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { acquisition: a, role } = await loadAcquisitionForPage(id);
  const user = await getCurrentUser();
  const [profile, history] = await Promise.all([getProfile(user.id, id), getStageHistory(user.id, id)]);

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
        <Card>
          <div className="flex items-start justify-between gap-4">
            <SectionTitle title="Executive summary" />
            <div className="flex gap-2">
              {a.isSynthetic && <Badge>Synthetic data</Badge>}
              <Badge tone="teal">Your role: {ROLE_LABELS[role]}</Badge>
            </div>
          </div>
          <p className="text-[15px] text-ink-muted">
            The executive summary is slide 1 of the deck in{" "}
            <Link href={`/acquisitions/${a.id}/presentation`} className="text-teal-700 underline">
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

        <Card>
          <SectionTitle title="Next steps" description="What needs to happen to build the evidence base." />
          <ul className="grid gap-3 md:grid-cols-3">
            {[
              { icon: FileText, title: "Upload a document", body: "Start with the Information Memorandum (PDF)." },
              { icon: ShieldCheck, title: "Review extracted facts", body: "Approve, edit or reject each fact against its source." },
              { icon: ListChecks, title: "Close information gaps", body: "Missing profile fields are listed automatically." },
            ].map(({ icon: Icon, title, body }) => (
              <li key={title} className="rounded-lg border border-line p-4">
                <Icon className="size-5 text-teal-700" aria-hidden />
                <div className="mt-2 text-sm font-semibold text-ink">{title}</div>
                <div className="mt-1 text-sm text-ink-muted">{body}</div>
              </li>
            ))}
          </ul>
        </Card>
        {EDITOR_ROLES.includes(role) && (
          <div className="flex justify-end">
            <Link href={`/acquisitions/${a.id}/delete`} className="inline-flex items-center gap-1.5 text-sm text-critical underline">
              <Trash2 className="size-4" aria-hidden /> Delete this acquisition
            </Link>
          </div>
        )}
      </PageBody>
    </>
  );
}
