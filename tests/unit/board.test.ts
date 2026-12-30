import { describe, expect, it } from "vitest";
import { activityColumn, daysUntil, filterCards, isPast, questionsColumn, questionsSummary, readinessColumn, reviewColumn, sortCards, summariseCards, type BoardCard, dealHeadline, groupOf } from "@/modules/board/columns";
import { mayMove } from "@/modules/planning/owners";

const card = (over: Partial<BoardCard>): BoardCard => ({
  key: "k", kind: "activity", title: "Card", detail: null, column: "TODO", workstream: null, owners: [], mine: false,
  critical: false, blocked: false, overdue: false, due: null, day: null, href: "/", count: 1, move: null, assign: null, ...over,
});

describe("which column a card belongs in", () => {
  it("plan activities", () => {
    expect((["NOT_STARTED", "IN_PROGRESS", "BLOCKED", "DONE"] as const).map(activityColumn)).toEqual(["TODO", "IN_PROGRESS", "IN_PROGRESS", "DONE"]);
  });

  it("Day 1 items are done only when resolved, so a ready critical item without evidence is still in progress", () => {
    expect(readinessColumn("UNKNOWN", false)).toBe("TODO");
    expect(readinessColumn("NOT_STARTED", false)).toBe("TODO");
    expect(readinessColumn("BLOCKED", false)).toBe("IN_PROGRESS");
    expect(readinessColumn("READY", false)).toBe("IN_PROGRESS");
    expect(readinessColumn("READY", true)).toBe("DONE");
    expect(readinessColumn("NOT_APPLICABLE", true)).toBe("DONE");
  });

  it("due diligence: an answer to accept comes first, then done, in progress, to do", () => {
    expect(questionsColumn(["OPEN", "OPEN"])).toBe("TODO");
    expect(questionsColumn(["OPEN", "ACCEPTED"])).toBe("IN_PROGRESS");
    expect(questionsColumn(["OPEN", "ACCEPTED", "ANSWERED"])).toBe("NEEDS_APPROVAL");
    expect(questionsColumn(["ACCEPTED", "NOT_APPLICABLE"])).toBe("DONE");
    expect(questionsColumn([])).toBe("TODO");
  });

  it("review requests", () => {
    expect([reviewColumn("OPEN"), reviewColumn("DONE")]).toEqual(["TODO", "DONE"]);
  });
});

describe("due dates", () => {
  const today = new Date("2027-03-10T15:00:00Z");
  it("work due today isn't late until tomorrow", () => {
    expect(isPast(new Date("2027-03-10"), today)).toBe(false);
    expect(isPast(new Date("2027-03-09"), today)).toBe(true);
    expect(isPast(null, today)).toBe(false);
    expect(daysUntil(new Date("2027-03-12"), today)).toBe(2);
  });

  it("uses the earliest date of a question that is still open", () => {
    const s = questionsSummary([
      { status: "ACCEPTED", priority: "CRITICAL", dueDate: new Date("2027-01-01") },
      { status: "ANSWERED", priority: "NORMAL", dueDate: new Date("2027-04-01") },
      { status: "OPEN", priority: "CRITICAL", dueDate: new Date("2027-03-01") },
    ]);
    expect(s).toEqual({ closed: 1, total: 3, waiting: 1, criticalOpen: 1, due: new Date("2027-03-01") });
  });
});

describe("who may move work", () => {
  it("editors move anything; a functional lead only what is assigned to them; nobody else", () => {
    expect(mayMove("INTEGRATION_MANAGER", "me", null)).toBe(true);
    expect(mayMove("PORTFOLIO_DIRECTOR", "me", "other")).toBe(true);
    expect(mayMove("FUNCTIONAL_LEAD", "me", "me")).toBe(true);
    expect(mayMove("FUNCTIONAL_LEAD", "me", "other")).toBe(false);
    expect(mayMove("FUNCTIONAL_LEAD", "me", null)).toBe(false);
    for (const role of ["MA_TEAM", "ACQUIRED_LEADERSHIP", "VIEWER"] as const) expect(mayMove(role, "me", "me")).toBe(false);
  });
});

