# Changelog

## Milestone 3: assessment and advisor (18 Dec 2026)

- Assessment library: 16 workstreams, 35 original DD questions for finance, leadership, cybersecurity and customer retention, risk scoring rules, maturity scale.
- Synthetic Atlas investment thesis and DD notes (Word), with answer keys and recorded AI answers.
- Proposals from documents: thesis items, findings, risks and maturity ratings, each with code-checked quotes; people approve.
- Risk register scored by code (likelihood x highest impact; illustrative bands); maturity targets set by people.
- Due diligence questionnaires with owners, due dates, answers citing approved facts, acceptance and completeness.
- Business Analysis page with thesis, due diligence, findings and risks, and maturity tabs.
- Slides 3, 8, 9 and 10 added to the deck.
- Ask A2IK, read-only: evidence search plus recorded answers for suggested questions, filtered by role and confidentiality.
- Tests: 118 unit and integration, 4 end-to-end.

## Milestone 2: finance and first slides (16 Dec 2026)

- Financial engine with tests: growth, margins, shares, GRR, NRR, logo churn, concentration, each with formula and inputs.
- Synthetic Atlas financial pack (Excel) and management Q&A (Word), with answer keys.
- Excel files in the A2IK financial template read by code (no AI); calculated facts approved by people.
- Word documents split into sections.
- Presentation Studio: slides 2, 4 and 5 as editable PowerPoint from approved data only; exports audited.
- Real sign-in (email and password) replaces the demo user switcher.
- Tests: 74 unit and integration, 3 end-to-end.

## Milestone 1: document to approved profile (16 Dec 2026)

- Synthetic Project Atlas Information Memorandum (8-page PDF, with a planted instruction and a headcount conflict) and its expected results.
- Company profile field catalogue (25 fields, 21 required) as a versioned JSON file.
- Database schema v2: documents, versions, page chunks, extraction runs, facts, evidence, review decisions.
- PDF upload with checks (PDF only, 20 MB, duplicates refused, text required) and per-page parsing.
- Claude extraction through the provider interface: structured output, versioned prompt, tokens and cost recorded.
- Quote verification by code; unverified quotes can't be approved.
- Review screen: approve, edit with reason, reject with reason; source pages with highlighted quotes; conflicts, missing information and AI-noted gaps.
- Company profile on the Acquisition Overview from approved facts only, linked to source pages.
- `pnpm eval:atlas` accuracy check (live API, costs money) with `--record` to refresh the test fixture.
- Tests: 39 unit and integration tests, 2 end-to-end browser tests.

## Milestone 0: foundation (16 Dec 2026)

- Next.js 16 + TypeScript + Tailwind 4 application with A2IK design tokens and app shell.
- PostgreSQL 18 in Docker, Prisma 7 schema v1 (organisations, users, acquisitions, memberships, audit events).
- Create-acquisition flow with server-side validation and audit logging.
- Acquisition-level access control and a demo user switcher (temporary, until sign-in in milestone 2).
- Collapsible Ask A2IK panel shell.
- Vitest unit and integration tests, Playwright end-to-end test.
- Project documentation: CLAUDE.md, decision register, progress tracker, architecture, security, design system.
