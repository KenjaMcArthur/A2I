import Link from "next/link";
import { AlertTriangle } from "lucide-react";
import { Card, SectionTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { SOURCE_TYPE_LABELS } from "@/lib/labels";
import type { Profile } from "@/modules/knowledge-base/profile";
import { formatNumber } from "@/modules/knowledge-base/values";
import { FIELD_GROUPS } from "@/modules/profile-fields/catalogue";

/**
 * The company profile, built only from facts a person has approved (product rule 4).
 * Proposed facts are counted but never shown as profile values.
 */
export function CompanyProfileCard({ acquisitionId, profile }: { acquisitionId: string; profile: Profile }) {
  const required = profile.fields.filter((f) => f.field.required);
  const requiredApproved = required.filter((f) => f.approved.length > 0).length;

  return (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <SectionTitle
          title="Company profile"
          description={`Approved facts only. ${requiredApproved} of ${required.length} required fields approved.`}
        />
        <div className="flex flex-wrap gap-2">
          {profile.counts.proposed > 0 && <Badge tone="warning">{profile.counts.proposed} facts awaiting review</Badge>}
          {profile.conflicts.length > 0 && <Badge tone="critical">{profile.conflicts.length} conflicting fields</Badge>}
          {profile.missing.length > 0 && <Badge>{profile.missing.length} required fields missing</Badge>}
        </div>
      </div>

      {profile.counts.approved === 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-dashed border-line p-5">
          <p className="text-[15px] text-ink-muted">
            No approved facts yet. Upload a document, extract facts, and approve them against their sources.
          </p>
          <ButtonLink href={`/acquisitions/${acquisitionId}/documents`}>Go to documents</ButtonLink>
        </div>
      ) : (
        <div className="grid gap-6 md:grid-cols-2">
          {FIELD_GROUPS.map((group) => {
            const rows = profile.fields.filter((f) => f.field.group === group && f.approved.length > 0);
            if (rows.length === 0) return null;
            return (
              <div key={group}>
                <h3 className="mb-2 text-xs font-semibold tracking-wider text-ink-subtle uppercase">{group}</h3>
                <dl className="divide-y divide-line">
                  {rows.flatMap((row) =>
                    row.approved.map((fact) => {
                      const ev = fact.evidence[0];
                      return (
                        <div key={fact.id} className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-3 py-2 text-sm" data-testid={`profile-${row.field.key}`}>
                          <dt className="text-ink-muted">
                            {row.field.label}
                            {fact.period && <span className="ml-1 text-ink-subtle">({fact.period})</span>}
                          </dt>
                          <dd className="text-ink">
                            <span className="font-medium">{formatNumber(fact.valueNumber, fact.unit) ?? fact.valueText}</span>
                            {row.conflictSlots.length > 0 && (
                              <AlertTriangle className="ml-1 inline size-3.5 text-critical" aria-label="Conflicting values exist" />
                            )}
                            <span className="mt-0.5 block text-xs text-ink-subtle">
                              {SOURCE_TYPE_LABELS[fact.sourceType]}
                              {ev && (
                                <>
                                  {" · "}
                                  <Link
                                    className="text-teal-700 underline"
                                    href={`/acquisitions/${acquisitionId}/documents/${ev.chunk.versionId}#page-${ev.chunk.index}`}
                                  >
                                    {ev.chunk.locator}
                                  </Link>
                                </>
                              )}
                            </span>
                          </dd>
                        </div>
                      );
                    }),
                  )}
                </dl>
              </div>
            );
          })}
        </div>
      )}

      {profile.missing.length > 0 && (
        <div className="mt-5">
          <h3 className="text-sm font-semibold text-ink">Missing information</h3>
          <p className="mt-1 text-xs text-ink-muted">Required fields with no fact in any document (worked out by code, not AI).</p>
          <ul className="mt-2 flex flex-wrap gap-2">
            {profile.missing.map((f) => (
              <li key={f.key}>
                <Badge tone="warning">{f.label}</Badge>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Card>
  );
}
