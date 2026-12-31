# Architecture overview

A2IK is one Next.js web application (decision D-01) with a PostgreSQL database (D-02).

```
Browser ──> Next.js app (src/app pages, server actions)
               │
               ├── src/security    who may see what (every acquisition read goes through here)
               ├── src/modules     product logic, one folder per module
               ├── src/ai          provider interface; Anthropic + recorded-fixture providers; versioned prompts
               └── src/lib/db.ts   one shared Prisma client ──> PostgreSQL (Docker)
```

## Principles

1. **AI proposes, code checks, people approve.** The AI layer can only create *proposed* records.
2. **Every acquisition record carries an `acquisitionId`** and is read through `src/security/access.ts`.
3. **Numbers come from tested code**, never from model output (financial engine, M2).
4. **Request-time data streams inside `<Suspense>`**: Next.js 16 Cache Components prerender a static
   shell (navigation, headings) and stream database content per request.

## Data model (schema v1, milestone 0)

Organisation → User; Acquisition (stage, currency, synthetic flag) → AcquisitionMember (role) and
AuditEvent (append-only). See `prisma/schema.prisma`.

## Milestone 1: document to approved profile (schema v2)

```
Upload PDF ─> DocumentVersion (sha256, file encrypted in ./storage) ─> DocumentChunk per page (text)
                │
"Extract facts" ─> ExtractionRun (model, prompt version, catalogue version, tokens, cost)
                │     src/ai: Claude returns facts {field, value, page, exact quote, source type}
                │     src/modules/knowledge-base/extraction.ts checks each one:
                │       unknown field or page ─> dropped; quote not on page ─> kept, flagged, can't be approved
                ▼
              Fact (PROPOSED) + Evidence (chunk, quote, quoteVerified)
                │
Human review ─> APPROVED / edited and APPROVED (reason) / REJECTED (reason)
                │     ReviewDecision + AuditEvent for each; a newer approval SUPERSEDES the old one
                ▼
Company profile (overview page) = approved facts only; missing = required catalogue fields with no fact;
conflicts = same field and period with different values. All computed by code, not AI.
```

| Module | Responsibility |
| --- | --- |
| `src/modules/documents` | Upload checks, storage, PDF page text (unpdf), document queries |
| `src/modules/profile-fields` | Loads the field catalogue from `library/profile-fields` |
| `src/modules/knowledge-base` | Extraction, quote verification, review rules, profile, accuracy scoring |
| `src/ai` | `LlmProvider` interface; `AnthropicProvider`; `FixtureProvider` for tests; prices; prompts |


## Milestone 2 additions

| Module | Responsibility |
| --- | --- |
| `src/modules/finance` | The financial engine: every calculated figure, with formula and inputs (product rule 3) |
| `src/modules/knowledge-base/financial-template.ts` | Reads Excel files in the A2IK financial template with code; proposes stated and calculated facts |
| `src/modules/documents/{spreadsheet,word}.ts` | Excel rows and Word sections as chunks |
| `src/modules/presentation` | Slide content from approved facts, assessment, integration and value creation records (deck spec v4, PRD numbering); PowerPoint writer including an editable Gantt; export with audit. D-37: `drawSlide` lists the shapes of a slide in the chosen theme; the screen (`slide-canvas.tsx`) and `build-pptx.ts` paint the same list; `read-template.ts` reads an uploaded template, `template-look.ts` matches slides to its layouts, and `into-template.ts` with `slot-xml.ts` fills its own boxes (D-38); `slide-edits.ts` saves what people write and arrange (deck tables only) and `typed-figures.ts` checks typed figures against approved ones |
| `src/modules/assessment` | Milestone 3: library loader, risk scoring and DD completeness (tested, deterministic), proposals from documents, review rules, DD questionnaires, assessment queries |
| `src/modules/advisor` | Milestone 3: Ask A2IK. Corpus filtered by acquisition, role and confidentiality; keyword evidence search; recorded answers checked against the corpus. Read-only |
| `src/modules/planning` | Milestone 4: planning library loader, plan engine (pure, deterministic rules from approved records), dependency loop and conflict checks, mandate and operating model (Portfolio Director approves), plan service with regeneration that keeps people's edits; part 2: obligations, Day 1 readiness, deal stages and date change proposals, approval gates (pure) and plan approval, M&A handover |
| `src/modules/growth` | Milestone 5: opportunity types library, opportunities and three-scenario business cases (Portfolio Director approves), priority scoring and overlap checks (pure), investment envelope with fingerprinted approval; part 2: six-month roadmap timing (pure) and dependencies, thesis coverage; all figures from `src/modules/finance` |
| `src/modules/people` | D-34: restricted People records. Key roles proposed from documents and approved by the HR lead, gap rules (pure), retention offers (Portfolio Director approves), UK employment questions that hold approval gate 1; part 2: communication plan (HR check, then a different approver), change list, staff check-in totals, with the ordering and overload rules in `change-plan.ts` (pure) |
| `src/modules/investment-case` | D-36: the locked investment case. Rules for status, drift and versions (pure, `drift.ts`), working copy and locked versions, checks with evidence, Portfolio Director decisions, and the yes-or-no answers approval gate 8 needs. Reviews after Day 1 (`reviews.ts`) and "Does the work add up?" (`adds-up.ts`) are pure rules too. The deal team sees all of it; others only the targets they own |
| `src/security/{auth,password,session}.ts` | Sign-in, sessions and the `getCurrentUser` check used everywhere |

```
PDF / Word ──> AI provider (recorded answers for now) ──┐
Excel (template) ──> code reads cells ──> finance engine ┴─> PROPOSED facts ──> person approves ──> profile ──> deck (.pptx)
```