describe("filters, order and counts", () => {
  const cards = [
    card({ key: "a", title: "A", workstream: "WS01", owners: ["HR lead"], due: new Date("2027-01-02") }),
    card({ key: "b", title: "B", workstream: "WS01", column: "IN_PROGRESS", blocked: true, mine: true }),
    card({ key: "c", title: "C", workstream: "WS02", column: "DONE", critical: true }),
    card({ key: "d", title: "D", kind: "approval", column: "NEEDS_APPROVAL", count: 6, mine: true }),
    card({ key: "e", title: "E", workstream: "WS02", overdue: true }),
  ];
  const keys = (c: BoardCard[]) => c.map((x) => x.key).join("");

  it("filters by workstream, owner, type and mine together", () => {
    expect(keys(filterCards(cards, {}))).toBe("abcde");
    expect(keys(filterCards(cards, { workstream: "WS01" }))).toBe("ab");
    expect(keys(filterCards(cards, { owner: "HR lead" }))).toBe("a");
    expect(keys(filterCards(cards, { kind: "approval" }))).toBe("d");
    expect(keys(filterCards(cards, { workstream: "WS01", mine: true }))).toBe("b");
  });

  it("puts blocked, then overdue, then critical work first, then the earliest date", () => {
    expect(keys(sortCards(cards))).toBe("becad");
  });

  it("counts records behind grouped cards, and ignores finished work as trouble", () => {
    const s = summariseCards(cards);
    expect(s).toMatchObject({ planTotal: 4, planDone: 1, waiting: 6, troubled: 2 });
    expect(keys(s.attention)).toBe("be");
    expect(s.workstreams).toEqual([
      { workstream: "WS01", todo: 1, inProgress: 1, needsApproval: 0, done: 0, troubled: 1 },
      { workstream: "WS02", todo: 1, inProgress: 0, needsApproval: 0, done: 1, troubled: 1 },
    ]);
  });
});

describe("the board's groups", () => {
  it("puts work in the first group that fits", () => {
    expect(groupOf(card({ day: -5 }))).toBe("UP_TO_DAY_1");
    expect(groupOf(card({ day: 0 }))).toBe("UP_TO_DAY_1"); // the completion day is Day 1
    expect(groupOf(card({ day: 1 }))).toBe("DAYS_1_TO_30");
    expect(groupOf(card({ day: 30 }))).toBe("DAYS_1_TO_30");
    expect(groupOf(card({ day: 31 }))).toBe("AFTER_DAY_30");
    expect(groupOf(card({ kind: "review" }))).toBe("NO_DATE");
    expect(groupOf(card({ kind: "dd" }))).toBe("UP_TO_DAY_1");
    expect(groupOf(card({ day: -5, column: "DONE" }))).toBe("DONE");
    expect(groupOf(card({ day: 50, column: "NEEDS_APPROVAL" }))).toBe("DECISIONS");
  });

  it("writes the summary's headline from the counts", () => {
    const facts = { codeName: "Project Brij", paused: null, daysToCompletion: 42, troubled: 2, decisions: 1 };
    expect(dealHeadline(facts)).toEqual({ headline: "Project Brij is 42 days from Day 1, with 2 pieces of work overdue or blocked", next: "One decision is waiting for you." });
    expect(dealHeadline({ ...facts, daysToCompletion: 1, troubled: 0, decisions: 0 })).toEqual({ headline: "Project Brij is 1 day from Day 1, with nothing overdue or blocked", next: "No decision is waiting for you." });
    expect(dealHeadline({ ...facts, daysToCompletion: 0 }).headline).toContain("is on Day 1 today");
    expect(dealHeadline({ ...facts, daysToCompletion: -9 }).headline).toContain("is on Day 10");
    expect(dealHeadline({ ...facts, daysToCompletion: null }).headline).toContain("has no completion date yet");
    expect(dealHeadline({ ...facts, paused: "on hold" }).headline).toBe("Project Brij is on hold");
  });
});
