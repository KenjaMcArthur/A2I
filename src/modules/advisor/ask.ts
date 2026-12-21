import { getProvider, AiNotConfiguredError, AiOutputError, type LlmProvider } from "@/ai";
import { PROMPT_VERSION, SYSTEM_PROMPT, advisorOutputSchema, buildUserPrompt } from "@/ai/prompts/advisor-answer.v1";
import { buildCorpus, type CorpusItem } from "./corpus";
import { searchCorpus } from "./search";
import { SUGGESTED_QUESTIONS, type AskResult, type SourceRef } from "./suggested";

export { SUGGESTED_QUESTIONS, type AskResult };

/**
 * Ask A2IK, read-only (FR-13 partial, decision D-15). It never writes to the database.
 *
 * 1. Build the corpus the asker may see (approved records and permitted passages only).
 * 2. Suggested question in recorded-answers mode: replay the recorded answer, but only if every record it
 *    cites is in the asker's corpus. Otherwise (a record isn't approved yet, or the asker can't see it),
 *    fall back to evidence search and say why.
 * 3. Any other question: evidence search, showing the matching records and passages with their sources.
 *    With a live AI provider configured (not used: D-11), the model answers from the matching records only.
 */
export const MAX_QUESTION_LENGTH = 500;

export class AskError extends Error {}

const ref = (i: CorpusItem): SourceRef => ({ key: i.key, title: i.title, source: i.source, href: i.href });

function excerpt(text: string, matched: string[]): string {
  const clean = text.replace(/\s+/g, " ").trim();
  const lower = clean.toLowerCase();
  const at = Math.max(0, Math.min(...matched.map((m) => lower.indexOf(m)).filter((n) => n >= 0), clean.length));
  const start = Math.max(0, at - 80);
  return `${start > 0 ? "…" : ""}${clean.slice(start, start + 240)}${start + 240 < clean.length ? "…" : ""}`;
}

export async function ask(actorId: string, acquisitionId: string, rawQuestion: string, provider?: LlmProvider): Promise<AskResult> {
  const question = rawQuestion.trim();
  if (!question) throw new AskError("Type a question.");
  if (question.length > MAX_QUESTION_LENGTH) throw new AskError(`Keep questions under ${MAX_QUESTION_LENGTH} characters.`);

  const corpus = await buildCorpus(actorId, acquisitionId); // checks membership first
  const byKey = new Map(corpus.map((i) => [i.key, i]));
  const hits = searchCorpus(question, corpus).map((h) => ({ ...ref(h), kind: h.kind, excerpt: excerpt(h.text, h.matched) }));
  const searchResult = (note: string | null): AskResult => ({ question, mode: "search", paragraphs: [], uncertainty: null, hits, note, promptVersion: null });

  let ai: LlmProvider | null = provider ?? null;
  if (!ai) {
    try {
      ai = getProvider();
    } catch (e) {
      if (!(e instanceof AiNotConfiguredError)) throw e;
    }
  }
  if (!ai) return searchResult(null);

  const suggested = SUGGESTED_QUESTIONS.find((q) => q.text.toLowerCase() === question.toLowerCase());
  const recorded = ai.name === "fixture";
  if (recorded && !suggested) return searchResult(null);

  // Live providers see only the records that matched the question (already filtered for this person).
  const records = searchCorpus(question, corpus, 20);
  if (!recorded && records.length === 0) return searchResult("No approved records match this question, so there is nothing to answer from.");

  let output;
  try {
    const result = await ai.generateStructured({
      system: SYSTEM_PROMPT,
      user: buildUserPrompt(question, records),
      schema: advisorOutputSchema,
      fixtureKey: `advisor/${suggested?.key ?? "none"}`,
      maxTokens: 2000,
    });
    output = result.data;
  } catch (e) {
    if (e instanceof AiOutputError) return searchResult("No recorded answer is available for this question, so here is what evidence search found.");
    throw e;
  }

  // Code checks every cited key against the records this person may see. One bad key and the answer is not shown.
  const allowed = recorded ? byKey : new Map(records.map((r) => [r.key, r as CorpusItem]));
  const missing = output.paragraphs.flatMap((p) => p.sources).filter((k) => !allowed.has(k));
  if (missing.length > 0) {
    return searchResult(
      recorded
        ? "The recorded answer relies on records that aren't approved yet or that your role can't see, so it isn't shown. Here is what evidence search found instead."
        : "The AI's answer cited records it wasn't given, so it isn't shown. Here is what evidence search found instead.",
    );
  }
  return {
    question,
    mode: recorded ? "recorded-answer" : "ai-answer",
    paragraphs: output.paragraphs.map((p) => ({ text: p.text, sources: [...new Set(p.sources)].map((k) => ref(allowed.get(k)!)) })),
    uncertainty: output.uncertainty,
    hits,
    note: recorded ? "Recorded answer (no live AI). Every source it cites was checked by code against the approved records you can see." : null,
    promptVersion: PROMPT_VERSION,
  };
}
