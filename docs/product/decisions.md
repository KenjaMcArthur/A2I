# Decision register

Statuses: **Proposed** (awaiting Kenja), **Approved**, **Rejected**, **Open** (not yet decided), **Superseded**.
Full reasoning: [A2IK foundation plan and milestone 1](https://claude.ai/artifact/Wki5hYTyXwwA3mwAQFpSKE).

| ID | Decision | Choice | Status | Date |
| --- | --- | --- | --- | --- |
| D-01 | Application shape | One Next.js TypeScript app with module folders; no separate backend or microservices | Approved | 2026-12-16 |
| D-02 | Database | PostgreSQL in Docker, accessed through Prisma | Approved | 2026-12-16 |
| D-03 | AI integration | Own thin provider interface, Anthropic first; no AI framework | Approved | 2026-12-16 |
| D-04 | Evidence method | Parse locally into numbered chunks; AI returns chunk id and quote; code verifies the quote | Approved | 2026-12-16 |
| D-05 | Search and retrieval | Postgres full-text search first; pgvector only if needed | Approved | 2026-12-16 |
| D-06 | Authentication | Seeded demo users with a switcher in M0 and M1; real sign-in in M2 (done: see implementation notes) | Approved | 2026-12-16 |
| D-07 | Components and styling | Tailwind with our own small component set; tokens from the mock-ups; gradient instead of photography | Approved | 2026-12-16 |
| D-08 | Testing | Vitest and Playwright; AI responses recorded as fixtures; separate accuracy evaluation | Approved | 2026-12-16 |
| D-09 | Sequence | M2 delivers a three-slide deck; read-only Ask A2IK in M3 | Approved | 2026-12-16 |
| D-10 | Processing | Synchronous document processing with a status field; no job queue | Approved | 2026-12-16 |
| D-11 | AI model for extraction and the advisor | Recorded answers only for now (free; no AI API calls). Claude adapter kept behind the provider interface; a local model or free-tier provider can be added later. Real AI accuracy is unmeasured | Approved | 2026-12-16 |
| D-12 | Risk thresholds and the approval gates | Risk bands applied in M3 as illustrative defaults (1-6 Low, 7-14 Medium, 15-25 High; escalate if High or urgency 5), shown as unvalidated everywhere they appear. Approval gates implemented in M4 part 2 as 7 code-checked gates; M5 adds gate 6 "Cost and resource assessed" (now 8). M5 prioritisation weights and activity effort and cost estimates are also illustrative until validated | Open | |
| D-13 | Demo hosting | Local only for now | Open | |
| D-14 | Permanent product name | A2IK is the working name | Open | |
| D-15 | How Ask A2IK answers without paid AI | Evidence search over approved records, plus recorded answers for suggested questions that are shown only if every cited record is approved and visible to the asker. No local model | Approved | 2026-12-18 |
| D-20 | Milestone 7 (Presentation Studio) scope and parts | Part 1: the remaining eight slides of the PRD's 27-slide deck (1, 7, 13, 15, 18, 25, 26, 27), each read by code from approved records, so the deck is complete. Part 2: Studio controls: slide outline, choose sections to export, edit slide titles (a person's wording, audited), review warnings, approve a deck version that exports reconcile against, and an Excel export of the slide tables | Approved | 2026-12-23 |
| D-21 | Slides whose records A2IK doesn't hold yet | Slide 13 (value protection) uses approved risks in the commercial, customer, operations, supplier and continuity workstreams (people sit on slide 15, systems on slide 7); slide 15 (leadership and change) uses approved findings and risks in HR and leadership. The full value protection register (FR-26) and communication plan (FR-24) aren't built; the slides say so rather than fill the gap | Approved | 2026-12-23 |
| D-22 | Slide 1 executive summary | Built last from the other slides: headline figures from approved facts, the conclusion titles of slides that are fully approved, and the decisions still waiting. No AI-written summary (recorded answers only, D-11) | Approved | 2026-12-23 |
| D-23 | Export formats in milestone 7 | PowerPoint (already) plus Excel of the slide tables. PDF and a separate Gantt file wait for milestone 8: a free PDF needs a headless browser at run time, and the Gantt is already an editable slide | Approved | 2026-12-23 |
| D-24 | Milestone 8 (hardening and measured results) parts | Part 1: free results scorecard, security test pack, fix lists that ignore document levels, reconciliation and on-hold/abandoned tests. Part 2: third synthetic case, PDF export, Gantt sheets in Excel, user acceptance script. [Plan](https://claude.ai/artifact/FmPLzHJ7imDcmTe76fADov) | Approved | 2026-12-23 |
| D-25 | Reporting AI accuracy | Measured on recorded answers and labelled "recorded answers, not live AI". Live AI accuracy stays Not measured | Approved | 2026-12-23 |
| D-26 | Third synthetic case | Small UK HR and payroll case (about 8 documents) for on-hold, abandoned and malicious-document tests | Approved | 2026-12-23 |
| D-27 | PDF export | Tables-only PDF with pdf-lib (free, already installed); Gantts as Excel sheets | Approved | 2026-12-23 |
| D-28 | Routine batch review | Tick boxes and "Approve ticked" for facts, thesis items, findings and risks (as proposed). Nothing is ticked until a person ticks it; each record still gets its own decision and audit event under the reviewer's name. Facts with conflicting values, records with an unverified quote, risk rating changes, maturity ratings and obligations stay one at a time. A refused batch approves nothing; at most 100 per batch | Approved (Kenja, via the coordinator: "don't wait for approvals") | 2026-12-23 |
| D-29 | Due diligence questions for all 16 workstreams | 53 new questions for the 12 workstreams that had none, making 88 (18 critical), after an overlap check that removed 4 repeats. Payroll-specific wording in the first 35 made general, for newly started deals. Deals already started change only when an Integration Manager or Portfolio Director presses "Add missing questions". [Plan](https://claude.ai/artifact/5UgBBuCrMQXsMqMoJEkCzy) | Approved | 2026-12-29 |

## Implementation notes (made within approved decisions)

| Date | Note |
| --- | --- |
| 2026-12-16 | Versions at M0: Next.js 16.5, React 19.3, Tailwind 4.3, Prisma 7.10 (stable; 8 is still a release candidate), PostgreSQL 18, Zod 4, Vitest 5, Playwright 1.66. |
| 2026-12-16 | Next.js 16 "Cache Components" kept on (framework default): pages show a fast static shell and stream database content inside `Suspense`. |
| 2026-12-16 | D-07: shadcn/ui not added yet. The few components needed so far are small and written by hand; revisit when complex widgets (dialogs, menus) are needed. |
| 2026-12-16 | Node 26 no longer ships corepack, so pnpm is installed with npm on Kenja's PC. |
| 2026-12-16 | M1: the profile field catalogue is a versioned JSON file (`library/profile-fields/company-profile.v1.json`) instead of a database table. It is methodology, not deal data; a file is easier to read, review and version. Each extraction run records the catalogue version. |
| 2026-12-16 | M1: Claude's server-side refusal fallback (`fallbacks: "default"`) is on. If Claude's safety checks decline a request, the API retries it on Anthropic's recommended fallback model in the same call. Unlikely with synthetic business documents. The run records which model actually answered. |
| 2026-12-16 | M1: structured outputs: Claude's answer is constrained to a Zod schema, then every fact is checked again by our code (known field, real page, quote found on that page). |
| 2026-12-16 | M1: a fact whose quote can't be found on its page can only be rejected, not approved or edited-and-approved (product rule 2). |
| 2026-12-16 | M1: running extraction again on a document marks its earlier *unreviewed* proposals as superseded. Approved and rejected facts are never changed by AI. |
| 2026-12-16 | M1: PDF only, up to 20 MB, text-based (no OCR). Word and Excel arrive with later documents. Server Actions body limit raised to 21 MB for uploads. |
| 2026-12-16 | M2: Excel workbooks in the A2IK financial data template (`fin-template.v1`) are read by ordinary code, not AI. Stated figures cite their row (for example `P&L!A10:D10`); ratios are CALCULATED facts from `src/modules/finance` that keep their formula and inputs. People approve both. Workbooks in other layouts are refused with a clear message while AI is off (D-11). |
| 2026-12-16 | M2: ExcelJS 4.4 (MIT) reads and writes .xlsx. `pnpm audit` reports issues in its dependencies `unzipper` (zip-slip when extracting to disk), `glob` and `uuid`. A2IK only uses `workbook.xlsx.load(buffer)`, which reads in memory with JSZip and never calls `unzipper` or writes files. Accepted for a local proof of concept; revisit before any hosting. |
| 2026-12-16 | M2: a fact with several evidence rows can be approved only if every quote is verified. |
| 2026-12-16 | M2 sign-in (D-06): a small built-in sign-in instead of a library such as Better Auth. It uses Node's own scrypt for passwords and random session tokens stored only as hashes, following the Next.js authentication guide's "database sessions" pattern. About 100 lines, no new dependency, fully tested. Revisit (and add password reset, user management) before any hosting. |
| 2026-12-16 | M2: Word documents are split at headings; each section is a chunk ("Section 3: 2. Information security"). |
| 2026-12-16 | M2: recorded AI answers are matched by a fingerprint of the document's text, not of the file bytes, so a re-saved file with the same words still matches. |
| 2026-12-16 | M2: slide specifications are data (`library/slides/executive-deck.v1.json`). A conclusion title is used only when every figure in it is approved; otherwise a neutral title and a draft marker. |
| 2026-12-18 | M3: assessment methodology is versioned data in `/library`: 16 workstreams, 35 original due diligence questions for WS02, WS05, WS07 and WS11, risk scoring rules and the maturity scale. |
| 2026-12-18 | M3: risk score = likelihood x highest impact (PRD section 4), calculated by `src/modules/assessment/scoring.ts` and never stored, so it can't drift from the formula. The scoring function takes no confidence input, so low confidence can't lower a score. |
| 2026-12-18 | M3: approving a risk confirms it is real and correctly described. It does not accept the risk; risk acceptance needs the Portfolio Director and arrives with the approval gates (M4). |
| 2026-12-18 | M3: maturity targets are always set by a person, with a reason, because the PRD makes them depend on size, operating model and strategy. The AI proposes only the current level. |
| 2026-12-18 | M3: thesis items, findings, risks and maturity ratings are proposed by one prompt (`propose-assessment.v1`) per document and recorded as an ExtractionRun. Citations (exact quotes) are checked by code; unverified ones block approval. |
| 2026-12-18 | M3: DD completeness counts only accepted or not-applicable questions, rounded down. Functional leads, M&A team and acquired leadership may draft answers; only Integration Managers and Portfolio Directors accept them. Answers cite approved facts. |
| 2026-12-18 | M3: confidentiality by role for Ask A2IK retrieval (PRD section 9): Integration Manager, Portfolio Director and M&A team see restricted, controlled and shared; functional leads controlled and shared; acquired leadership and viewers shared only. Risks, findings and DD answers count as controlled. A record citing a document the asker can't see is left out. |
| 2026-12-18 | M3: Ask A2IK keeps question history in the browser tab only and writes nothing to the database. |
| 2026-12-18 | M3: assessment slides (3, 8, 9, 10) show a conclusion title only when nothing they depend on awaits review, so a count in a title can't change under the reader. Deck specification is now `executive-deck.v2`. |
| 2026-12-21 | M4: Kenja chose to build milestone 4 in two parts and check in after part 1 (mandate, operating model, 100-day plan, Gantt). |
| 2026-12-21 | M4: plan activities are generated by rules stored as data (`library/integration/activity-rules.v1.json`) and a pure function (`src/modules/planning/generate.ts`), not by AI. Each activity keeps its rule and source record. Durations and phases are illustrative defaults. |
| 2026-12-21 | M4: activity timing is stored as days from completion (day 0 = Day 1). Calendar dates are calculated from the acquisition's expected completion date, in UTC. |
| 2026-12-21 | M4: regeneration adds new activities, refreshes untouched ones, keeps edited or removed ones as the person left them, and flags (does not delete) activities whose source no longer qualifies. Manual activities are never touched. |
| 2026-12-21 | M4: dependency loops are refused; an activity starting before its prerequisite ends is allowed but flagged. Removing an activity removes its dependencies; mandatory activities can only be removed by a Portfolio Director. |
| 2026-12-21 | M4: only a Portfolio Director approves mandate items and operating model decisions (PRD roles). There is no team management screen yet, so `pnpm demo:add-director` adds the fictional Portfolio Director for demos. |
| 2026-12-21 | M4 part 2: obligations live in Business Analysis; Day 1, handover and approval in Integration; deal milestones on the overview (PRD navigation). |
| 2026-12-21 | M4 part 2: once a plan exists, a new completion date is a proposal that a person accepts or rejects; recording "Completed" on another day proposes the same. |
| 2026-12-21 | M4 part 2: plan approval is tied to a hash of activities, dependencies and completion date; any change needs approval again. Gate 1 combines critical DD questions and critical Day 1 items. Accepting a risk is a separate Portfolio Director action from approving it. |
| 2026-12-21 | M4 part 2: deck spec v3 follows the PRD's 27-slide numbering (financial 5, commercial 6). Slides 16 and 17 stay draft until the current plan is approved. The Gantt uses native shapes so it stays editable. |
| 2026-12-21 | M5: Kenja approved the milestone 5 plan as recommended: starter library plus team-written opportunities, simple payback and three-year ROI (no NPV or IRR), two parts with a check-in after part 1. |
| 2026-12-21 | M5: no stacked branches from now on. Each part's pull request goes straight to main; part 2 starts after part 1 is merged. |
| 2026-12-21 | M5: revenue benefits are converted to EBITDA at the approved gross margin (latest year with approved revenue and gross profit). Without it revenue cases are shown as not calculable, never guessed. |
| 2026-12-21 | M5: activity rules v2 add illustrative effort (person-days) and one-off cost per rule; people can change them per activity. |
| 2026-12-21 | M5: overlapping benefits (same benefit type and same customer group or cost line) need a person's decision before the envelope can be approved. A benefit left out still counts its costs. |
| 2026-12-21 | M5: the envelope approval stores a fingerprint of what it covers; any change makes it out of date and gate 6 fails until approved again. |
| 2026-12-22 | M5 part 2: roadmap days count like the 100-day plan (day 0 = Day 1, up to Day 180). Each approved initiative defaults to Day 1 for its implementation months; people can change it. |
| 2026-12-22 | M5 part 2: an initiative can depend on a plan activity or another initiative, not the other way round, so plan approval is unaffected by the roadmap. |
| 2026-12-22 | M5 part 2: slides 19 to 24 stay draft until the Portfolio Director has approved the current envelope (deck spec v4). |
| 2026-12-23 | M6: Kenja approved the milestone 6 plan as recommended (D-16 to D-19) and asked for both parts to be built and merged once the PC tests pass, without waiting for further approvals. Plan: [A2IK milestone 6 plan](https://claude.ai/artifact/4KSp1iJHEPgNPmAKV6LQPG). |
| 2026-12-23 | M6 (D-16): two parts. Part 1 is team, stage permissions, decision register and history. Part 2 is comments, review requests, notifications and My actions. |
| 2026-12-23 | M6 (D-17): notifications only inside the app (a bell and My actions). Nothing is emailed or sent outside A2IK. |
| 2026-12-23 | M6 (D-18): three more synthetic demo users (M&A team, functional lead, acquired leadership). People are added to an acquisition on its Team page; `pnpm demo:add-director` is no longer needed. |
| 2026-12-23 | M6 (D-19): stage permissions live in one file, `src/security/stage-permissions.ts`. Acquired leadership can open an acquisition only after completion and after an Integration Manager or Portfolio Director releases their access; it is never automatic. Functional leads see controlled documents from SPA signing, shared before that, and never restricted ones. A stage counts as reached if it is the current stage or anywhere in the recorded history. |
| 2026-12-23 | M6: anything drawn from a document a person can't see is left out for them: the document list, review pages, facts in the profile and the deck, and Ask A2IK. Documents start as Controlled; Integration Managers and Portfolio Directors change the level on the Documents page (audited). |
| 2026-12-23 | M6: the decision register and record history are read from the audit trail, so they can't drift from what happened. Uploads, sign-ins and AI proposals are routine activity, not decisions. Every acquisition must keep at least one Integration Manager. |
| 2026-12-23 | M6 part 2: comments, review requests and history share one page per record. Only people who can see a record can be mentioned or asked to review it, and only the person asked can mark a review done. Comments can't be edited or deleted. |
| 2026-12-23 | M6 part 2: the notification bell lives in the sidebar and asks for the unread count after each page change. No live push (no extra infrastructure, D-17). Notification links only lead to pages inside an acquisition. |
| 2026-12-29 | D-29: the question library is now `library/questionnaires/due-diligence.v2.json` (version 1 is in the git history). The four "priority" workstreams still drive slide 8 (maturity) and the assessment prompt, so maturity results and recorded AI answers are unchanged. No database change. |
