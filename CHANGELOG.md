# Changelog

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
