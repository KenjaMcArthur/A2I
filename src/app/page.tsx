import Link from "next/link";
import { Suspense } from "react";
import { Plus } from "lucide-react";
import { PageBody, PageHero } from "@/components/ui/page-hero";
import { Card, SectionTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { DEAL_STAGE_LABELS, ROLE_LABELS } from "@/lib/labels";
import { listAcquisitionsForUser } from "@/security/access";
import { getCurrentUser } from "@/security/session";

export const metadata = { title: "Portfolio Overview" };

export default function PortfolioPage() {
  return (
    <>
      <PageHero
        eyebrow="Portfolio"
        title="Portfolio Overview"
        subtitle="Acquisitions you can access, from letter of intent to approved integration and growth plans."
      />
      <PageBody>
        <Suspense fallback={<Card>Loading acquisitions…</Card>}>
          <AcquisitionList />
        </Suspense>
      </PageBody>
    </>
  );
}

async function AcquisitionList() {
  const user = await getCurrentUser();
  const acquisitions = await listAcquisitionsForUser(user.id);

  return (
    <Card>
      <div className="flex items-start justify-between gap-4">
        <SectionTitle
          title="Your acquisitions"
          description={`Signed in as ${user.name} (demo user). Only acquisitions you are a member of appear here.`}
        />
        <ButtonLink href="/acquisitions/new">
          <Plus className="size-4" aria-hidden /> New acquisition
        </ButtonLink>
      </div>

      {acquisitions.length === 0 ? (
        <div className="rounded-lg border border-dashed border-line bg-surface px-6 py-10 text-center">
          <p className="font-medium text-ink">No acquisitions yet</p>
          <p className="mt-1 text-sm text-ink-muted">Create a workspace for a deal, starting at letter of intent.</p>
        </div>
      ) : (
        <ul className="divide-y divide-line" aria-label="Acquisitions">
          {acquisitions.map((a) => (
            <li key={a.id}>
              <Link href={`/acquisitions/${a.id}`} className="flex items-center justify-between gap-4 py-4 hover:bg-surface/60">
                <div className="min-w-0">
                  <div className="font-semibold text-ink">{a.codeName}</div>
                  <div className="text-sm text-ink-muted">
                    {a.sector} · {a.country} · {a.currency}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  {a.isSynthetic && <Badge>Synthetic</Badge>}
                  <Badge tone="teal">{DEAL_STAGE_LABELS[a.stage]}</Badge>
                  <span className="text-xs text-ink-muted">{ROLE_LABELS[a.role]}</span>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
