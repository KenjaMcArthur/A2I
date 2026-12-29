/**
 * Live AI accuracy on Project Brij (pnpm eval:brij). See docs/testing/live-accuracy.md.
 *
 *   pnpm eval:brij                      free: shows how many AI calls a run makes and what it could cost
 *   pnpm eval:brij --recorded           free: runs the scoring on the recorded answers, to check the scoring itself
 *   pnpm eval:brij --live --max-usd 5   PAID: sends the documents to Claude with your ANTHROPIC_API_KEY
 */
import { spawnSync } from "node:child_process";

const args = process.argv.slice(2);
const mode = args.includes("--live") ? "live" : args.includes("--recorded") ? "recorded" : "estimate";
const at = args.indexOf("--max-usd");
const maxUsd = at >= 0 ? Number(args[at + 1]) : NaN;
if (mode === "live" && !(maxUsd > 0)) {
  console.error("A live run costs money. Give a spending limit, for example: pnpm eval:brij --live --max-usd 5");
  process.exit(1);
}
const run = spawnSync("pnpm exec vitest run --config vitest.live.config.ts", {
  stdio: "inherit",
  shell: true,
  env: { ...process.env, A2IK_EVAL_MODE: mode, A2IK_EVAL_MAX_USD: String(maxUsd) },
});
process.exit(run.status ?? 1);
