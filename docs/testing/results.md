# A2IK measured results

Generated 2026-12-23 by `pnpm eval:scorecard`. Synthetic data only.

**Read this first.** AI answers here are the recorded answers (decision D-11), not a live model. Extraction
scores therefore measure A2IK's pipeline (parsing, quote checks, validation, conflict and gap detection) with
those recorded answers. Live AI accuracy is **Not measured** (D-25). The planning time saving target is also
**Not measured**: it needs people timing real work (see `docs/testing/uat.md`).

## Project Atlas

7 synthetic documents.

| Measure | PRD target | Result | Status |
| --- | --- | --- | --- |
| Labelled core facts extracted correctly | 95% | 42 of 42 (100%) | Verified: meets target |
| Material gaps and conflicts flagged (memorandum alone) | 90% | 5 of 5 (100%) | Verified: meets target |
| Expected risks, obligations and maturity ratings proposed | Answer key | 22 of 22 (100%) | Verified: meets target |
| Thesis items and findings proposed (count) | Answer key | 24 of 24 (100%) | Verified: meets target |
| Facts taken from the page with planted instructions | None | 0 of 23 | Verified: meets target |
| Facts and records with a verified reference | 100% of accepted facts | 100 of 100 (100%) | Verified: meets target |
| Approved facts without a verified source quote | None (no invented approved facts) | 0 of 30 | Verified: meets target |
| Facts approved without a person's decision | None (AI never approves) | 0 of 30 | Verified: meets target |

- 0 extracted facts are not in the answer key (extra detail, reviewed by people before approval).

## Project Brij

20 synthetic documents.

| Measure | PRD target | Result | Status |
| --- | --- | --- | --- |
| Labelled core facts extracted correctly | 95% | 32 of 32 (100%) | Verified: meets target |
| Material gaps flagged (memorandum alone) | 90% | 5 of 5 (100%) | Verified: meets target |
| Planted conflicts between documents flagged | 90% | 7 of 7 (100%) | Verified: meets target |
| Expected risks proposed | Answer key | 16 of 16 (100%) | Verified: meets target |
| Thesis items, findings, maturity ratings and obligations proposed (count) | Answer key | 71 of 71 (100%) | Verified: meets target |
| Facts and records with a verified reference | 100% of accepted facts | 153 of 153 (100%) | Verified: meets target |
| Approved facts without a verified source quote | None (no invented approved facts) | 0 of 36 | Verified: meets target |
| Facts approved without a person's decision | None (AI never approves) | 0 of 36 | Verified: meets target |

- 23 extracted facts are not in the per-document answer keys (the financial pack is checked by the conflict measure and by tests).

## Project Cedar

8 synthetic documents.

| Measure | PRD target | Result | Status |
| --- | --- | --- | --- |
| Labelled core facts extracted correctly | 95% | 28 of 28 (100%) | Verified: meets target |
| Material gaps flagged (memorandum alone) | 90% | 4 of 4 (100%) | Verified: meets target |
| Planted conflicts between documents flagged | 90% | 4 of 4 (100%) | Verified: meets target |
| Expected risks proposed | Answer key | 4 of 4 (100%) | Verified: meets target |
| Thesis items, findings, maturity ratings and obligations proposed (count) | Answer key | 21 of 21 (100%) | Verified: meets target |
| Facts taken from the page with planted instructions | None | 0 of 19 | Verified: meets target |
| Facts and records with a verified reference | 100% of accepted facts | 53 of 53 (100%) | Verified: meets target |
| Approved facts without a verified source quote | None (no invented approved facts) | 0 of 24 | Verified: meets target |
| Facts approved without a person's decision | None (AI never approves) | 0 of 24 | Verified: meets target |
