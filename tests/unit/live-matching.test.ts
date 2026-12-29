import { describe, expect, it } from "vitest";
import { overlap, pairByPassage, passageScore } from "@/modules/evaluation/live-matching";

const quote = "I expect to leave about nine months after completion. I have told Priya.";
const at = (title: string, section: number, q: string, workstream = "WS05") => ({ title, workstream, evidence: [{ section, quote: q }] });

describe("pairing live AI records with the answer key", () => {
  it("pairs records that rest on the same passage even when the titles differ", () => {
    const r = pairByPassage([at("CTO expects to leave", 3, quote)], [at("Departure of technical founder", 3, "I expect to leave about nine months after completion.")]);
    expect(r.pairs[0].actual?.title).toBe("Departure of technical founder");
    expect(r.extra).toEqual([]);
  });

  it("does not pair records from different sections or different passages, however alike their titles", () => {
    const same = "CTO expects to leave";
    expect(pairByPassage([at(same, 3, quote)], [at(same, 4, quote)]).pairs[0].actual).toBeNull();
    const other = pairByPassage([at(same, 3, quote)], [at(same, 3, "Samira Holt could learn the synchronisation engine")]);
    expect(other.pairs[0].actual).toBeNull();
    expect(other.extra).toHaveLength(1);
  });

  it("uses each proposed record once and lets the title decide between two on one passage", () => {
    const actual = [at("Release cadence is slow", 3, quote), at("CTO will leave", 3, quote)];
    const r = pairByPassage([at("CTO expects to leave", 3, quote), at("Handover needed", 9, quote)], actual);
    expect(r.pairs.map((p) => p.actual?.title ?? null)).toEqual(["CTO will leave", null]);
    expect(r.extra.map((x) => x.title)).toEqual(["Release cadence is slow"]);
  });

  it("measures shared words and contained quotes", () => {
    expect(overlap("customer churn of 7.3%", "churn was 7.3% of customer accounts")).toBe(1);
    expect(passageScore([{ section: 1, quote: "£412,000 a year" }], [{ section: 1, quote: "largest customer at £412,000 a year." }])).toBe(1);
  });
});
