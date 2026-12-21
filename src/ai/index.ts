import { AnthropicProvider } from "./anthropic";
import { FixtureProvider } from "./fixture";
import { AiNotConfiguredError, type LlmProvider } from "./types";

export * from "./types";

/** Default extraction model (decision D-11 is still open; this is the starting choice to measure). */
export const DEFAULT_EXTRACTION_MODEL = "claude-opus-5-5";

/**
 * Choose the AI provider from settings in .env:
 *   A2IK_AI_PROVIDER=fixture  -> recorded responses (tests)
 *   otherwise                 -> Claude, which needs ANTHROPIC_API_KEY
 */
export function getProvider(): LlmProvider {
  if (process.env.A2IK_AI_PROVIDER === "fixture") return new FixtureProvider();
  if (!process.env.ANTHROPIC_API_KEY) throw new AiNotConfiguredError();
  return new AnthropicProvider(process.env.A2IK_EXTRACTION_MODEL || DEFAULT_EXTRACTION_MODEL);
}
