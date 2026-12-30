import { describe, expect, it } from "vitest";
import { handoverNote, roleGaps } from "@/modules/people/gaps";
import { checksApply, EMPLOYMENT_CHECKS } from "@/modules/people/library";
import { mergeRole, nameQuoted, numberQuoted, type KeyRoleValues } from "@/modules/people/roles";

const cto = { critical: true, vacant: false, standIn: null as string | null, leavesAfterMonths: 9 as number | null, handoverMonths: 6 as number | null };

describe("gap check for key roles", () => {
  it("flags a critical role with no stand-in, and says when the handover must start", () => {
    expect(roleGaps(cto)).toEqual(["Nobody is named to stand in."]);
    expect(handoverNote(cto)).toBe("The handover must start within 3 months of completion.");
  });

  it("flags a leaving date that is too early for the handover, even with a stand-in", () => {
    const r = { ...cto, standIn: "Head of cloud engineering", leavesAfterMonths: 1 };
    expect(roleGaps(r)).toEqual(["The holder expects to leave after 1 month, but a handover needs 6 months."]);
    expect(handoverNote(r)).toBeNull();
    expect(roleGaps({ ...r, leavesAfterMonths: 6 })).toEqual([]);
    expect(handoverNote({ ...r, leavesAfterMonths: 6 })).toBe("The handover must start on Day 1.");
  });

  it("doesn't flag a role that isn't critical for having no stand-in", () => {
    expect(roleGaps({ ...cto, critical: false })).toEqual([]);
    expect(roleGaps({ ...cto, vacant: true, leavesAfterMonths: null })).toEqual(["The role is vacant and nobody covers it."]);
  });

  it("says when the leaving date can't be checked", () => {
    expect(handoverNote({ ...cto, handoverMonths: null })).toMatch(/isn't recorded/);
    expect(handoverNote({ ...cto, leavesAfterMonths: null })).toBeNull();
  });
});

describe("checks on quotes", () => {
  it("finds a number written as a figure or a word, and not inside another number", () => {
    expect(numberQuoted(6, ["at least six months"])).toBe(true);
    expect(numberQuoted(6, ["a 6 month handover"])).toBe(true);
    expect(numberQuoted(6, ["16 to 60 months, sixty days"])).toBe(false);
  });

  it("allows a name only where a quote names the person", () => {
    expect(nameQuoted("Owen Hartley", ["Chief Technology Officer Owen Hartley"])).toBe(true);
    expect(nameQuoted("Owen Hartley", ["The CTO"])).toBe(false);
    expect(nameQuoted(null, [])).toBe(true);
  });
});

describe("merging what two documents say about one role", () => {
  const role: KeyRoleValues = { title: "CTO", workstream: "WS08", holderName: "Owen Hartley", vacant: false, critical: false, why: "Leads", noticeMonths: 3, standIn: null, leavesAfterMonths: null, handoverMonths: null, retention: "UNKNOWN" };

  it("fills gaps, keeps what was there and notes a difference once", () => {
    const found = { ...role, critical: true, noticeMonths: 1, leavesAfterMonths: 9, retention: "NONE" as const };
    const merged = mergeRole({ ...role, reviewNote: null }, found, "HR overview");
    expect(merged).toEqual({ critical: true, vacant: false, leavesAfterMonths: 9, retention: "NONE", reviewNote: "HR overview gives a different notice (months): 1." });
    expect(mergeRole({ ...role, reviewNote: merged.reviewNote! }, found, "HR overview").reviewNote).toBe(merged.reviewNote);
  });
});

describe("employment check library", () => {
  it("applies to UK deals only, and every question links to an official page", () => {
    expect([checksApply("GB"), checksApply("US")]).toEqual([true, false]);
    expect(new Set(EMPLOYMENT_CHECKS.map((c) => c.key)).size).toBe(6);
    for (const c of EMPLOYMENT_CHECKS) for (const s of c.sources) expect(s.url).toMatch(/^https:\/\/(www\.acas\.org\.uk|ico\.org\.uk|assets\.publishing\.service\.gov\.uk)\//);
  });
});
