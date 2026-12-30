import { Suspense } from "react";
import { PageBody, PageHero } from "@/components/ui/page-hero";
import { Card, SectionTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { AcquisitionRole } from "@/generated/prisma/enums";
import { ROLE_LABELS } from "@/lib/labels";
import { getCurrentUser } from "@/security/session";
import { getTeam } from "@/modules/team/service";
import { loadAcquisitionForPage } from "../data";
import { AddMemberForm, MemberControls } from "./team-controls";

export default function TeamPage({ params }: PageProps<"/acquisitions/[id]/team">) {
  return (
    <Suspense fallback={<PageHero title="Team" subtitle="Loading…" />}>
      <Team params={params} />
    </Suspense>
  );
}

const ROLES = (Object.values(AcquisitionRole) as AcquisitionRole[]).map((key) => ({ key, label: ROLE_LABELS[key] }));

async function Team({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { acquisition } = await loadAcquisitionForPage(id);
  const user = await getCurrentUser();
  const team = await getTeam(user.id, id);

  return (
    <>
      <PageHero eyebrow={acquisition.codeName} title="Team" subtitle="Who works on this acquisition, and in which role. Each role sees only what it should at each deal stage." />
      <PageBody>
        <Card>
          <SectionTitle title="Members" description={`${team.members.length} ${team.members.length === 1 ? "person" : "people"}`} />
          <ul className="divide-y divide-line" aria-label="Team members">
            {team.members.map((m) => (
              <li key={m.userId} className="flex flex-wrap items-center justify-between gap-4 py-4" data-testid="member">
                <div className="min-w-0">
                  <div className="font-semibold text-ink">{m.name}</div>
                  <div className="text-sm text-ink-muted">{m.email}</div>
                  <div className="mt-1 flex flex-wrap gap-2">
                    <Badge tone="accent">{ROLE_LABELS[m.role]}</Badge>
                    {m.awaitingRelease && (
                      <Badge tone="warning">{team.canRelease ? "Access waiting for release" : "No access until completion and release"}</Badge>
                    )}
                    {m.accessReleasedAt && <Badge tone="good">Access released</Badge>}
                  </div>
                </div>
                {team.canEdit && m.userId !== user.id && (
                  <MemberControls
                    acquisitionId={id}
                    userId={m.userId}
                    name={m.name}
                    role={m.role}
                    roles={ROLES}
                    awaitingRelease={m.awaitingRelease}
                    canRelease={team.canRelease}
                  />
                )}
              </li>
            ))}
          </ul>
        </Card>

        {team.canEdit && (
          <Card>
            <SectionTitle title="Add someone" description="People from your organisation who aren't on this acquisition yet." />
            {team.others.length === 0 ? (
              <p className="text-[15px] text-ink-muted">Everyone in your organisation is already on this acquisition.</p>
            ) : (
              <AddMemberForm acquisitionId={id} people={team.others} roles={ROLES} />
            )}
          </Card>
        )}

        <Card>
          <SectionTitle title="What each role can see" />
          <ul className="list-disc space-y-1 pl-5 text-[15px] text-ink">
            <li>Integration Manager, Portfolio Director and M&amp;A team: everything, including restricted documents. The M&amp;A team can&apos;t open the People page.</li>
            <li>HR lead: the People page, documents marked &quot;HR and people&quot; and shared documents, at every stage. Never price or other deal papers.</li>
            <li>Functional lead: shared documents, and controlled documents from SPA signing. Never restricted documents.</li>
            <li>Acquired leadership: nothing before completion. After completion, an Integration Manager or Portfolio Director releases their access; then shared documents only. Access is never released automatically.</li>
            <li>Viewer: shared documents only.</li>
          </ul>
          <p className="mt-2 text-sm text-ink-muted">Facts, Ask A2IK answers and the company profile follow the same rule: anything taken from a document you can&apos;t see is left out.</p>
        </Card>
      </PageBody>
    </>
  );
}
