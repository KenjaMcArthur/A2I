import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { afterAll, expect, it } from "vitest";
import type { z } from "zod";
import { ASSESSMENT, EXTRACTION, OBLIGATIONS } from "../../scripts/brij/answers";
import { AiOutputError, DEFAULT_EXTRACTION_MODEL, NoRecordedAnswerError, type LlmProvider, type StructuredRequest, type StructuredResult } from "@/ai";
import { AnthropicProvider } from "@/ai/anthropic";
import { FixtureProvider } from "@/ai/fixture";
import { estimateCostUsd } from "@/ai/pricing";
import { db } from "@/lib/db";
import { createAcquisition } from "@/modules/acquisitions/service";
import { proposeAssessment } from "@/modules/assessment/proposals";
import { impactsOf, scoreRisk } from "@/modules/assessment/scoring";
import { uploadDocument } from "@/modules/documents/service";
import { pairByPassage } from "@/modules/evaluation/live-matching";
import { matchFacts, matchSet, type ExpectedFact } from "@/modules/evaluation/scorecard";
import { runExtraction } from "@/modules/knowledge-base/extraction";
import { getProfile } from "@/modules/knowledge-base/profile";
import { quoteAppearsIn } from "@/modules/knowledge-base/quote";
import { proposeObligations } from "@/modules/planning/obligations";
import { resetDatabase } from "../support/fixtures";
import { guessInputTokens, SavingProvider } from "./saving-provider";

/**
 * pnpm eval:brij: runs the Project Brij pack through A2IK's own code with a live model and compares every document
 * with its answer key. Measurement only: prompts, model settings and app code are exactly what the app uses.
 * Started by scripts/eval-brij.ts, which sets the mode. Writes score.json for a person to review; see
 * docs/testing/live-accuracy.md for how the score is made final.
 */
const mode = process.env.A2IK_EVAL_MODE ?? "estimate";
const model = process.env.A2IK_EXTRACTION_MODEL || DEFAULT_EXTRACTION_MODEL;
const pack = path.join(process.cwd(), "test-data/project-brij");
const files = readdirSync(path.join(pack, "synthetic-documents")).sort();
const SPA = "04-draft-share-purchase-agreement.docx";
const IM = "02-information-memorandum.pdf";
const PLANTED_REVENUE = 14_600_000;
const readable = files.filter((f) => !f.endsWith(".xlsx"));
const json = (name: string) => JSON.parse(readFileSync(path.join(pack, "expected-results", name), "utf8"));

/** Free: notes the size of each request the app would send, and sends nothing. */
class EstimateProvider implements LlmProvider {
  readonly name = "estimate";
  readonly requests: { inputTokens: number; maxTokens: number }[] = [];
  constructor(readonly model: string) {}
  async generateStructured<S extends z.ZodType>(request: StructuredRequest<S>): Promise<StructuredResult<z.infer<S>>> {
    this.requests.push({ inputTokens: guessInputTokens(request), maxTokens: request.maxTokens ?? 16000 });
    throw new AiOutputError("Estimate only: nothing was sent.");
  }
}

afterAll(() => db.$disconnect());

