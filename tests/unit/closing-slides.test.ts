import { describe, expect, it } from "vitest";
import {
  buildClosingSlides,
  executiveSummarySlide,
  type ClosingSlideInputs,
} from "@/modules/presentation/closing-slides";
import { DRAFT, type SlideContent } from "@/modules/presentation/deck-data";

const AT = new Date("2027-01-10T12:00:00Z");

function inputs(over: Partial<ClosingSlideInputs> = {}): ClosingSlideInputs {
  return {
    completion: null,
    findings: [],
    risks: [],
    thesis: [],
    criticalDdOpen: 0,
    activities: [],
    readiness: [],
    mandate: [],
    tom: [],
    opportunities: [],
    planApproval: null,
    envelopeApproval: null,
    handoverAck: null,
    people: null,
    investmentCase: null,
    ...over,
  };
}

const risk = (
  workstream: string,
  title: string,
  score: number,
  status = "APPROVED",
) => ({
  workstream,
  title,
  mitigation: `Mitigate ${title}`,
  ownerRole: "CTO",
  status,
  band: (score >= 15 ? "HIGH" : score >= 7 ? "MEDIUM" : "LOW") as
    | "HIGH"
    | "MEDIUM"
    | "LOW",
  bandLabel: score >= 15 ? "High" : score >= 7 ? "Medium" : "Low",
  score,
  acceptedAt: null,
});

const bySlide = (slides: SlideContent[], n: number) =>
  slides.find((s) => s.number === n)!;

