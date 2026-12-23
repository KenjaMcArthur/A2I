import { db } from "@/lib/db";
import { requireAcquisitionAccessWithLevels, evidenceVisibleTo } from "@/security/access";
import { PROFILE_FIELDS, type ProfileField } from "@/modules/profile-fields/catalogue";
import { comparableValue, slotKey } from "./values";

/**
 * The company profile, computed from facts:
 *  - approved: what the profile shows (only human-approved facts)
 *  - proposed: waiting for review
 *  - conflicts: the same field and period has two or more different live values
 *  - missing: required fields with no approved or proposed fact (deterministic, not AI)
 */
export async function getProfile(actorId: string, acquisitionId: string) {
  const { levels } = await requireAcquisitionAccessWithLevels(actorId, acquisitionId);
  const facts = await db.fact.findMany({
    // Facts taken from documents this person can't see (FR-27) are left out.
    where: { acquisitionId, status: { in: ["PROPOSED", "APPROVED"] }, ...evidenceVisibleTo(levels) },
    orderBy: [{ fieldKey: "asc" }, { period: "desc" }, { createdAt: "asc" }],
    include: {
      evidence: {
        include: { chunk: { select: { index: true, locator: true, versionId: true, version: { select: { document: { select: { title: true } } } } } } },
      },
    },
  });

  type FactRow = (typeof facts)[number];
  const fields: {
    field: ProfileField;
    approved: FactRow[];
    proposed: FactRow[];
    conflictSlots: string[];
  }[] = PROFILE_FIELDS.map((field) => {
    const mine = facts.filter((f) => f.fieldKey === field.key);
    const slots = new Map<string, Set<string>>();
    for (const f of mine) {
      const key = slotKey(f);
      if (!slots.has(key)) slots.set(key, new Set());
      slots.get(key)!.add(comparableValue(f));
    }
    return {
      field,
      approved: mine.filter((f) => f.status === "APPROVED"),
      proposed: mine.filter((f) => f.status === "PROPOSED"),
      conflictSlots: [...slots.entries()].filter(([, values]) => values.size > 1).map(([key]) => key),
    };
  });

  return {
    fields,
    missing: fields.filter((f) => f.field.required && f.approved.length === 0 && f.proposed.length === 0).map((f) => f.field),
    conflicts: fields.filter((f) => f.conflictSlots.length > 0).map((f) => f.field),
    counts: {
      approved: facts.filter((f) => f.status === "APPROVED").length,
      proposed: facts.filter((f) => f.status === "PROPOSED").length,
    },
  };
}

export type Profile = Awaited<ReturnType<typeof getProfile>>;
