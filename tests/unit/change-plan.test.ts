import { describe, expect, it } from "vitest";
import { busyTeams, checkInProblem, checkInTrend, mayApproveMessage, orderWarnings, STATEMENTS } from "@/modules/people/change-plan";
import { slideGaps } from "@/modules/people/gaps";

const message = (id: string, audience: "EMPLOYEES" | "CUSTOMERS" | "SUPPLIERS" | "LEADERS", day: number) => ({ id, audience, day });

describe("who hears first", () => {
  it("warns when customers or suppliers would hear before, or on the same day as, employees", () => {
    const w = orderWarnings([message("staff", "EMPLOYEES", 0), message("c", "CUSTOMERS", -1), message("s", "SUPPLIERS", 0), message("later", "CUSTOMERS", 1), message("leaders", "LEADERS", -5)]);
    expect([...w.entries()]).toEqual([
      ["c", "Customers would hear before employees."],
      ["s", "Suppliers hear on the same day as employees. Make sure employees hear first."],
    ]);
  });

  it("warns when no message to employees is planned at all", () => {
    expect(orderWarnings([message("c", "CUSTOMERS", 3)]).get("c")).toMatch(/no message to employees/);
  });
});

describe("who may approve a message", () => {
  const checked = { status: "CHECKED" as const, hrCheckedById: "hr", day: 0 };
  it("needs HR's check, the Portfolio Director up to Day 1, and never the person who checked it", () => {
    expect(mayApproveMessage(checked, "PORTFOLIO_DIRECTOR", "pd")).toBe(true);
    expect(mayApproveMessage(checked, "INTEGRATION_MANAGER", "im")).toBe(false);
    expect(mayApproveMessage({ ...checked, day: 1 }, "INTEGRATION_MANAGER", "im")).toBe(true);
    expect(mayApproveMessage({ ...checked, day: 1 }, "INTEGRATION_MANAGER", "hr")).toBe(false);
    expect(mayApproveMessage({ ...checked, status: "DRAFT" }, "PORTFOLIO_DIRECTOR", "pd")).toBe(false);
    expect(mayApproveMessage(checked, "HR_LEAD", "other")).toBe(false);
  });
});

describe("teams facing several changes", () => {
  const changes = [
    { title: "New payroll", teams: ["finance", "hr"], startDay: 0 },
    { title: "New CRM", teams: ["sales", "finance"], startDay: 10 },
    { title: "New targets", teams: ["sales"], startDay: 40 },
  ];
  it("groups by calendar month, so moving completion can change the answer", () => {
    expect(busyTeams(changes, new Date("2027-03-01"))).toEqual([{ team: "Finance", month: "March 2027", changes: ["New payroll", "New CRM"] }]);
    expect(busyTeams(changes, new Date("2027-03-25"))).toEqual([]);
  });
  it("uses 30-day blocks until there is a completion date", () => {
    expect(busyTeams(changes, null)).toEqual([{ team: "Finance", month: "month 1 after completion", changes: ["New payroll", "New CRM"] }]);
  });
});

describe("staff check-ins", () => {
  const totals = (agree: number, neutral: number, disagree: number) => Object.fromEntries(STATEMENTS.map((s) => [s.key, { agree, neutral, disagree }]));
  it("refuses small groups and totals that don't add up", () => {
    expect(checkInProblem(4, totals(4, 0, 0))).toMatch(/at least 5/);
    expect(checkInProblem(10, totals(5, 2, 2))).toMatch(/add up to 9, not 10/);
    expect(checkInProblem(10, totals(12, -2, 0))).toMatch(/whole numbers/);
    expect(checkInProblem(10, totals(5, 2, 3))).toBeNull();
  });
  it("shows the share who agree and the change since the one before", () => {
    const [informed] = checkInTrend([{ day: 60, responses: 20, totals: totals(9, 5, 6) }, { day: 30, responses: 10, totals: totals(6, 2, 2) }]);
    expect(informed.results).toEqual([{ day: 30, agree: 60, change: null }, { day: 60, agree: 45, change: -15 }]);
  });
});

it("slide 15 never says that a holder may leave", () => {
  expect(slideGaps({ critical: true, vacant: false, standIn: null, leavesAfterMonths: 1, handoverMonths: 6 })).toEqual(["Nobody is named to stand in.", "The handover needs more time than there is."]);
});
