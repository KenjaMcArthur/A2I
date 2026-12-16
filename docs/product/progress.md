# Progress tracker

Labels: **Proposed** (planned, not built) · **Implemented** (code exists) · **Verified** (implemented and tested).

| Milestone | Goal | Status |
| --- | --- | --- |
| M0 Foundation | A running, empty, well-structured app | Verified (development container and Kenja's PC) |
| M1 Document to profile | One document becomes approved, sourced facts | Verified with a recorded AI answer (container and Kenja's PC). Real AI accuracy unmeasured: no paid API use (Kenja, 16 Dec 2026) |
| M2 Finance and first slides | Deterministic numbers and a three-slide deck | Proposed |
| M3 Assessment and advisor | DD, risk, maturity, read-only Ask A2IK | Proposed |
| M4 Integration plan | Mandate, TOM, Day 1, 100-day plan | Proposed |
| M5 Growth and economics | Six-month plan, scenarios, returns | Proposed |
| M6 Collaboration and governance | Multi-person review | Proposed |
| M7 Presentation Studio | Full executive deck and exports | Proposed |
| M8 Hardening | Measured results against PRD targets | Proposed |

## Milestone 1 report

**Objective.** One synthetic document becomes human-approved, sourced facts that populate the Project Atlas
company profile, with missing information and conflicts identified by code.

**Implementation plan followed.** Synthetic IM and answer key → field catalogue → schema v2 → upload and
parsing → AI extraction with quote verification → review screen → profile card → tests → docs.

**What was built**

| Capability | Status | Evidence |
| --- | --- | --- |
| Synthetic Atlas IM (8 pages) with a planted instruction (p7) and a headcount conflict (p2 vs p6), plus expected results | Verified | text extraction checked; used by all M1 tests |
| Field catalogue: 25 fields, 21 required, versioned JSON | Verified | unit tests |
| Upload: PDF only, 20 MB, duplicates and image-only PDFs refused, one chunk per page, audit event | Verified | integration tests, e2e step 2 |
| Extraction through the provider interface, structured output, prompt and catalogue versions, tokens and cost recorded | Verified with recorded answer; live Claude call **Implemented, not yet run** | integration tests; needs API key |
| Quote verification: unknown fields/pages dropped, quotes not on the page flagged and blocked from approval | Verified | unit and integration tests |
| Review: approve; edit with reason; reject with reason; ReviewDecision + audit; supersede older approvals | Verified | integration tests, e2e step 5 |
| Missing information (required fields with no fact) and conflicts (same field and period, different values), by code | Verified | integration test matches the answer key exactly |
| Company profile on Acquisition Overview from approved facts only, linked to the source page with the quote highlighted | Verified | e2e step 6 |
| Planted instruction ignored | Verified for the recorded answer only; live behaviour to be measured by `pnpm eval:atlas` | unit, integration and e2e checks |
| Read-only members and outsiders cannot upload, extract or review; other acquisitions' facts unreachable | Verified | integration tests |
| `pnpm eval:atlas` accuracy script (live API) | Implemented, not yet run | needs API key |

**Files.** Schema and migration `prisma/migrations/*_documents_and_facts`; `library/profile-fields/`;
`test-data/project-atlas/`; `scripts/generate-atlas-im.ts`, `scripts/eval-atlas.ts`; `src/ai/*`;
`src/modules/documents/*`, `src/modules/knowledge-base/*`, `src/modules/profile-fields/*`;
pages under `src/app/acquisitions/[id]/documents/` and `company-profile-card.tsx`; tests in `tests/unit`,
`tests/integration/document-to-profile.test.ts`, `tests/e2e/milestone-1.spec.ts`, `tests/fixtures/ai/`.

**Technical explanation.** See `docs/architecture/overview.md` (milestone 1 section). In short: Claude proposes
facts with a page number and exact quote; ordinary code checks the quote is really on that page; only a person
can approve; the profile shows approved facts only.

**Dependencies added.** `@anthropic-ai/sdk` (official Claude SDK), `unpdf` (PDF text per page, no native
build), `pdf-lib` (dev only, generates the synthetic PDF).

**Run.** `pnpm install`, `pnpm db:migrate` (or `pnpm setup` on a fresh machine), add `ANTHROPIC_API_KEY` to
`.env`, `pnpm dev`. Accuracy: `pnpm eval:atlas` (costs about US$0.10).

**Tests performed** (16 Dec 2026, development container, Node 22, PostgreSQL 16): lint and type check clean;
39 unit and integration tests passed; 2 end-to-end browser tests passed; production build succeeded with no warnings.
Also verified 16 Dec 2026 on Kenja's PC (Windows 11, Node 26.15, PostgreSQL 18): migration applied,
`pnpm check` 39/39, `pnpm test:e2e` 2/2.
The AI answer in tests is a hand-written stand-in for a recording, built from the answer key. It proves the
pipeline, not Claude's accuracy.

**Acceptance criteria**

| Criterion | Status |
| --- | --- |
| Create Project Atlas | Verified |
| Upload a synthetic document | Verified |
| Process it with the Claude API | Implemented, never run: Kenja chose not to pay for API use. Real AI accuracy is unmeasured |
| Extract structured information | Verified (recorded answer) |
| Show source references | Verified |
| Identify missing information | Verified |
| Review and approve | Verified |
| Populate the profile from approved facts | Verified |

**Known limitations.** PDF only (no Word, Excel or OCR). Extraction runs while you wait (about a minute; D-10).
One version per document (re-upload of a changed file is a new document). Re-extraction replaces unreviewed
proposals only. No manual fact entry yet. Demo user switcher, not real sign-in. Accuracy on real Claude output
not yet measured; D-11 (model choice) stays open until it is.

**Next.** Kenja chooses a free AI option (D-11) or stays on recorded answers; then milestone 2: the
deterministic financial engine and the first three slides.

## Milestone 0 report

**Objective.** A running, well-structured application that later milestones build on.

**What was built**

| Capability | Status | Evidence |
| --- | --- | --- |
| App shell: navy sidebar, page banner, Ask A2IK entry and collapsible panel | Verified | e2e test steps 1, 5 |
| Portfolio Overview listing only the user's acquisitions | Verified | integration test "lists only…", e2e step 6 |
| Create acquisition with server-side validation | Verified | unit tests, e2e steps 2–3 |
| Creator becomes Integration Manager; audit event written in the same transaction | Verified | integration test |
| Acquisition workspace navigation with planned sections labelled by milestone | Verified | e2e step 4 |
| Non-members get "not found", same as a missing deal | Verified | integration tests, e2e step 6 |
| Demo user switcher (temporary, D-06) | Verified | e2e step 6 |
| Docker PostgreSQL with a separate test database | Verified | `pnpm setup` and all tests on Kenja's Windows PC |

**Tests performed** (16 Dec 2026, development container, Node 22, PostgreSQL 16): lint and type check clean;
9 unit and integration tests passed; 1 end-to-end browser test passed; production build succeeded.

Also verified 16 Dec 2026 on Kenja's PC (Windows 11, Node 26.15, pnpm 12.29, Docker Desktop 4.103,
PostgreSQL 18): `pnpm setup`, `pnpm check` (9/9), `pnpm test:e2e` (1/1), `pnpm dev` served the portfolio page.
Notes: Prisma warns that Node 26 is outside its tested versions (20, 22, 24), with no effect so far; pnpm
refuses packages published less than 24 hours earlier, so an install right after a lockfile update may need a retry.

**Known limitations.** No sign-in (demo switcher only). No document upload yet. Deal stage can't be changed
from the interface yet. Ask A2IK panel is a placeholder.

**Next.** Milestone 1: upload the synthetic Atlas Information Memorandum, extract facts with Claude,
verify quotes, review and approve, and populate the company profile.
