import type { z } from "zod";

/**
 * The only way A2IK talks to an AI model (decision D-03).
 * Keeping this interface small means Claude can be swapped for another provider by writing one new file.
 */
export interface StructuredRequest<S extends z.ZodType> {
  /** Instructions for the model. */
  system: string;
  /** The task, including the document text (clearly marked as data). */
  user: string;
  /** The shape the answer must have. The provider must return data that passes this schema. */
  schema: S;
  /** Identifies the input, so the fixture provider can find a recorded answer in tests. */
  fixtureKey: string;
  maxTokens?: number;
}

export interface StructuredResult<T> {
  data: T;
  provider: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
}

export interface LlmProvider {
  readonly name: string;
  readonly model: string;
  generateStructured<S extends z.ZodType>(request: StructuredRequest<S>): Promise<StructuredResult<z.infer<S>>>;
}

/** The model declined or failed to produce valid output. Shown to the user as a failed run, never as data. */
export class AiOutputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AiOutputError";
  }
}

export const NO_RECORDED_ANSWER =
  "No recorded AI answer exists for this document, so it can't be read without a paid AI service. Only the synthetic case documents (Atlas, Brij and Cedar) that have a recorded answer can be read.";

/** True when a run failed only because recorded-answers mode has nothing saved for the document. */
export function isNoRecordedAnswer(error: string | null | undefined): boolean {
  return !!error && error.startsWith("No recorded AI answer exists");
}

/** Recorded-answers mode (D-11) has no saved answer for this text. Not a model failure, so it's shown as it is. */
export class NoRecordedAnswerError extends AiOutputError {
  constructor() {
    super(NO_RECORDED_ANSWER);
    this.name = "NoRecordedAnswerError";
  }
}

export class AiNotConfiguredError extends Error {
  constructor() {
    super("No Claude API key is set. Add ANTHROPIC_API_KEY to your .env file (see README), then restart the app.");
    this.name = "AiNotConfiguredError";
  }
}
