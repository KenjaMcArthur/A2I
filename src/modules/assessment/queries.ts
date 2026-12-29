import { db } from "@/lib/db";
import { citationsVisibleTo, controlledRecordsVisibleTo, requireAcquisitionAccess, requireAcquisitionAccessWithLevels } from "@/security/access";
import { completeness, completenessByWorkstream, missingLibraryQuestions } from "./completeness";
import { LIBRARY_QUESTIONS, WORKSTREAMS, workstreamName } from "./library";
import { compareRisks, impactsOf, scoreRisk } from "./scoring";

/**
 * Everything the Business Analysis pages and the deck need about the assessment, for one acquisition.
 * Any member can read it. Superseded records are left out. Scores and completeness are calculated here
 * by the tested functions, never read from storage or from AI output.
 */
const citationInclude = {
  citations: { include: { chunk: { select: { locator: true, versionId: true, version: { select: { document: { select: { title: true } } } } } } } },
} as const;

export type CitationView = { quote: string; quoteVerified: boolean; locator: string; versionId: string; documentTitle: string };

function citations(rows: { quote: string; quoteVerified: boolean; chunk: { locator: string; versionId: string; version: { document: { title: string } } } }[]): CitationView[] {
  return rows.map((c) => ({ quote: c.quote, quoteVerified: c.quoteVerified, locator: c.chunk.locator, versionId: c.chunk.versionId, documentTitle: c.chunk.version.document.title }));
}

const live = { not: "SUPERSEDED" as const };

export async function getAssessment(actorId: string, acquisitionId: string, today = new Date()) {
  // Records drawn from documents follow the person's document levels (FR-27, milestone 8).
  const { levels } = await requireAcquisitionAccessWithLevels(actorId, acquisitionId);
  const [thesis, questions, findings, risks, maturity, planned, initiatives] = await Promise.all([
    db.thesisItem.findMany({ where: { acquisitionId, status: live, ...citationsVisibleTo(levels) }, include: citationInclude, orderBy: { createdAt: "asc" } }),
    db.ddQuestion.findMany({
      where: { acquisitionId },
      include: {
        owner: { select: { id: true, name: true } },
        answeredBy: { select: { name: true } },
        acceptedBy: { select: { name: true } },
        supportingFacts: { select: { id: true, fieldKey: true, valueText: true, period: true } },
      },
      orderBy: { libraryKey: "asc" },
    }),
    db.finding.findMany({ where: { acquisitionId, status: live, ...controlledRecordsVisibleTo(levels) }, include: citationInclude, orderBy: { createdAt: "asc" } }),
    db.risk.findMany({ where: { acquisitionId, status: live, ...controlledRecordsVisibleTo(levels) }, include: { ...citationInclude, finding: { select: { title: true } } } }),
    db.maturityAssessment.findMany({ where: { acquisitionId, status: live, ...controlledRecordsVisibleTo(levels) }, include: citationInclude, orderBy: { createdAt: "desc" } }),
    // Thesis objectives that have a live activity in the 100-day plan (milestone 4).
    db.activity.findMany({ where: { acquisitionId, sourceType: "THESIS_OBJECTIVE", removed: false }, select: { sourceId: true } }),
    // Thesis items that an approved growth initiative is linked to (milestone 5).
    db.opportunity.findMany({ where: { acquisitionId, status: "APPROVED", thesisItemId: { not: null } }, select: { thesisItemId: true } }),
  ]);
  const initiativeIds = new Set(initiatives.map((o) => o.thesisItemId));
  const plannedIds = new Set(planned.map((p) => p.sourceId));

  const scoredRisks = risks
    .map((r) => {
      const s = scoreRisk({ likelihood: r.likelihood, urgency: r.urgency, impacts: impactsOf(r) });
      return { ...r, ...s, impacts: impactsOf(r), workstreamName: workstreamName(r.workstream), citations: citations(r.citations) };
    })
    .sort(compareRisks);

  // One maturity row per workstream: the approved rating if there is one, otherwise the newest proposal.
  // Workstreams with neither show as Unknown (insufficient evidence).
  const maturityRows = WORKSTREAMS.map((w) => {
    const forWs = maturity.filter((m) => m.workstream === w.key);
    const approved = forWs.find((m) => m.status === "APPROVED");
    const proposed = forWs.filter((m) => m.status === "PROPOSED");
    return { workstream: w.key, name: w.name, approved: approved ? { ...approved, citations: citations(approved.citations) } : null, proposals: proposed.map((m) => ({ ...m, citations: citations(m.citations) })) };
  });

  // Only workstreams that have questions in this acquisition: older deals may have started with four.
  const ddWorkstreams = WORKSTREAMS.map((w) => w.key).filter((key) => questions.some((q) => q.workstream === key));

  return {
    thesis: thesis.map((t) => ({ ...t, inPlan: plannedIds.has(t.id), inGrowth: initiativeIds.has(t.id), citations: citations(t.citations) })),
    questions: questions.map((q) => ({ ...q, workstreamName: workstreamName(q.workstream) })),
    ddStarted: questions.length > 0,
    ddCompleteness: completeness(questions, today),
    ddMissing: missingLibraryQuestions(LIBRARY_QUESTIONS, questions.map((q) => q.libraryKey)),
    ddByWorkstream: completenessByWorkstream(questions, ddWorkstreams, today).map((c) => ({ ...c, name: workstreamName(c.workstream) })),
    findings: findings.map((f) => ({ ...f, workstreamName: workstreamName(f.workstream), citations: citations(f.citations) })),
    risks: scoredRisks,
    maturity: maturityRows,
  };
}

export type Assessment = Awaited<ReturnType<typeof getAssessment>>;

/** Approved facts (to cite in DD answers) and acquisition members (to own DD questions). */
export async function getDdOptions(actorId: string, acquisitionId: string) {
  await requireAcquisitionAccess(actorId, acquisitionId);
  const [facts, members] = await Promise.all([
    db.fact.findMany({ where: { acquisitionId, status: "APPROVED" }, orderBy: [{ fieldKey: "asc" }, { period: "asc" }] }),
    db.acquisitionMember.findMany({ where: { acquisitionId }, include: { user: { select: { id: true, name: true } } }, orderBy: { createdAt: "asc" } }),
  ]);
  return { facts, members: members.map((m) => m.user) };
}
