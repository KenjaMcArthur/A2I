import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import type { z } from "zod";
import { AiOutputError, type LlmProvider, type StructuredRequest, type StructuredResult } from "./types";

/**
 * Replays a recorded AI answer from tests/fixtures/ai/<fixtureKey>.json (decision D-08).
 * Used by automated tests so they are free, fast and give the same result every time.
 * The recorded answer is still validated against the schema, exactly like a live one.
 */
export class FixtureProvider implements LlmProvider {
  readonly name = "fixture";
  readonly model = "recorded-fixture";

  constructor(private dir = path.join(process.cwd(), "tests", "fixtures", "ai")) {}

  async generateStructured<S extends z.ZodType>(request: StructuredRequest<S>): Promise<StructuredResult<z.infer<S>>> {
    const file = path.join(this.dir, `${request.fixtureKey}.json`);
    if (!existsSync(file)) throw new AiOutputError("No recorded AI answer exists for this document. In recorded-answers mode only the synthetic Atlas IM can be extracted.");
    const recorded = JSON.parse(readFileSync(file, "utf8")) as { model?: string; output: unknown };
    const parsed = request.schema.safeParse(recorded.output);
    if (!parsed.success) throw new AiOutputError("Recorded AI response does not match the expected structure.");
    return { data: parsed.data, provider: this.name, model: recorded.model ?? this.model, inputTokens: 0, outputTokens: 0 };
  }
}
