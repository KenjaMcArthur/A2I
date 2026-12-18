import { db } from "@/lib/db";
import type { AcquisitionRole, Confidentiality } from "@/generated/prisma/enums";
import { requireAcquisitionAccess } from "@/security/access";
import { getField } from "@/modules/profile-fields/catalogue";
import { formatNumber } from "@/modules/knowledge-base/values";
import { maturityLabel, workstreamName } from "@/modules/assessment/library";
import { impactsOf, scoreRisk } from "@/modules/assessment/scoring";

/**
 * What Ask A2IK may draw on for one person in one acquisition (FR-13, security rule: retrieval is filtered by
 * acquisition, role and confidentiality BEFORE any text is used or sent anywhere).
 *
 * - Only APPROVED facts, thesis items, findings, risks and maturity ratings, and ACCEPTED DD answers.
 *   Proposals are never used: they haven't been checked by a person.
 * - Document passages, filtered by the document's confidentiality and the person's role.
 * - Risks, findings and DD answers are "controlled" information (PRD section 9), so roles that may only
 *   see shared information don't get them.
 */
export type CorpusItem = {
  /** Stable key used by recorded answers, e.g. "fact:grr_pct", "risk:<title>", "maturity:WS05". */
  key: string;
  kind: "fact" | "thesis" | "finding" | "risk" | "maturity" | "dd" | "passage";
  title: string;
  text: string;
  source: string;
  href: string;
};

/** Which confidentiality levels each role may see. Missing and forbidden look the same to the user. */
export const VISIBLE_CONFIDENTIALITY: Record<AcquisitionRole, Confidentiality[]> = {
  INTEGRATION_MANAGER: ["RESTRICTED", "CONTROLLED", "SHARED"],
  PORTFOLIO_DIRECTOR: ["RESTRICTED", "CONTROLLED", "SHARED"],
  MA_TEAM: ["RESTRICTED", "CONTROLLED", "SHARED"],
  FUNCTIONAL_LEAD: ["CONTROLLED", "SHARED"],
  ACQUIRED_LEADERSHIP: ["SHARED"],
  VIEWER: ["SHARED"],
};

const KIND_WORD = { RATIONALE: "Thesis rationale", OBJECTIVE: "Thesis objective", ASSUMPTION: "Thesis assumption" } as const;

type Cited = { quote: string; chunk: { locator: string; versionId: string; version: { document: { title: string; confidentiality: Confidentiality } } } };
const citeInclude = { citations: { include: { chunk: { select: { locator: true, versionId: true, version: { select: { document: { select: { title: true, confidentiality: true } } } } } } } } } as const;

