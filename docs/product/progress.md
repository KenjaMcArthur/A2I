# Progress tracker

Labels: **Proposed** (planned, not built) · **Implemented** (code exists) · **Verified** (implemented and tested).

| Milestone | Goal | Status |
| --- | --- | --- |
| M0 Foundation | A running, empty, well-structured app | Verified (development container and Kenja's PC) |
| M1 Document to profile | One document becomes approved, sourced facts | Verified with a recorded AI answer (container and Kenja's PC). Real AI accuracy unmeasured: no paid API use (Kenja, 16 Dec 2026) |
| M2 Finance and first slides | Deterministic numbers and a three-slide deck | Verified in the development container and on Kenja's PC (18 Dec 2026) |
| M3 Assessment and advisor | DD, risk, maturity, read-only Ask A2IK | Verified in the development container and on Kenja's PC (21 Dec 2026), with recorded AI answers |
| M4 Integration plan | Mandate, TOM, Day 1, 100-day plan | Proposed |
| M5 Growth and economics | Six-month plan, scenarios, returns | Proposed |
| M6 Collaboration and governance | Multi-person review | Proposed |
| M7 Presentation Studio | Full executive deck and exports | Proposed |
| M8 Hardening | Measured results against PRD targets | Proposed |

## Milestone 3 report

**Objective.** Turn the approved company profile into a structured assessment: the investment thesis, due diligence
questionnaires for four priority workstreams, findings, a scored risk register and operational maturity, plus a first
read-only Ask A2IK and four more slides. Backlog row M3: FR-05, FR-07, FR-08, FR-13 (partial), FR-18.
Plan: [A2IK milestone 3 plan](https://claude.ai/artifact/K8kjwWpmjXqZbFfNt92xCe).

**Implementation plan followed.** Library and scoring → schema → synthetic documents and recorded answers → proposal,
review and DD services → Business Analysis page → slides 3, 8, 9, 10 → Ask A2IK → browser test → docs.

**What was built**

| Capability | Status | Evidence |
| --- | --- | --- |
| Assessment library: 16 workstreams, 35 original DD questions (WS02, WS05, WS07, WS11), risk scoring rules, maturity scale | Verified | unit tests check keys, workstreams and a critical question per workstream |
| Risk scoring: likelihood x highest impact, illustrative bands (D-12), escalation, input checks; confidence can't lower a score | Verified | 8 unit tests with hand-worked scores |
| DD completeness by workstream (accepted or not applicable; rounded down; critical and overdue counts) | Verified | 5 unit tests |
| Synthetic investment thesis and DD notes (Word) with answer keys | Verified | generators `scripts/generate-atlas-{thesis,dd-notes}.ts`; answer keys in `expected-results/05-*.json`, `06-*.json` |
| Proposals from documents: thesis items, findings, risks (linked to findings), maturity, each with code-checked quotes; re-runs supersede only unreviewed proposals | Verified with recorded answers | integration tests: every proposal matches the answer key, all quotes verified |
| Review: approve or reject with reason; change risk ratings (re-scored by code, before and after audited); maturity target set by a person; unverified quotes block approval | Verified | integration tests, e2e |
| DD questionnaires: start from the library, assign owner and due date (members only), answer citing approved facts, accept (editors only), not applicable with reason | Verified | integration tests, e2e |
| Business Analysis page: summary indicators, then thesis, due diligence, findings and risks, and maturity tabs | Verified | e2e; checked by eye from screenshots |
| Slides 3 (thesis), 8 (maturity), 9 (risks), 10 (outstanding DD): approved records only, draft while anything awaits review | Verified | integration tests read the slides and the .pptx; rendered to images and checked by eye |
| Ask A2IK, read-only (D-15): evidence search; recorded answers for 4 suggested questions, shown only if every cited record is approved and visible; role and confidentiality filtering; writes nothing | Verified | 4 unit tests (search), 7 integration tests (filtering, fallback, no writes), e2e |

**Files.** `library/{workstreams,questionnaires,assessment,advisor}/*`; `src/modules/assessment/*`; `src/modules/advisor/*`;
`src/ai/prompts/{propose-assessment,advisor-answer}.v1.ts`; `src/app/acquisitions/[id]/analysis/*`;
`src/components/layout/ask-a2ik.tsx`; `src/modules/presentation/assessment-slides.ts` and table slides in `build-pptx.ts`;
`library/slides/executive-deck.v2.json`; migration `*_assessment`; test data `05-investment-thesis.docx`,
`06-dd-findings-notes.docx`; fixtures `tests/fixtures/ai/{assessment,advisor}/*`; tests `tests/unit/{assessment,advisor-search}.test.ts`,
`tests/integration/{assessment,advisor}.test.ts`, `tests/e2e/milestone-3.spec.ts`.

**Technical explanation.** The AI's job is to propose: one prompt reads a document and suggests thesis items, findings,
risks with 1-to-5 ratings, and current maturity levels, each with exact quotes. Code checks every quote, works out every
risk score and completeness percentage, and a person approves. Ask A2IK first builds the list of records the asker may
see (approved only, filtered by role and document confidentiality), then searches it by keyword. For the four suggested
questions it replays a recorded answer, but only if every record that answer cites is in that list; otherwise it shows the
search results and says why. With a live AI provider the same checks would apply to the model's answer.

**Dependencies added.** None.

**Run.** `git pull`, `pnpm install`, `pnpm exec prisma migrate deploy`, then `pnpm dev`. Upload `05-investment-thesis.docx`
and `06-dd-findings-notes.docx` from `test-data/project-atlas/synthetic-documents`, open Business Analysis, and press
"Propose from documents".

**Tests performed** (18 Dec 2026, development container): lint and type check clean; 118 unit and integration tests
passed (13 files); 4 end-to-end browser tests passed with no server errors logged; screenshots of the analysis page and
Ask A2IK, and the exported deck rendered to images, checked by eye.
21 Dec 2026, Kenja's PC (Windows 11, Docker Desktop): `pnpm check` 118 of 118 passed, `pnpm test:e2e` 4 of 4 passed,
no server errors in the end-to-end log.

**Acceptance criteria (from the plan)**

| Criterion | Status |
| --- | --- |
| Every approved thesis objective, finding and risk has at least one verified quote | Verified |
| Risk scores match the formula, and low confidence doesn't lower severity | Verified |
| Workstream completeness calculated by code and tested | Verified |
| Ask A2IK never returns another acquisition's or a forbidden source, and never writes | Verified |
| Slides 3, 8, 9, 10 approved records only, draft otherwise | Verified |
| `pnpm check` and `pnpm test:e2e` pass in the container and on Kenja's PC | Verified |

**Known limitations.** All AI output is recorded (D-11, D-15): proposals work only for the two new Atlas documents, and
Ask A2IK writes full answers only for the four suggested questions. Real AI quality is unmeasured. Evidence search is
keyword matching, so it misses synonyms. Risk thresholds are illustrative (D-12). Only 4 of 16 workstreams have
questionnaires. Objectives are always flagged "not yet addressed" until plans exist (M4). Risk acceptance, approval
gates, comments and notifications are not built. Questionnaires can't yet be sent to outside respondents. Not hosted;
not security tested.

**Next.** Milestone 4: integration mandate, target operating model, Day 1 readiness and the 100-day plan, linking
activities to the thesis objectives and risks approved here, and the approval gates (D-12).

## Milestone 2 report

**Objective.** Deterministic financial figures, the Atlas financial documents, a real sign-in, Word documents,
and slides 2, 4 and 5 exported to an editable PowerPoint built only from approved data.

**Implementation plan followed.** Five slices, each committed and tested on its own: financial engine →
Excel financial pack read by code → executive deck → sign-in → Word documents.

**What was built**

| Capability | Status | Evidence |
| --- | --- | --- |
| Financial engine (`src/modules/finance`): growth, margins, shares, totals, GRR, NRR, logo churn, top-N concentration; each result keeps its formula and inputs; impossible cases return no value with a reason | Verified | 16 unit tests with hand-worked examples |
| Synthetic Atlas financial pack (Excel): P&L FY2024-25 and a 502-row customer ARR schedule that reproduces the IM's figures | Verified | the generator checks its own output with the engine; answer key in `expected-results/03-financial-pack.json` |
| Excel upload; one chunk per row with its cell range (e.g. `P&L!A10:D10`) | Verified | integration tests |
| A2IK financial template read by code (no AI): stated figures cite their row; ratios proposed as CALCULATED facts; arithmetic checks reported | Verified | integration tests (answer key matched exactly; a broken P&L is flagged; other layouts refused) |
| IM + financial pack together: IM gaps closed (gross profit, churn, concentration); 11% vs 11.1% growth flagged as a conflict for a person | Verified | integration test |
| Slides 2, 4, 5 as editable PowerPoint (native table and chart), approved data only, "Draft: data pending" otherwise, sources in speaker notes, export audited | Verified | integration tests read the .pptx; e2e download; checked visually |
| Presentation Studio page with slide preview and download | Verified | e2e |
| Sign-in: email and password, scrypt hashes, hashed session tokens, 8-hour sessions, lockout after 5 failures, sign-out; demo switcher removed | Verified | 7 integration tests, e2e |
| Word documents (.docx) split into heading sections | Verified | integration test |
| Synthetic management Q&A (Word) with a hand-written recorded answer: with the IM and pack, no required field is missing | Verified with a recorded answer | integration test |

**Files.** `src/modules/finance/*`; `src/modules/documents/{spreadsheet,word}.ts`;
`src/modules/knowledge-base/financial-template.ts`; `src/modules/presentation/*`; `library/slides/executive-deck.v1.json`;
`src/security/{auth,password,auth-actions,session}.ts`; `src/app/sign-in/*`; `src/app/acquisitions/[id]/presentation/*`;
migrations `*_spreadsheets_and_calculations`, `*_sign_in`; generators `scripts/generate-atlas-{financials,qa}.ts`;
test data `03-financial-pack.xlsx`, `04-management-qa.docx` and their answer keys; tests in `tests/unit/finance.test.ts`,
`tests/integration/{financial-pack,executive-deck,sign-in}.test.ts`, `tests/e2e/milestone-2.spec.ts`.

**Technical explanation.** A spreadsheet in a known layout needs no AI: code reads the labelled cells, and every
figure cites its row. Ratios are worked out by the financial engine and stored as CALCULATED facts with their formula,
so a reader can check them by hand. People approve both kinds. The deck builder turns approved facts into slides;
a slide title that states a conclusion is filled in only when every figure it names is approved.

**Dependencies added.** `exceljs` (read and write Excel, MIT), `pptxgenjs` (write PowerPoint, MIT), `mammoth` (read
Word, BSD-2); dev only: `docx` (write the synthetic Word file, MIT), `jszip` (tests open the .pptx, MIT).

**Run.** `git pull`, `pnpm install`, `pnpm exec prisma migrate deploy`, `pnpm db:seed` (sets the demo password),
then `pnpm dev` and sign in as `integration.manager@northbridge.example` with `A2IK_DEMO_PASSWORD` from `.env`.

**Tests performed** (16 Dec 2026, development container): lint and type check clean; 74 unit and integration
tests passed; 3 end-to-end browser tests passed; the exported deck was converted to images and checked by eye.
18 Dec 2026, Kenja's PC (Windows 11, Docker Desktop): `pnpm check` 74 of 74 passed, `pnpm test:e2e` 3 of 3 passed.
That run's server log showed "unstable value `new Date()` while prerendering" errors that the tests didn't catch: the
sign-in expiry check read the clock during prerendering. Fixed with `await io()` in `src/security/session.ts`; after the fix
the container run shows 74 of 74 and 3 of 3 with no such errors.

**Acceptance criteria (from the plan)**

| Criterion | Status |
| --- | --- |
| Financial engine with tests | Verified |
| Atlas financial documents (P&L, customer schedule) in Excel | Verified |
| Word document reading | Verified (parsing); extraction uses recorded answers only (D-11) |
| Sign-in | Verified |
| Slides 2, 4 and 5 exported to PowerPoint | Verified |

**Known limitations.** Excel files must follow the A2IK financial template; other layouts need AI, which is off.
Word and PDF extraction work only for documents with a recorded answer (the three Atlas documents). Sign-in has no
password reset or user management screen yet (users come from the seed). The AI prompt still calls every chunk a
"page" (sections and rows work, the wording is cosmetic). Cash conversion (planned for slide 4) needs a cash-flow
statement that the synthetic pack doesn't have yet. `pnpm audit` reports issues in ExcelJS dependencies that A2IK's
in-memory reading doesn't use (see decisions). Not hosted; not security tested.

**Next.** Milestone 3: due diligence findings, risk register and maturity assessment, plus a read-only Ask A2IK
(which will need a decision on AI, since D-11 is recorded answers only).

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
