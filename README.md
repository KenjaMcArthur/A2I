# A2IK: Acquisition & Integration Intelligence

An independent proof of concept showing how AI can turn fragmented acquisition information into
evidence-based integration and growth plans, ending in an editable executive PowerPoint for
permanent-capital software investors.

**Status:** milestone 0 (foundation). See [`docs/product/progress.md`](docs/product/progress.md).
**Data:** synthetic and authorised public information only. Nothing here is real deal data.

## What works today (milestone 0)

- The A2IK interface: navy navigation, portfolio page, acquisition workspace with its sections.
- Creating an acquisition workspace (for example Project Atlas) at the letter-of-intent stage.
- Acquisition-level access control: you only see deals you are a member of.
- A collapsible Ask A2IK panel (the assistant itself arrives in milestone 3).
- Automated tests: unit, integration (against a real test database) and one end-to-end browser test.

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
| `pnpm test:e2e` | Browser test of the full milestone 0 flow |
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
| `src/modules` | Product modules (acquisitions now; documents, knowledge base, finance… later) |
| `src/security` | Access control and the temporary demo session |
| `prisma` | Database schema, migrations and seed data |
| `docs` | PRD, decisions, progress, architecture, security, design system |
| `tests` | Unit, integration and end-to-end tests |
| `CLAUDE.md` | How Claude Code works in this repository |