export async function buildCorpus(actorId: string, acquisitionId: string): Promise<CorpusItem[]> {
  const { role } = await requireAcquisitionAccess(actorId, acquisitionId);
  const levels = VISIBLE_CONFIDENTIALITY[role];
  const controlled = levels.includes("CONTROLLED");
  const docHref = (versionId: string) => `/acquisitions/${acquisitionId}/documents/${versionId}`;
  // A record is visible only if every document it cites is visible.
  const visible = (cites: Cited[]) => cites.every((c) => levels.includes(c.chunk.version.document.confidentiality));
  const src = (cites: Cited[]) => cites.map((c) => `${c.chunk.version.document.title}, ${c.chunk.locator}`).join("; ");
  const href = (cites: Cited[]) => (cites[0] ? docHref(cites[0].chunk.versionId) : `/acquisitions/${acquisitionId}/analysis`);
  const analysis = (tab: string) => `/acquisitions/${acquisitionId}/analysis?tab=${tab}`;

  const [facts, thesis, findings, risks, maturity, questions, chunks] = await Promise.all([
    db.fact.findMany({
      where: { acquisitionId, status: "APPROVED" },
      include: { evidence: { include: { chunk: { select: { locator: true, versionId: true, version: { select: { document: { select: { title: true, confidentiality: true } } } } } } } } },
    }),
    db.thesisItem.findMany({ where: { acquisitionId, status: "APPROVED" }, include: citeInclude }),
    controlled ? db.finding.findMany({ where: { acquisitionId, status: "APPROVED" }, include: citeInclude }) : [],
    controlled ? db.risk.findMany({ where: { acquisitionId, status: "APPROVED" }, include: citeInclude }) : [],
    db.maturityAssessment.findMany({ where: { acquisitionId, status: "APPROVED" }, include: citeInclude }),
    controlled
      ? db.ddQuestion.findMany({ where: { acquisitionId, status: "ACCEPTED" }, include: { supportingFacts: { select: { fieldKey: true, valueText: true } } } })
      : [],
    db.documentChunk.findMany({
      where: { version: { acquisitionId, parseStatus: "PARSED", document: { confidentiality: { in: levels } } } },
      select: { locator: true, text: true, versionId: true, version: { select: { mimeType: true, document: { select: { title: true } } } } },
    }),
  ]);

  const items: CorpusItem[] = [];
  for (const f of facts) {
    const cites = f.evidence.map((e) => ({ quote: e.quote, chunk: e.chunk }));
    if (!visible(cites)) continue;
    const label = getField(f.fieldKey)?.label ?? f.fieldKey;
    const value = formatNumber(f.valueNumber, f.unit) ?? f.valueText;
    items.push({
      key: f.period ? `fact:${f.fieldKey}@${f.period}` : `fact:${f.fieldKey}`,
      kind: "fact",
      title: `${label}${f.period ? ` (${f.period})` : ""}: ${value}`,
      text: `${label} ${value} ${f.valueText} ${cites.map((c) => c.quote).join(" ")}`,
      source: src(cites),
      href: href(cites),
    });
  }
  for (const t of thesis) {
    if (!visible(t.citations)) continue;
    items.push({ key: `thesis:${t.title}`, kind: "thesis", title: `${KIND_WORD[t.kind]}: ${t.title}`, text: `${t.title} ${t.detail} ${t.successMeasure ?? ""}`, source: src(t.citations), href: analysis("thesis") });
  }
  for (const f of findings) {
    if (!visible(f.citations)) continue;
    items.push({ key: `finding:${f.title}`, kind: "finding", title: `Finding (${workstreamName(f.workstream)}): ${f.title}`, text: `${f.title} ${f.detail}`, source: src(f.citations), href: analysis("risks") });
  }
  for (const r of risks) {
    if (!visible(r.citations)) continue;
    const s = scoreRisk({ likelihood: r.likelihood, urgency: r.urgency, impacts: impactsOf(r) });
    items.push({
      key: `risk:${r.title}`,
      kind: "risk",
      title: `Risk, ${s.bandLabel.toLowerCase()} ${s.score}: ${r.title}`,
      text: `risk ${r.title} ${r.description} ${r.consequence} ${r.mitigation}`,
      source: src(r.citations),
      href: analysis("risks"),
    });
  }
  for (const m of maturity) {
    if (!visible(m.citations)) continue;
    items.push({
      key: `maturity:${m.workstream}`,
      kind: "maturity",
      title: `Maturity, ${workstreamName(m.workstream)}: ${maturityLabel(m.currentLevel)} now, target ${maturityLabel(m.targetLevel)}`,
      text: `maturity ${workstreamName(m.workstream)} ${m.rationale} ${m.targetReason ?? ""}`,
      source: src(m.citations),
      href: analysis("maturity"),
    });
  }
  for (const q of questions) {
    items.push({ key: `dd:${q.libraryKey}`, kind: "dd", title: `Due diligence ${q.libraryKey}: ${q.text}`, text: `${q.text} ${q.answer ?? ""}`, source: "Accepted due diligence answer", href: analysis("dd") });
  }
  for (const c of chunks) {
    // Spreadsheet rows are figures; they are reachable through approved facts instead.
    if (c.version.mimeType.includes("spreadsheet")) continue;
    items.push({ key: `passage:${c.versionId}#${c.locator}`, kind: "passage", title: `${c.version.document.title}, ${c.locator}`, text: c.text, source: `${c.version.document.title}, ${c.locator}`, href: docHref(c.versionId) });
  }
  return items;
}
