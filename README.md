# A2IK: Acquisition & Integration Intelligence

An independent proof of concept showing how AI can turn fragmented acquisition information into
evidence-based integration and growth plans, ending in an editable executive PowerPoint for
permanent-capital software investors.

**Status:** milestone 3 (assessment and advisor). See [`docs/product/progress.md`](docs/product/progress.md).
**Data:** synthetic and authorised public information only. Nothing here is real deal data.

## What works today (milestone 3)

- The A2IK interface: navy navigation, portfolio page, acquisition workspace with its sections.
- Creating an acquisition workspace (for example Project Atlas) at the letter-of-intent stage.
- Acquisition-level access control: you only see deals you are a member of.
- **Documents:** upload a PDF, extract facts with Claude, and review each fact against the exact quote on its page.
  Approve, edit (with a reason) or reject. Conflicts and missing information are flagged by code.
- **Company profile** on the Acquisition Overview, built only from approved facts, each linked to its source page.
- **Financial figures** from tested code only: an Excel financial pack in the A2IK template is read by code, and
  growth, margins, retention, churn and concentration are calculated with their formulas shown.
- **Word documents** are split into sections for review.
- **Presentation Studio:** slides 2, 4 and 5 as an editable PowerPoint, from approved data only.
- **Sign-in** with email and password.
- Business Analysis (milestone 3): investment thesis, due diligence questionnaires, findings, a scored risk register and maturity, all proposed with checked quotes and approved by people.
- Ask A2IK (milestone 3, read-only): evidence search over approved records, plus recorded answers for suggested questions.
- Automated tests: unit, integration (against a real test database) and end-to-end browser tests.

## Try the milestone 1 walkthrough

A2IK currently runs on **recorded AI answers** (decision D-11): free, no API calls. Make sure `.env` has
`A2IK_AI_PROVIDER=fixture` (see `.env.example`).

1. `pnpm dev`, sign in as `integration.manager@northbridge.example` with the `A2IK_DEMO_PASSWORD` from `.env`.
2. Create **Project Atlas**, open **Documents**, and upload from `test-data/project-atlas/synthetic-documents/`:
   the IM (PDF, **Extract facts**), the financial pack (Excel, **Read figures**) and the management Q&A (Word).
3. Review the facts, then open **Acquisition Overview** for the approved profile and **Presentation Studio** to
   download the deck.

Only the Atlas IM and management Q&A have recorded answers; the Excel pack needs no AI. The answer was written by hand from the answer key, so it shows the
workflow, not real AI accuracy. A live provider (Claude, a local model or a free tier) can be switched on later.

## First-time setup (Windows, macOS or Linux)

You need Node.js 24 or later, pnpm, Git and Docker Desktop (running).

```bash
git clone https://github.com/kenjamcarthur/a2i.git
cd a2i
cp .env.example .env          # Windows PowerShell: Copy-Item .env.example .env
pnpm install
pnpm setup                    # starts PostgreSQL in Docker, creates tables, adds demo users
pnpm dev                      # open http://localhost:3000
```

## Everyday commands

| Command | What it does |
| --- | --- |
| `pnpm dev` | Run the app at http://localhost:3000 |
| `pnpm db:up` / `pnpm db:down` | Start / stop the database (your data is kept) |
| `pnpm check` | Lint, type check, unit and integration tests |
| `pnpm exec playwright install chromium` | One-time browser download for end-to-end tests |
| `pnpm test:e2e` | Browser tests of the milestone 0 and 1 flows |
| `pnpm eval:atlas` | Measure extraction accuracy on the Atlas IM with the live API (costs money); `--record` saves the answer for tests |
| `pnpm db:studio` | Browse the database in your browser |

Tests use a separate database (`a2ik_test`) so they never touch your working data.

## Demo users

Three fictional users, all with the password in `A2IK_DEMO_PASSWORD` (set in `.env`, applied by `pnpm db:seed`):
`integration.manager@northbridge.example` (Alex Morgan), `portfolio.director@northbridge.example` (Sam Patel) and
`outsider@northbridge.example` (Jordan Lee, no access to anything, useful for checking isolation).
Sign out under **Settings**.

## Where things live

| Path | Contents |
| --- | --- |
| `src/app` | Pages (Next.js App Router) |
| `src/components` | Layout and design-system components |
| `src/modules` | Product modules: acquisitions, documents, knowledge base (facts and review), profile fields |
| `src/ai` | AI provider interface, Claude implementation, recorded-answer provider, versioned prompts |
| `library` | Methodology data, such as the company profile field catalogue |
| `test-data` | Synthetic Project Atlas documents and their expected results |
| `src/security` | Access control and the temporary demo session |
| `prisma` | Database schema, migrations and seed data |
| `docs` | PRD, decisions, progress, architecture, security, design system |
| `tests` | Unit, integration and end-to-end tests |
| `CLAUDE.md` | How Claude Code works in this repository |
