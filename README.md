# A2IK: Acquisition & Integration Intelligence

An independent proof of concept showing how AI can turn fragmented acquisition information into
evidence-based integration and growth plans, ending in an editable executive PowerPoint for
permanent-capital software investors.

**Status:** milestone 1 (document to approved profile). See [`docs/product/progress.md`](docs/product/progress.md).
**Data:** synthetic and authorised public information only. Nothing here is real deal data.

## What works today (milestone 1)

- The A2IK interface: navy navigation, portfolio page, acquisition workspace with its sections.
- Creating an acquisition workspace (for example Project Atlas) at the letter-of-intent stage.
- Acquisition-level access control: you only see deals you are a member of.
- **Documents:** upload a PDF, extract facts with Claude, and review each fact against the exact quote on its page.
  Approve, edit (with a reason) or reject. Conflicts and missing information are flagged by code.
- **Company profile** on the Acquisition Overview, built only from approved facts, each linked to its source page.
- A collapsible Ask A2IK panel (the assistant itself arrives in milestone 3).
- Automated tests: unit, integration (against a real test database) and end-to-end browser tests.

## Try the milestone 1 walkthrough

A2IK currently runs on **recorded AI answers** (decision D-11): free, no API calls. Make sure `.env` has
`A2IK_AI_PROVIDER=fixture` (see `.env.example`).

1. `pnpm dev`, create **Project Atlas**, open **Documents**.
2. Upload `test-data/project-atlas/synthetic-documents/02-information-memorandum.pdf` and click **Extract facts**.
3. Review the facts, then open **Acquisition Overview** to see the approved profile.

Only the Atlas IM has a recorded answer. The answer was written by hand from the answer key, so it shows the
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

There is no sign-in yet (decision D-06). Under **Settings** you can act as one of three fictional users:
Alex Morgan (Integration Manager, default), Sam Patel (Portfolio Director) and Jordan Lee (no access to
anything, useful for checking isolation). Real sign-in replaces this in milestone 2.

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
