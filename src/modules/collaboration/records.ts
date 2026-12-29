import { db } from "@/lib/db";
import type { Confidentiality } from "@/generated/prisma/enums";
import { citationsVisibleTo, evidenceVisibleTo } from "@/security/access";

/**
 * The kinds of record people can discuss and ask each other to review (PRD FR-14), with the address segment used in
 * links, the audit entity type and where the record lives in the app.
 *
 * Visibility follows the stage permissions (FR-27): a fact is visible when every document it quotes is; risks,
 * findings and obligations count as controlled, as in Ask A2IK, and like growth initiatives need every cited
 * document to be visible; plan activities are visible to every member.
 */
export const RECORD_TYPES = {
  fact: { entityType: "Fact", label: "Fact", controlled: false },
  risk: { entityType: "Risk", label: "Risk", controlled: true },
  finding: { entityType: "Finding", label: "Finding", controlled: true },
  activity: { entityType: "Activity", label: "Plan activity", controlled: false },
  obligation: { entityType: "Obligation", label: "Obligation", controlled: true },
  adjustment: { entityType: "FinancialItem", label: "Adjustment or debt-like item", controlled: true },
  opportunity: { entityType: "Opportunity", label: "Growth initiative", controlled: false },
} as const;
export type RecordType = keyof typeof RECORD_TYPES;

export function isRecordType(value: string): value is RecordType {
  return value in RECORD_TYPES;
}

export function recordTypeOfEntity(entityType: string): RecordType | undefined {
  return (Object.keys(RECORD_TYPES) as RecordType[]).find((k) => RECORD_TYPES[k].entityType === entityType);
}

export function recordHref(acquisitionId: string, type: RecordType, id: string) {
  return `/acquisitions/${acquisitionId}/records/${type}/${id}`;
}

export type RecordSummary = { type: RecordType; id: string; title: string; whereHref: string; whereLabel: string; versionId?: string };

/**
 * One record's title and where it lives, if it exists in this acquisition and this person's visible levels allow it.
 * Returns null otherwise, so "missing" and "not allowed" look the same.
 */
export async function findRecord(acquisitionId: string, type: RecordType, id: string, levels: Confidentiality[]): Promise<RecordSummary | null> {
  if (RECORD_TYPES[type].controlled && !levels.includes("CONTROLLED")) return null;
  const base = `/acquisitions/${acquisitionId}`;
  switch (type) {
    case "fact": {
      const fact = await db.fact.findFirst({
        where: { id, acquisitionId, ...evidenceVisibleTo(levels) },
        include: { evidence: { take: 1, include: { chunk: { select: { versionId: true } } } } },
      });
      if (!fact) return null;
      const versionId = fact.evidence[0]?.chunk.versionId;
      return {
        type,
        id,
        title: `${fact.fieldKey.replace(/_/g, " ")}: ${fact.valueText}${fact.period ? ` (${fact.period})` : ""}`,
        whereHref: versionId ? `${base}/documents/${versionId}` : `${base}/documents`,
        whereLabel: "Open the document review",
        versionId,
      };
    }
    case "risk": {
      const r = await db.risk.findFirst({ where: { id, acquisitionId, ...citationsVisibleTo(levels) } });
      return r && { type, id, title: r.title, whereHref: `${base}/analysis?tab=risks`, whereLabel: "Open Findings and risks" };
    }
    case "finding": {
      const f = await db.finding.findFirst({ where: { id, acquisitionId, ...citationsVisibleTo(levels) } });
      return f && { type, id, title: f.title, whereHref: `${base}/analysis?tab=risks`, whereLabel: "Open Findings and risks" };
    }
    case "activity": {
      const a = await db.activity.findFirst({ where: { id, acquisitionId } });
      return a && { type, id, title: `${a.ref} ${a.title}`, whereHref: `${base}/integration?tab=plan`, whereLabel: "Open the 100-day plan" };
    }
    case "obligation": {
      const o = await db.obligation.findFirst({ where: { id, acquisitionId, ...citationsVisibleTo(levels) } });
      return o && { type, id, title: o.title, whereHref: `${base}/analysis?tab=obligations`, whereLabel: "Open Obligations" };
    }
    case "adjustment": {
      const i = await db.financialItem.findFirst({ where: { id, acquisitionId, ...citationsVisibleTo(levels) } });
      return i && { type, id, title: i.title, whereHref: `${base}/analysis?tab=financials`, whereLabel: "Open Financials" };
    }
    case "opportunity": {
      const o = await db.opportunity.findFirst({ where: { id, acquisitionId, ...citationsVisibleTo(levels) } });
      return o && { type, id, title: `${o.ref} ${o.title}`, whereHref: `${base}/value-creation?tab=opportunities`, whereLabel: "Open Opportunities" };
    }
  }
}
