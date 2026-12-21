import { describe, expect, it } from "vitest";
import { DRAFT } from "@/modules/presentation/deck-data";
import { buildIntegrationSlides, dayLabel, ganttRows, GANTT_MAX_ROWS, type IntegrationSlideInputs } from "@/modules/presentation/integration-slides";

const empty: IntegrationSlideInputs = { completion: null, mandate: [], tom: [], activities: [], obligations: [], readiness: [], planApproval: null };
const completion = new Date("2027-03-01T00:00:00Z");
const bySlide = (i: IntegrationSlideInputs) => new Map(buildIntegrationSlides(i).map((s) => [s.number, s]));

const activity = (n: number, priority: string, startDay = n) => ({
  ref: `A-${String(n).padStart(3, "0")}`, title: `Activity ${n}`, workstream: "WS02", startDay, endDay: startDay + 10, priority, mandatory: false, ownerRole: "Finance lead",
});

const full: IntegrationSlideInputs = {
  completion,
  mandate: [
    { kind: "MANDATORY", workstream: "WS02", text: "Monthly management accounts", status: "APPROVED" },
    { kind: "EXPECTATION", workstream: "WS05", text: "The business keeps its brand", status: "APPROVED" },
    { kind: "MANDATORY", workstream: "WS07", text: "Rejected idea", status: "REJECTED" },
  ],
  tom: [
    { workstream: "WS02", name: "Finance", approved: { approach: "ALIGN", decisionRights: "Group approval limits", reportingLine: "CFO to group finance", rationale: "Reporting" }, proposed: null },
    { workstream: "WS05", name: "Product", approved: { approach: "RETAIN", decisionRights: "Local", reportingLine: "CEO", rationale: "Autonomy" }, proposed: null },
    { workstream: "WS07", name: "Security", approved: null, proposed: null },
  ],
  activities: [activity(1, "CRITICAL", -10), activity(2, "HIGH", 5), activity(3, "NORMAL", 40)],
  obligations: [
    { kind: "CONDITION_PRECEDENT", title: "Landlord consent", status: "APPROVED", dueDay: -1, deadlineText: "before completion", ownerRole: "Legal", discretionary: false, citations: [{ documentTitle: "Draft SPA", locator: "Section 2" }] },
    { kind: "COMMITMENT", title: "Keep the brand", status: "APPROVED", dueDay: null, deadlineText: null, ownerRole: null, discretionary: true, citations: [] },
    { kind: "POST_CLOSE", title: "Rejected obligation", status: "REJECTED", dueDay: 30, deadlineText: null, ownerRole: null, discretionary: false, citations: [] },
  ],
  readiness: [
    { title: "Bank mandates", critical: true, status: "READY", ownerRole: "Finance", dueDay: -5, evidence: "Signed mandate", statusReason: null },
    { title: "Payroll", critical: true, status: "IN_PROGRESS", ownerRole: "HR", dueDay: -2, evidence: null, statusReason: null },
    { title: "Welcome pack", critical: false, status: "NOT_APPLICABLE", ownerRole: "HR", dueDay: 0, evidence: null, statusReason: "Not needed" },
  ],
  planApproval: { current: true, at: new Date("2026-12-20T10:00:00Z"), by: "Sam Patel" },
};

