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
| D-12 | Risk thresholds and the 7 approval gates | Define in M3 and M4; defaults labelled illustrative | Open | |
| D-13 | Demo hosting | Local only for now | Open | |
| D-14 | Permanent product name | A2IK is the working name | Open | |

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
