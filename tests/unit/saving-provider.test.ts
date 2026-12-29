import { mkdtempSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { expect, it } from "vitest";
import { z } from "zod";
import type { LlmProvider } from "@/ai";
import { BudgetError, SavingProvider } from "../live-eval/saving-provider";

const schema = z.object({ ok: z.boolean() });
const ask = (user: string) => ({ system: "s", user, schema, fixtureKey: "extraction/abc", maxTokens: 1000 });

/** A pretend model that counts how often it is really called. */
function pretend(fail = false) {
  const state = { calls: 0 };
  const provider = {
    name: "pretend",
    model: "claude-opus-5-5",
    async generateStructured() {
      state.calls++;
      if (fail) throw new Error("cut off");
      return { data: { ok: true }, provider: "pretend", model: "claude-opus-5-5", inputTokens: 1000, outputTokens: 1000 };
    },
  } as unknown as LlmProvider;
  return { state, provider };
}
const dir = () => mkdtempSync(path.join(os.tmpdir(), "a2ik-eval-"));

it("saves each paid answer, reuses it in a later run and counts it once", async () => {
  const folder = dir();
  const { state, provider } = pretend();
  await new SavingProvider(provider, folder, 1).generateStructured(ask("one"));
  const second = new SavingProvider(provider, folder, 1);
  expect((await second.generateStructured(ask("one"))).data).toEqual({ ok: true });
  await second.generateStructured(ask("one"));
  expect(state.calls).toBe(1);
  expect(second.spentUsd).toBeCloseTo(0.024); // 1,000 tokens in at $4 and 1,000 out at $20 per million
  await second.generateStructured(ask("two"));
  expect(state.calls).toBe(2);
});

it("stops before a call that could pass the spending limit, counting failed calls at their worst case", async () => {
  const tight = pretend();
  await expect(new SavingProvider(tight.provider, dir(), 0.01).generateStructured(ask("one"))).rejects.toThrow(BudgetError);
  expect(tight.state.calls).toBe(0);

  const failing = pretend(true);
  const saver = new SavingProvider(failing.provider, dir(), 0.04);
  await expect(saver.generateStructured(ask("one"))).rejects.toThrow("cut off");
  await expect(saver.generateStructured(ask("one"))).rejects.toThrow(BudgetError);
  expect(failing.state.calls).toBe(1);
});