describe("integration slides (4, 11, 12, 14, 16, 17)", () => {
  it("with nothing approved, every slide is draft with its plain title and no invented content", () => {
    const slides = buildIntegrationSlides(empty);
    expect(slides.map((s) => s.number)).toEqual([4, 11, 12, 14, 16, 17]);
    expect(slides.every((s) => s.isDraft)).toBe(true);
    expect(slides.map((s) => s.title)).toEqual(["Milestones and commitments", "Integration principles and mandate", "Target operating model", "Day 1 readiness", "100-day roadmap", "Workstream priorities"]);
    const approvedCells = slides.flatMap((s) => s.table?.rows.filter((r) => r.approved).flatMap((r) => r.cells) ?? []);
    expect(approvedCells).toEqual([]);
    expect(slides.find((s) => s.number === 16)!.gantt!.rows).toEqual([]);
    expect(JSON.stringify(slides)).toContain(DRAFT);
  });

  it("reads approved mandate, operating model and validated obligations only, with conclusion titles", () => {
    const s = bySlide(full);
    expect(s.get(4)!.title).toBe("Completion expected 1 Mar 2027, with 2 validated contractual obligations");
    expect(s.get(4)!.table!.rows.map((r) => r.cells[1])).toEqual(["Completion and Day 1", "Landlord consent", "Keep the brand"]);
    expect(s.get(4)!.table!.rows[1].cells[0]).toBe("28 Feb 2027 (1 day before completion)");
    expect(s.get(11)!.title).toBe("1 mandatory requirement and 1 expectation, approved by the Portfolio Director");
    expect(JSON.stringify(s.get(11))).not.toContain("Rejected idea");
    expect(s.get(12)!.title).toBe("Operating model agreed for 2 functions: 1 retain, 1 align");
    expect(s.get(14)!.title).toBe("2 of 3 Day 1 items ready; 1 critical item still open");
    expect(s.get(14)!.isDraft).toBe(false);
  });

  it("keeps slides draft while anything awaits review", () => {
    const pending = { ...full, mandate: [...full.mandate, { kind: "MANDATORY" as const, workstream: "WS07", text: "Proposed", status: "PROPOSED" }] };
    expect(bySlide(pending).get(11)!.isDraft).toBe(true);
    expect(bySlide(pending).get(11)!.title).toBe("Integration principles and mandate");
    const proposedOb = { ...full, obligations: [...full.obligations, { ...full.obligations[0], title: "New", status: "PROPOSED" }] };
    expect(bySlide(proposedOb).get(4)!.isDraft).toBe(true);
    const unknownDay1 = { ...full, readiness: [...full.readiness, { ...full.readiness[1], title: "Insurance", status: "UNKNOWN" }] };
    expect(bySlide(unknownDay1).get(14)!.isDraft).toBe(true);
  });

  it("shows the plan (16, 17) as draft unless the Portfolio Director approved its current version", () => {
    const approved = bySlide(full);
    expect(approved.get(16)!.isDraft).toBe(false);
    expect(approved.get(16)!.title).toBe("100-day plan: 3 activities, 1 critical, approved by the Portfolio Director");
    expect(approved.get(17)!.title).toBe("Finance and accounting leads the plan with 1 critical activity");
    for (const planApproval of [null, { ...full.planApproval!, current: false }]) {
      const s = bySlide({ ...full, planApproval });
      expect([s.get(16)!.isDraft, s.get(17)!.isDraft, s.get(16)!.title]).toEqual([true, true, "100-day roadmap"]);
    }
    expect(bySlide({ ...full, planApproval: { ...full.planApproval!, current: false } }).get(16)!.notes![0]).toContain("needs approval again");
  });

  it("draws critical activities first on the Gantt, in start order, and counts the rest", () => {
    const many = [...Array.from({ length: 20 }, (_, i) => activity(i + 1, "NORMAL", i)), activity(99, "CRITICAL", 90)];
    const { rows, hidden } = ganttRows(many);
    expect(rows).toHaveLength(GANTT_MAX_ROWS);
    expect(hidden).toBe(21 - GANTT_MAX_ROWS);
    expect(rows.map((r) => r.ref)).toContain("A-099");
    expect(rows.map((r) => r.startDay)).toEqual([...rows.map((r) => r.startDay)].sort((a, b) => a - b));
  });

  it("labels days relative to completion, with dates once completion is known", () => {
    expect(dayLabel(0, null)).toBe("Day 1");
    expect(dayLabel(30, null)).toBe("Day 30");
    expect(dayLabel(-14, completion)).toBe("15 Feb 2027 (14 days before completion)");
  });
});
