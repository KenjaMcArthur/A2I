# Progress tracker

Labels: **Proposed** (planned, not built) · **Implemented** (code exists) · **Verified** (implemented and tested).

| Milestone | Goal | Status |
| --- | --- | --- |
| M0 Foundation | A running, empty, well-structured app | Verified (development container and Kenja's PC) |
| M1 Document to profile | One document becomes approved, sourced facts | Proposed |
| M2 Finance and first slides | Deterministic numbers and a three-slide deck | Proposed |
| M3 Assessment and advisor | DD, risk, maturity, read-only Ask A2IK | Proposed |
| M4 Integration plan | Mandate, TOM, Day 1, 100-day plan | Proposed |
| M5 Growth and economics | Six-month plan, scenarios, returns | Proposed |
| M6 Collaboration and governance | Multi-person review | Proposed |
| M7 Presentation Studio | Full executive deck and exports | Proposed |
| M8 Hardening | Measured results against PRD targets | Proposed |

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
