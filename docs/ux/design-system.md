# Design system

**To change the colour scheme, edit the values at the top of `src/app/globals.css`.** No page or component holds a colour of its
own, and `tests/unit/theme.test.ts` fails if one does, or if a new value makes text hard to read (contrast below 4.5 to 1).
PowerPoint, Excel and PDF files repeat the values in `src/modules/presentation/colours.ts`; the same test says so if they differ.

Slides have their own themes in `src/modules/presentation/themes.ts` (A2IK plum, Boardroom blue, Clean white, Slate and coral), or take one
from an uploaded template. A theme changes slides only, never the app.

The look is "Workboard" (chosen by Kenja, 30 Dec 2026). These colours are a first version; the final scheme comes later.

| Name | Value now | Use |
| --- | --- | --- |
| bar | #4A1A45 | Top bar, sign-in background |
| highlight / highlight-ink | #FF9ECB / #3A1136 | The page you are on, and the Ask A2IK button |
| primary / primary-hover | #4A1A45 / #6B2A64 | Main buttons |
| link / tint | #7A2470 / #F4EBF3 | Links and headline figures / pale labels |
| surface / card / line | #F8F5F8 / #FFFFFF / #E3DBE5 | Quiet panels, page, thin rules |
| ink / ink-muted / ink-subtle | #241A26 / #5F5463 / #756A79 | Text |
| good, critical, info, todo | #0B7A55, #C9253F, #5A4BD1, #6F6673 | Status: done, blocked or critical, needs approval, to do |
| warning-solid / warning-ink / warning | #FFB52E / #2B1C00 / #945400 | Status: in progress or needs care. Amber block, text on it, amber text |

Status colours mean status only, and always come with a word. Typeface: Figtree, served by the app itself.

**Page pattern:** top bar (portfolio, then the deal's sections) → deal name and large page title → headline figures → tabs →
sections, each under a strong rule instead of in a box. Do not fit everything on one dashboard.

**Components:** `TopBar`, `PageHero`, `PageBody`, `Card` (a section), `SectionTitle`, `Stat`, `Badge`, `Button`, `ButtonLink`,
`StageTimeline`, `AskA2ikButton`, `AskA2ikPanel`.
