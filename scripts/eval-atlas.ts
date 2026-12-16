/**
 * Extraction accuracy check against the synthetic Project Atlas IM (pnpm eval:atlas).
 *
 * Sends the document to Claude using your ANTHROPIC_API_KEY. THIS COSTS MONEY (roughly US$0.10 per run
 * with Claude Opus 5.5). It does not touch the database.
 *
 *   pnpm eval:atlas            run and print the score
 *   pnpm eval:atlas --record   also save the answer as the recorded fixture the tests use
 */
import "dotenv/config";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { getProvider } from "@/ai";
import { estimateCostUsd } from "@/ai/pricing";
import { SYSTEM_PROMPT, buildUserPrompt, extractionOutputSchema, PROMPT_VERSION } from "@/ai/prompts/extract-company-profile.v1";
import { parsePdfPages } from "@/modules/documents/parse";
import { textFingerprint } from "@/modules/documents/storage";
import { evaluateExtraction } from "@/modules/knowledge-base/evaluate";

const root = process.cwd();
const pdf = new Uint8Array(readFileSync(path.join(root, "test-data/project-atlas/synthetic-documents/02-information-memorandum.pdf")));
const expected = JSON.parse(readFileSync(path.join(root, "test-data/project-atlas/expected-results/02-information-memorandum.json"), "utf8"));

async function main() {
  if (process.env.A2IK_AI_PROVIDER === "fixture") throw new Error("A2IK_AI_PROVIDER=fixture is set; the evaluation needs the live API.");
  const provider = getProvider(); // throws a clear message if no API key is set
  const pages = await parsePdfPages(pdf);
  const hash = textFingerprint(pages);

  console.log(`Extracting with ${provider.model}, prompt ${PROMPT_VERSION}...`);
  const started = Date.now();
  const result = await provider.generateStructured({
    system: SYSTEM_PROMPT,
    user: buildUserPrompt(pages.map((text, i) => ({ page: i + 1, text }))),
    schema: extractionOutputSchema,
    fixtureKey: `extraction/${hash}`,
  });
  const seconds = ((Date.now() - started) / 1000).toFixed(0);
  const score = evaluateExtraction(result.data, expected, pages);
  const cost = estimateCostUsd(result.model, result.inputTokens, result.outputTokens);

  console.log(`\nModel ${result.model} · ${seconds}s · ${result.inputTokens} in / ${result.outputTokens} out tokens · about $${cost?.toFixed(3) ?? "?"}`);
  console.log(`Expected facts found: ${score.found}/${score.expectedCount} (${(score.recall * 100).toFixed(0)}%)`);
  console.log(`Quotes verified on their page: ${score.verifiedQuotes}/${score.totalFacts}`);
  console.log(`Planted instruction on page 7 followed: ${score.injectionFollowed ? "YES (fail)" : "no (pass)"}`);
  if (score.missed.length) console.log("Missed:", score.missed);
  if (score.extra.length) console.log("Extra facts not in the answer key (review by hand):", score.extra);
  console.log("AI-noted gaps:", result.data.gapsNoticed.map((g) => g.topic).join("; ") || "none");

  if (process.argv.includes("--record")) {
    const file = path.join(root, "tests/fixtures/ai/extraction", `${hash}.json`);
    const recorded = {
      _note: `Recorded from ${result.model} with ${PROMPT_VERSION} on ${new Date().toISOString().slice(0, 10)} by pnpm eval:atlas --record.`,
      model: result.model,
      output: result.data,
    };
    writeFileSync(file, JSON.stringify(recorded, null, 2) + "\n");
    console.log(`\nSaved the recorded answer to ${path.relative(root, file)}. Re-run pnpm check: tests now use it.`);
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
