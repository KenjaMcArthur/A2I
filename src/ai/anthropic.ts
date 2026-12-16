import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import type { z } from "zod";
import { AiOutputError, type LlmProvider, type StructuredRequest, type StructuredResult } from "./types";

/**
 * Claude implementation of the AI provider.
 *
 * - Structured outputs: Claude's answer is constrained to our Zod schema and parsed by the SDK.
 * - Server-side fallback ("fallbacks: default"): if Claude's safety checks decline a request, the API
 *   retries it on Anthropic's recommended fallback model inside the same call. Unlikely with synthetic
 *   business documents, but it means a rare decline doesn't fail the run.
 */
export class AnthropicProvider implements LlmProvider {
  readonly name = "anthropic";
  private client: Anthropic;

  constructor(readonly model: string) {
    this.client = new Anthropic(); // reads ANTHROPIC_API_KEY from the environment
  }

  async generateStructured<S extends z.ZodType>(request: StructuredRequest<S>): Promise<StructuredResult<z.infer<S>>> {
    const response = await this.client.beta.messages.parse({
      model: this.model,
      max_tokens: request.maxTokens ?? 16000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "medium", format: betaZodOutputFormat(request.schema) },
      system: request.system,
      messages: [{ role: "user", content: request.user }],
    });

    if (response.stop_reason === "refusal") {
      throw new AiOutputError("Claude declined to process this document.");
    }
    if (response.stop_reason === "max_tokens") {
      throw new AiOutputError("Claude's answer was cut off before it finished (output limit reached).");
    }
    if (response.parsed_output == null) {
      throw new AiOutputError("Claude's answer did not match the expected structure.");
    }
    return {
      data: response.parsed_output as z.infer<S>,
      provider: this.name,
      model: response.model,
      inputTokens: response.usage.input_tokens,
      outputTokens: response.usage.output_tokens,
    };
  }
}
