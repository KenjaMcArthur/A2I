# Design system

Tokens live in `src/app/globals.css` (`@theme`). Use token names (`bg-navy-950`, `text-ink-muted`), never hex.

| Token | Value | Use |
| --- | --- | --- |
| navy-950 | #0B1F30 | Sidebar |
| navy-900 → navy-700 | #112E49 → #235C73 | Page banner gradient, active navigation |
| surface / card / line | #F6F8FB / #FFFFFF / #E2E8F0 | Workspace, cards, borders |
| teal-600 / teal-800 | #04948F / #0A5159 | Primary accent / primary button |
| accent-blue | #2563EB | Links and informational highlights |
| ink / ink-muted / ink-subtle | #0F172A / #475569 / #94A3B8 | Text |
| good / warning / critical | #169657 / #D97706 / #DC2626 | Status only |

Typography: Inter. Scale 32 / 24 / 18 / 15 / 13 px. Cards: 12 px radius, light border, no heavy shadows.

**Page pattern:** banner (identity, stage, Ask A2IK) → summary → headline indicators → next actions →
detail behind tabs or links. Do not fit everything on one dashboard.

**Components so far:** `PageHero`, `PageBody`, `Card`, `SectionTitle`, `Badge`, `Button`, `ButtonLink`,
`StageTimeline`, `Sidebar`, `AskA2ikButton`, `AskA2ikPanel`.