describe("closing slides (milestone 7)", () => {
  it("with no records, every slide is draft and shows placeholders only", () => {
    const slides = buildClosingSlides(inputs());
    expect(slides.map((s) => s.number)).toEqual([7, 13, 15, 18, 25, 26, 27]);
    for (const n of [7, 13, 15, 18, 26]) {
      const s = bySlide(slides, n);
      expect(s.isDraft).toBe(true);
      expect(s.table!.rows[0].cells[0]).toBe(DRAFT);
    }
    expect(bySlide(slides, 25).title).toBe("6 approvals still need a decision");
  });

  it("slide 7 shows approved product and technology items only, and stays draft while one waits", () => {
    const i = inputs({
      risks: [
        risk("WS08", "Single developer owns the payroll engine", 20),
        risk("WS02", "Finance risk", 25),
      ],
      findings: [
        {
          workstream: "WS06",
          kind: "WEAKNESS",
          title: "Old hosting",
          detail: "On-premise servers",
          status: "APPROVED",
        },
      ],
    });
    const s7 = bySlide(buildClosingSlides(i), 7);
    expect(s7.isDraft).toBe(false);
    expect(s7.title).toBe(
      "1 product and technology risk, led by: Single developer owns the payroll engine",
    );
    expect(s7.table!.rows.map((r) => r.cells[2])).toEqual([
      "Single developer owns the payroll engine",
      "Old hosting",
    ]);

    const pending = bySlide(
      buildClosingSlides({
        ...i,
        findings: [
          ...i.findings,
          {
            workstream: "WS07",
            kind: "WEAKNESS",
            title: "No MFA",
            detail: "",
            status: "PROPOSED",
          },
        ],
      }),
      7,
    );
    expect(pending.isDraft).toBe(true);
    expect(pending.title).toBe("Product and technology");
    expect(pending.table!.rows.map((r) => r.cells[2])).not.toContain("No MFA");
  });

  it("slides 13 and 15 split risks by workstream and say what A2IK doesn't hold yet", () => {
    const slides = buildClosingSlides(
      inputs({
        risks: [
          risk("WS11", "Top customer may leave", 16),
          risk("WS05", "Founder retires", 12),
        ],
      }),
    );
    expect(bySlide(slides, 13).title).toBe(
      "Protect value first where it is most at risk: Top customer may leave",
    );
    expect(bySlide(slides, 13).table!.footnote).toContain(
      "value protection register (FR-26) is not built",
    );
    expect(bySlide(slides, 15).title).toBe(
      "Leadership and people: 1 risk to manage, led by: Founder retires",
    );
    expect(bySlide(slides, 15).table!.footnote).toContain(
      "your role can't open the People page",
    );
  });

  it("slide 15 shows approved key-role gaps and messages, and is draft while any still wait", () => {
    const people = {
      pending: false,
      gaps: [
        {
          title: "Chief Technology Officer",
          workstream: "WS08",
          critical: true,
          gaps: ["Nobody is named to stand in."],
        },
      ],
      messages: Array.from({ length: 12 }, (_, n) => ({
        title: `Message ${n}`,
        audience: "EMPLOYEES" as const,
        senderRole: "Chief Executive Officer",
        day: n,
        date: null,
      })),
    };
    const risks = [risk("WS05", "Founder retires", 12)];
    const slide = bySlide(buildClosingSlides(inputs({ people, risks })), 15);
    expect(slide.isDraft).toBe(false);
    expect(slide.title).toBe(
      "Leadership and people: 1 key role with a gap to close, led by: Chief Technology Officer",
    );
    const items = slide.table!.rows.map((r) => r.cells[2]);
    expect(items).toHaveLength(9);
    expect(items.slice(0, 3)).toEqual([
      "Chief Technology Officer",
      "Founder retires",
      "Message 0",
    ]);
    expect(slide.table!.footnote).toContain("5 more in the notes");
    const waiting = bySlide(
      buildClosingSlides(inputs({ people: { ...people, pending: true } })),
      15,
    );
    expect(waiting.isDraft).toBe(true);
    expect(waiting.title).toBe("Leadership and change");
  });

  it("slide 18 adds effort by workstream and counts cross-workstream dependencies, draft until the plan is approved", () => {
    const activities = [
      {
        ref: "A-001",
        title: "Move payroll to group bank",
        workstream: "WS02",
        startDay: 0,
        ownerRole: "CFO",
        effortDays: 5,
        priority: "CRITICAL",
        prerequisites: [],
      },
      {
        ref: "A-002",
        title: "Migrate hosting",
        workstream: "WS06",
        startDay: 10,
        ownerRole: null,
        effortDays: 20,
        priority: "HIGH",
        prerequisites: [{ ref: "A-001", workstream: "WS02" }],
      },
      {
        ref: "A-003",
        title: "Harden access",
        workstream: "WS06",
        startDay: 30,
        ownerRole: "CTO",
        effortDays: 4,
        priority: "NORMAL",
        prerequisites: [{ ref: "A-002", workstream: "WS06" }],
      },
    ];
    const draft = bySlide(buildClosingSlides(inputs({ activities })), 18);
    expect(draft.isDraft).toBe(true);
    expect(draft.title).toBe("Dependencies and resources");

    const s18 = bySlide(
      buildClosingSlides(
        inputs({
          activities,
          planApproval: { current: true, at: AT, by: "Sam Patel" },
        }),
      ),
      18,
    );
    expect(s18.isDraft).toBe(false);
    expect(s18.title).toBe(
      "29 person-days across 2 workstreams, with 1 cross-workstream dependency",
    );
    expect(s18.table!.rows[0].cells).toEqual([
      "IT and business systems",
      "2",
      "24",
      "1 without owner",
      "1",
    ]);
    expect(s18.notes).toContain(
      "- A-002 Migrate hosting needs A-001 (Finance and accounting)",
    );
  });

  it("slide 25 lists approvals, flags changed ones, and is settled only when all are in place", () => {
    const settled = inputs({
      planApproval: { current: true, at: AT, by: "Sam Patel" },
      envelopeApproval: { current: true, at: AT, by: "Sam Patel" },
      handoverAck: { current: true, at: AT, by: "Alex Morgan" },
      mandate: [{ status: "APPROVED" }],
      tom: [{ approved: true, proposed: false }],
      opportunities: [
        {
          ref: "G-01",
          title: "Price uplift",
          status: "APPROVED",
          successMeasure: "ARPU +3%",
          workstream: "WS10",
        },
      ],
    });
    const s25 = bySlide(buildClosingSlides(settled), 25);
    expect(s25.title).toBe("Every management approval is in place");
    expect(s25.isDraft).toBe(false);
    expect(s25.table!.rows[0].cells).toEqual([
      "100-day plan",
      "Approved on 10 Jan 2027",
      "Sam Patel",
    ]);

    const changed = bySlide(
      buildClosingSlides({
        ...settled,
        envelopeApproval: { current: false, at: AT, by: "Sam Patel" },
      }),
      25,
    );
    expect(changed.title).toBe("1 approval still needs a decision");
    expect(changed.table!.rows[1].cells[1]).toBe(
      "Changed since approved on 10 Jan 2027; needs it again",
    );
  });

  it("slide 26 shows measures with who is accountable and flags uncovered objectives", () => {
    const s26 = bySlide(
      buildClosingSlides(
        inputs({
          thesis: [
            {
              kind: "OBJECTIVE",
              title: "Grow ARR to £7m",
              successMeasure: "ARR £7m by FY2028",
              status: "APPROVED",
              inPlan: false,
              inGrowth: true,
            },
            {
              kind: "OBJECTIVE",
              title: "Keep key staff",
              successMeasure: null,
              status: "APPROVED",
              inPlan: false,
              inGrowth: false,
            },
            {
              kind: "ASSUMPTION",
              title: "Market grows",
              successMeasure: null,
              status: "APPROVED",
              inPlan: false,
              inGrowth: false,
            },
          ],
          opportunities: [
            {
              ref: "G-01",
              title: "Price uplift",
              status: "APPROVED",
              successMeasure: "ARPU +3%",
              workstream: "WS10",
            },
          ],
        }),
      ),
      26,
    );
    expect(s26.title).toBe(
      "3 measures of success; 1 objective is not yet covered",
    );
    expect(s26.table!.rows.map((r) => r.cells[3])).toEqual([
      "Growth initiative",
      "Not yet covered",
      "Commercial and sales",
    ]);
  });

  it("slide 26 adds the investment case for the deal team, and says when it is left out or not locked", () => {
    const measures = Array.from({ length: 10 }, (_, n) => ({ kind: "OBJECTIVE", title: `Objective ${n}`, successMeasure: "m", status: "APPROVED", inPlan: true, inGrowth: false }));
    const decision = (title: string) => ({ title, choice: "ACCEPT" as const, reason: "Handover agreed", decidedAt: AT });
    const locked = {
      first: { lockedAt: AT, items: [{ kind: "OBJECTIVE" as const, title: "Keep customers" }, { kind: "ASSUMPTION" as const, title: "Founders stay" }] },
      current: { version: 2, reason: "Profit was lower" },
      assumptions: [{ title: "Founders stay", status: "BROKEN" as const, explanation: "" }],
      targets: [{ title: "Keep customers", status: "NOT_YET" as const, explanation: "90%, 2 percentage points below the target of at least 92%.", latest: { day: 30, asOf: AT, source: "January accounts" } }],
      toDecide: 1,
      decisions: [decision("First"), decision("Second"), decision("Third")],
    };
    const s26 = (over: Partial<ClosingSlideInputs>) => bySlide(buildClosingSlides(inputs({ thesis: measures, ...over })), 26);
    const s = s26({ investmentCase: { locked } });
    expect(s.table!.rows).toHaveLength(9);
    expect(s.table!.rows.slice(5).map((r) => r.cells)).toEqual([
      ["Original case", "1 objective and 1 assumption, locked on 10 Jan 2027", "Now version 2: Profit was lower", "Portfolio Director"],
      ["Position now", "Assumptions: 1 broken", "Targets: 1 not there yet", "1 point to decide"],
      ["Case decision", "First", "Accept it: Handover agreed", "Portfolio Director"],
      ["Case decision", "Second", "Accept it: Handover agreed", "Portfolio Director"],
    ]);
    expect(s.title).toBe("10 measures of success, each with an accountable plan or function");
    expect(s.table!.footnote).toContain("5 more in the notes");
    expect(s.notes!.join("\n")).toMatch(/Third: Accept it[\s\S]*/);
    expect(s.notes!.join("\n")).toContain("Source: January accounts");
    expect(s26({ investmentCase: { locked: null } }).table!.footnote).toContain("isn't locked yet");
    expect(s26({}).table!.footnote).toContain("only for the deal team");
    expect(s26({}).table!.rows).toHaveLength(9);
  });

  it("slide 27 puts decisions first, then critical open items, then the first plan activities", () => {
    const s27 = bySlide(
      buildClosingSlides(
        inputs({
          criticalDdOpen: 2,
          readiness: [
            {
              title: "Bank mandates updated",
              critical: true,
              status: "NOT_STARTED",
              ownerRole: "CFO",
              dueDay: -5,
            },
            {
              title: "Payroll tested",
              critical: true,
              status: "READY",
              ownerRole: "CFO",
              dueDay: -3,
            },
          ],
          activities: [
            {
              ref: "A-001",
              title: "Welcome call",
              workstream: "WS05",
              startDay: 0,
              ownerRole: "CEO",
              effortDays: 1,
              priority: "HIGH",
              prerequisites: [],
            },
          ],
        }),
      ),
      27,
    );
    expect(s27.title).toBe("Next: Decide: 100-day plan");
    const steps = s27.table!.rows.map((r) => r.cells[1]);
    expect(steps.slice(3, 5)).toEqual([
      "Close 2 critical due diligence questions",
      "Day 1: Bank mandates updated",
    ]);
    expect(steps[5]).toBe("A-001 Welcome call");
    expect(steps).toHaveLength(6); // nothing to decide yet for the mandate, operating model or initiatives (none exist)
    expect(s27.isDraft).toBe(true); // plan not approved
  });

  it("slide 1 summarises approved headlines, settled conclusions and decisions waiting", () => {
    const others: SlideContent[] = [
      {
        number: 5,
        key: "financial-performance",
        layout: "periods",
        title: "Revenue grew 11.1% to £5,200,000",
        isDraft: false,
        values: [
          {
            fieldKey: "revenue",
            label: "Revenue",
            display: "£4,680,000",
            number: 4680000,
            period: "FY2024",
            approved: true,
            sources: [],
          },
          {
            fieldKey: "revenue",
            label: "Revenue",
            display: "£5,200,000",
            number: 5200000,
            period: "FY2025",
            approved: true,
            sources: [],
          },
          {
            fieldKey: "ebitda",
            label: "EBITDA",
            display: DRAFT,
            number: null,
            period: null,
            approved: false,
            sources: [],
          },
        ],
        periods: ["FY2024", "FY2025"],
      },
      {
        number: 9,
        key: "risk-assessment",
        layout: "table",
        title: "Risk assessment",
        isDraft: true,
        values: [],
        periods: [],
      },
      ...buildClosingSlides(inputs()).filter((s) => s.number === 25),
    ];
    const s1 = executiveSummarySlide(others);
    expect(s1.number).toBe(1);
    expect(s1.isDraft).toBe(true);
    expect(s1.title).toBe("1 of 3 slides fully approved; 6 decisions waiting");
    const lines = s1.table!.rows.map((r) => r.cells.join(": "));
    expect(lines.slice(0, 2)).toEqual([
      "Headline: Revenue FY2025: £5,200,000",
      "Slide 5: Revenue grew 11.1% to £5,200,000",
    ]);
    expect(lines).toContain("Decision needed: Investment envelope");
    expect(lines.join(" ")).not.toContain("Risk assessment");
  });
});
