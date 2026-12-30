import Link from "next/link";
import { Suspense } from "react";
import { CheckCircle2, Plus, Trash2 } from "lucide-react";
import { PageBody, PageHero } from "@/components/ui/page-hero";
import { Card, SectionTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { DEAL_STAGE_LABELS, ROLE_LABELS } from "@/lib/labels";
import { EDITOR_ROLES, listAcquisitionsForUser } from "@/security/access";
import { getMyActions } from "@/modules/collaboration/service";
import { getCurrentUser } from "@/security/session";

export const metadata = { title: "Portfolio Overview" };

export default function PortfolioPage({ searchParams }: PageProps<"/">) {
  return (
    <>
      <PageHero
        eyebrow="Portfolio"
        title="Portfolio Overview"
        subtitle="Acquisitions you can access, from letter of intent to approved integration and growth plans."
      />
      <PageBody>
        <Suspense fallback={null}>
          <MyActions />
        </Suspense>
        <Suspense fallback={<Card>Loading acquisitions…</Card>}>
          <AcquisitionList searchParams={searchParams} />
        </Suspense>
      </PageBody>
    </>
  );
}

const dueFormat = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

/** Your own to-do list across acquisitions (FR-01 personal action centre). */
async function MyActions() {
  const user = await getCurrentUser();
  const actions = await getMyActions(user.id);
  return (
    <Card>
      <SectionTitle title="My actions" description={actions.length ? `${actions.length} waiting for you` : undefined} />
      {actions.length === 0 ? (
        <p className="text-[15px] text-ink-muted">Nothing is waiting for you.</p>
      ) : (
        <ul className="divide-y divide-line" aria-label="My actions">
          {actions.map((a) => (
            <li key={a.key}>
              <Link href={a.href} className="flex items-center justify-between gap-4 py-3 hover:bg-surface/60">
                <span className="text-[15px] text-ink">{a.text}</span>
                <span className="shrink-0 text-sm text-ink-muted">
                  {a.acquisition}
                  {a.due && ` · by ${dueFormat.format(a.due)}`}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

async function AcquisitionList({ searchParams }: { searchParams: PageProps<"/">["searchParams"] }) {
  const { deleted } = await searchParams;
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

      {deleted === "1" && (
        <p role="status" className="mb-4 flex items-center gap-2 rounded-lg bg-good/10 px-4 py-2 text-sm text-good">
          <CheckCircle2 className="size-4" aria-hidden /> The acquisition was deleted.
        </p>
      )}
      {acquisitions.length === 0 ? (
        <div className="rounded-lg border border-dashed border-line bg-surface px-6 py-10 text-center">
          <p className="font-medium text-ink">No acquisitions yet</p>
          <p className="mt-1 text-sm text-ink-muted">Create a workspace for a deal, starting at letter of intent.</p>
        </div>
      ) : (
        <ul className="divide-y divide-line" aria-label="Acquisitions">
          {acquisitions.map((a) => (
            <li key={a.id} className="flex items-center gap-4">
              <Link href={`/acquisitions/${a.id}`} className="flex min-w-0 flex-1 items-center justify-between gap-4 py-4 hover:bg-surface/60">
                <div className="min-w-0">
                  <div className="font-semibold text-ink">{a.codeName}</div>
                  <div className="text-sm text-ink-muted">
                    {a.sector} · {a.country} · {a.currency}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  {a.isSynthetic && <Badge>Synthetic</Badge>}
                  <Badge tone="accent">{DEAL_STAGE_LABELS[a.stage]}</Badge>
                  <span className="text-xs text-ink-muted">{ROLE_LABELS[a.role]}</span>
                </div>
              </Link>
              {EDITOR_ROLES.includes(a.role) && (
                <Link
                  href={`/acquisitions/${a.id}/delete`}
                  aria-label={`Delete ${a.codeName}`}
                  title="Delete"
                  className="rounded-lg p-2 text-ink-muted hover:bg-critical/10 hover:text-critical"
                >
                  <Trash2 className="size-4" aria-hidden />
                </Link>
              )}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
