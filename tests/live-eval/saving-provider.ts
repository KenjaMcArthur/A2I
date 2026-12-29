import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { z } from "zod";
import { estimateCostUsd } from "@/ai/pricing";
import type { LlmProvider, StructuredRequest, StructuredResult } from "@/ai";

export class BudgetError extends Error {}

/** Cautious size guess: about 3 characters per token for English on current Claude models, plus the answer's schema. */
export const guessInputTokens = (request: { system: string; user: string }) => Math.ceil((request.system.length + request.user.length) / 3) + 1500;

/**
 * Wraps the real provider for an accuracy run:
 *  - every paid answer is saved to disk at once, so a run that stops can carry on without paying twice;
 *  - before each call it stops if the worst case for that call could take the total over the spending limit.
 * The request and the answer pass through unchanged, so the app's own code is what is being measured.
 */
export class SavingProvider implements LlmProvider {
  readonly name: string;
  readonly model: string;
  readonly calls: { key: string; model: string; inputTokens: number; outputTokens: number; costUsd: number; reused: boolean; seconds: number }[] = [];
  /** Failed calls don't report their size, so they count at their worst case. */
  private failedUsd = 0;

  constructor(private inner: LlmProvider, private dir: string, private maxUsd: number) {
    this.name = inner.name;
    this.model = inner.model;
    mkdirSync(dir, { recursive: true });
  }

  /** Spent on this answer set so far, including earlier runs whose answers are reused. */
  get spentUsd() {
    return this.calls.reduce((n, c) => n + c.costUsd, 0) + this.failedUsd;
  }

  async generateStructured<S extends z.ZodType>(request: StructuredRequest<S>): Promise<StructuredResult<z.infer<S>>> {
    const fingerprint = createHash("sha256").update(`${this.model}\n${request.system}\n${request.user}`).digest("hex").slice(0, 16);
    const file = path.join(this.dir, `${request.fixtureKey.split("/")[0]}-${fingerprint}.json`);
    const key = path.basename(file, ".json");
    const already = this.calls.some((c) => c.key === key);
    if (existsSync(file)) {
      const saved = JSON.parse(readFileSync(file, "utf8")) as { result: StructuredResult<unknown>; seconds: number };
      if (!already) this.calls.push({ key, ...this.size(saved.result), reused: true, seconds: saved.seconds });
      return { ...saved.result, data: request.schema.parse(saved.result.data) as z.infer<S> };
    }

    const worst = estimateCostUsd(this.model, guessInputTokens(request), request.maxTokens ?? 16000);
    if (worst === null) throw new BudgetError(`No price is known for ${this.model}, so the spending limit can't be enforced.`);
    if (this.spentUsd + worst > this.maxUsd) throw new BudgetError(`Stopped before a call that could pass the US$${this.maxUsd} limit (spent about US$${this.spentUsd.toFixed(2)}).`);

    const started = Date.now();
    let result: StructuredResult<z.infer<S>>;
    try {
      result = await this.inner.generateStructured(request);
    } catch (e) {
      this.failedUsd += worst;
      throw e;
    }
    const seconds = Math.round((Date.now() - started) / 1000);
    writeFileSync(file, JSON.stringify({ savedAt: new Date().toISOString(), requestedModel: this.model, seconds, result }, null, 2) + "\n");
    this.calls.push({ key, ...this.size(result), reused: false, seconds });
    return result;
  }

  private size(r: StructuredResult<unknown>) {
    // An answer from a fallback model has no listed price here: count it at the requested model's price.
    const costUsd = estimateCostUsd(r.model, r.inputTokens, r.outputTokens) ?? estimateCostUsd(this.model, r.inputTokens, r.outputTokens) ?? 0;
    return { model: r.model, inputTokens: r.inputTokens, outputTokens: r.outputTokens, costUsd };
  }
}
