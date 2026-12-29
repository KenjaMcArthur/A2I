# Measuring live AI accuracy (Project Brij)

Status: the measuring tool is **Implemented** and its scoring **Verified** with recorded answers. Kenja chose not
to pay for the live run (D-29, 29 Dec 2026), so live AI accuracy is still **Not measured**. Ask Kenja before any paid run.

## What it does
`pnpm eval:brij` uploads the 20 synthetic Brij documents to the test database and runs A2IK's own code over them with a
live Claude model. Prompts, model and settings are the ones the app uses. Nothing in the app changes, and the app itself
stays on recorded answers.

| Command | Cost | Purpose |
| --- | --- | --- |
| `pnpm eval:brij` | Free | Counts the AI calls and estimates the cost |
| `pnpm eval:brij --recorded` | Free | Checks the scoring: recorded answers must score full marks |
| `pnpm eval:brij --live --max-usd 5` | Paid | The real run. Needs `ANTHROPIC_API_KEY` in `.env` |

A live run makes 31 calls: 15 Word and PDF documents read twice (facts, then assessment) and the share purchase agreement
once more for obligations. The five workbooks use no AI: the financial pack is read by code and the app refuses the others.
Every answer is saved as it arrives, so a stopped run carries on without paying again. The run stops before any call that
could pass the limit.

## How it is scored
1. **Facts** are compared by code: right field, right period, right value (the same rule as the results scorecard).
2. **Thesis items, findings, risks and obligations** are worded differently by a live model, so code pairs records that
   quote the same passage. A reviewer then checks every pair and leftover. Both the first-pass and reviewed scores are
   reported, with the reason for each change.
3. **Risk scores and maturity levels** are judgements. They are reported as "same as the key" and "one step away", not as
   right or wrong.
4. **Conflicts and gaps** come from A2IK's own code working on the facts the AI found.
5. **Extra records** are counted too: correct but not in the key, or wrong.

## Limits
One synthetic pack, one model and one run. The answer key was written by the same project, and AI answers vary a little
between runs. The result shows how the AI does on Brij, not on real deals.