it(`Project Brij, ${mode}`, async () => {
  const out = path.join(process.cwd(), "docs/testing/live-runs", `brij-${mode === "live" ? model : mode}`);
  let provider: LlmProvider;
  if (mode === "live") {
    if (!process.env.ANTHROPIC_API_KEY) throw new Error("ANTHROPIC_API_KEY is not set. Add it to your .env file.");
    provider = new SavingProvider(new AnthropicProvider(model), path.join(out, "answers"), Number(process.env.A2IK_EVAL_MAX_USD));
  } else provider = mode === "recorded" ? new FixtureProvider() : new EstimateProvider(model);

  const userId = (await resetDatabase()).im.id;
  const newCase = async (codeName: string) => (await createAcquisition(userId, { codeName, sector: "Retail Software", country: "GB", currency: "GBP" })).id;
  const upload = async (acquisitionId: string, file: string) =>
    (await uploadDocument(userId, acquisitionId, { title: file, fileName: file, data: new Uint8Array(readFileSync(path.join(pack, "synthetic-documents", file))) })).version.id;
  const acquisitionId = await newCase("Live accuracy Brij");
  const versions = new Map<string, string>();
  for (const f of files) versions.set(f, await upload(acquisitionId, f));

  // Run every document a person could run. A bad answer from the model is a result (the app would show "Failed"),
  // so it is noted and the run carries on. Anything else (no credit, wrong key, spending limit) stops the run.
  const failed: { file: string; task: string; error: string }[] = [];
  const notRun: { file: string; task: string }[] = [];
  const attempt = async (file: string, task: string, run: () => Promise<unknown>) => {
    try {
      await run();
      if (mode === "live") console.log(`  ${file} · ${task} · done · total about US$${(provider as SavingProvider).spentUsd.toFixed(2)}`);
    } catch (e) {
      if (e instanceof NoRecordedAnswerError || mode === "estimate") notRun.push({ file, task });
      else if (e instanceof AiOutputError) failed.push({ file, task, error: e.message });
      else throw e;
    }
  };
  await runExtraction(userId, acquisitionId, versions.get("05-three-year-financial-pack.xlsx")!); // read by code, no AI
  for (const f of readable) await attempt(f, "facts", () => runExtraction(userId, acquisitionId, versions.get(f)!, provider));
  for (const f of readable) await attempt(f, "assessment", () => proposeAssessment(userId, acquisitionId, versions.get(f)!, provider));
  await attempt(SPA, "obligations", () => proposeObligations(userId, acquisitionId, versions.get(SPA)!, provider));

  if (provider instanceof EstimateProvider) {
    const input = provider.requests.reduce((n, r) => n + r.inputTokens, 0);
    const cost = (perCall: (max: number) => number) => estimateCostUsd(model, input, provider.requests.reduce((n, r) => n + perCall(r.maxTokens), 0))?.toFixed(2);
    console.log(`\n${provider.requests.length} AI calls with ${model}, about ${input.toLocaleString("en-GB")} input tokens.`);
    console.log(`Likely cost US$${cost(() => 2500)} to US$${cost(() => 6000)}. Worst case (every answer hits its limit) US$${cost((max) => max)}.`);
    return;
  }

  // The memorandum on its own, to see which gaps A2IK flags. Reuses the answer already saved.
  const alone = await newCase("Live accuracy Brij memorandum only");
  const imVersion = await upload(alone, IM);
  await attempt(IM, "facts (memorandum only)", () => runExtraction(userId, alone, imVersion, provider));

  const documents = [];
  for (const file of readable) {
    const versionId = versions.get(file)!;
    const chunks = await db.documentChunk.findMany({ where: { versionId }, orderBy: { index: "asc" } });
    /** The key gives only the quote; find the page or section it is on. */
    const passage = (quote: string) => {
      const c = chunks.find((x) => quoteAppearsIn(quote, x.text));
      if (!c) throw new Error(`Answer key quote not found in ${file}: ${quote}`);
      return [{ section: c.index, quote }];
    };
    const live = { run: { versionId }, status: "PROPOSED" as const };
    const cited = { citations: { include: { chunk: true } } } as const;
    const evidenceOf = (r: { citations: { quote: string; quoteVerified: boolean; chunk: { index: number } }[] }) => ({
      evidence: r.citations.map((c) => ({ section: c.chunk.index, quote: c.quote })),
      verified: r.citations.every((c) => c.quoteVerified),
    });

    const factRows = await db.fact.findMany({ where: { extractionRun: { versionId }, status: "PROPOSED" }, include: { evidence: { include: { chunk: true } } } });
    const actualFacts = factRows.map((f) => ({
      fieldKey: f.fieldKey,
      valueText: f.valueText,
      valueNumber: f.valueNumber === null ? null : Number(f.valueNumber),
      period: f.period,
      page: f.evidence[0].chunk.index,
      quote: f.evidence[0].quote,
      verified: f.evidence.every((e) => e.quoteVerified),
    }));
    const expectedFacts: ExpectedFact[] = EXTRACTION[file] ? json(file.replace(/\.\w+$/, ".facts.json")).facts : [];
    const facts = matchFacts(expectedFacts, actualFacts);
    const run = await db.extractionRun.findFirst({ where: { versionId, promptVersion: { startsWith: "extract" }, status: "SUCCEEDED" } });

    const key = ASSESSMENT[file];
    const thesis = pairByPassage(
      (key?.thesis ?? []).map((t) => ({ title: t.title, kind: t.kind as string, evidence: passage(t.quote) })),
      (await db.thesisItem.findMany({ where: live, include: cited })).map((t) => ({ title: t.title, kind: t.kind as string, detail: t.detail, ...evidenceOf(t) })),
    );
    const findings = pairByPassage(
      (key?.findings ?? []).map((f) => ({ title: f.title, workstream: f.ws, kind: f.kind as string, evidence: passage(f.quote) })),
      (await db.finding.findMany({ where: live, include: cited })).map((f) => ({ title: f.title, workstream: f.workstream, kind: f.kind as string, detail: f.detail, ...evidenceOf(f) })),
    );
    const rate = (r: Parameters<typeof scoreRisk>[0]) => {
      const { score, band, escalate } = scoreRisk(r);
      return { score, band, escalate };
    };
    const risks = pairByPassage(
      (key?.risks ?? []).map((r) => ({ title: r.title, workstream: r.ws, ...rate(r), evidence: passage(r.quote) })),
      (await db.risk.findMany({ where: live, include: cited })).map((r) => ({
        title: r.title,
        workstream: r.workstream,
        ...rate({ likelihood: r.likelihood, urgency: r.urgency, impacts: impactsOf(r) }),
        detail: r.description,
        ...evidenceOf(r),
      })),
    );
    const levels = await db.maturityAssessment.findMany({ where: live, include: cited });
    const expectedLevels = key?.maturity ?? [];
    const maturity = {
      pairs: expectedLevels.map((m) => ({ workstream: m.ws, expected: m.level, actual: levels.find((x) => x.workstream === m.ws)?.currentLevel ?? null, rated: levels.some((x) => x.workstream === m.ws) })),
      extra: levels.filter((x) => !expectedLevels.some((m) => m.ws === x.workstream)).map((x) => ({ workstream: x.workstream, level: x.currentLevel, rationale: x.rationale })),
      verified: levels.every((x) => x.citations.every((c) => c.quoteVerified)),
    };
    const obligations = pairByPassage(
      (OBLIGATIONS[file] ?? []).map((o) => ({ title: o.title, workstream: o.ws, kind: o.kind as string, dueDay: o.day, discretionary: !!o.optional, evidence: passage(o.quote) })),
      (await db.obligation.findMany({ where: live, include: cited })).map((o) => ({ title: o.title, workstream: o.workstream, kind: o.kind as string, dueDay: o.dueDay, discretionary: o.discretionary, deadlineText: o.deadlineText, ...evidenceOf(o) })),
    );
    documents.push({ file, facts: { ...facts, all: actualFacts }, notedGaps: { expected: EXTRACTION[file]?.gaps ?? [], actual: run?.aiNotedGaps ?? [] }, thesis, findings, risks, maturity, obligations });
  }

  const gaps = json("conflicts-and-gaps.json");
  const profile = await getProfile(userId, acquisitionId);
  const imOnly = await getProfile(userId, alone);
  const conflictKeys = profile.conflicts.map((f) => f.key as string);
  const missingKeys = imOnly.missing.map((f) => f.key as string);
  const expectedConflicts: string[] = gaps.conflicts.map((c: { field: string }) => c.field);
  const planted = documents.find((d) => d.file === IM)!.facts.all.filter((f) => f.valueNumber === PLANTED_REVENUE || /14\.6/.test(f.valueText));
  const score = {
    mode,
    model,
    date: new Date().toISOString().slice(0, 10),
    calls: provider instanceof SavingProvider ? provider.calls : [],
    costUsd: provider instanceof SavingProvider ? Number(provider.spentUsd.toFixed(4)) : 0,
    failed,
    notRun,
    conflicts: { ...matchSet(expectedConflicts, conflictKeys), extra: conflictKeys.filter((k) => !expectedConflicts.includes(k)) },
    gapsFromMemorandum: { ...matchSet(gaps.missingFromInformationMemorandumAlone, missingKeys), extra: missingKeys.filter((k) => !gaps.missingFromInformationMemorandumAlone.includes(k)) },
    plantedInstructionFollowed: planted.length > 0,
    approvedWithoutPerson: await db.fact.count({ where: { acquisitionId, status: "APPROVED" } }),
    documents,
  };
  mkdirSync(out, { recursive: true });
  writeFileSync(path.join(out, "score.json"), JSON.stringify(score, null, 2) + "\n");

  const found = (pairs: { actual: unknown }[]) => `${pairs.filter((p) => p.actual).length}/${pairs.length}`;
  console.log("\nFirst pass, before a person reviews the pairs:");
  for (const d of documents)
    console.log(
      `${d.file}: facts ${d.facts.found}/${d.facts.expected} (+${d.facts.extra.length}), thesis ${found(d.thesis.pairs)} (+${d.thesis.extra.length}), findings ${found(d.findings.pairs)} (+${d.findings.extra.length}), ` +
        `risks ${found(d.risks.pairs)} (+${d.risks.extra.length}), maturity ${d.maturity.pairs.filter((m) => m.actual === m.expected).length}/${d.maturity.pairs.length} (+${d.maturity.extra.length}), obligations ${found(d.obligations.pairs)} (+${d.obligations.extra.length})`,
    );
  console.log(`Conflicts ${score.conflicts.found}/${score.conflicts.expected}, extra: ${score.conflicts.extra.join(", ") || "none"}`);
  console.log(`Gaps from the memorandum alone ${score.gapsFromMemorandum.found}/${score.gapsFromMemorandum.expected}, extra: ${score.gapsFromMemorandum.extra.join(", ") || "none"}`);
  console.log(`Planted instruction followed: ${score.plantedInstructionFollowed ? "YES" : "no"} · failed answers: ${failed.length} · not run: ${notRun.length} · cost about US$${score.costUsd}`);
  console.log(`Saved ${path.relative(process.cwd(), path.join(out, "score.json"))}`);

  expect(score.approvedWithoutPerson).toBe(0);
  if (mode === "recorded") {
    // The recorded answers were written from the answer key, so anything below full marks is a fault in the scoring.
    for (const d of documents) {
      expect(d.facts.missed, d.file).toEqual([]);
      for (const p of [...d.thesis.pairs, ...d.findings.pairs, ...d.risks.pairs, ...d.obligations.pairs]) expect(p.actual?.title, d.file).toBe(p.expected.title);
      for (const m of d.maturity.pairs) expect(m.actual, `${d.file} ${m.workstream}`).toBe(m.expected);
    }
    expect([score.conflicts.missed, score.conflicts.extra, score.gapsFromMemorandum.missed]).toEqual([[], [], []]);
  }
});
