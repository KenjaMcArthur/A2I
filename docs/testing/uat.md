# A2IK user acceptance script (milestone 8)

**Purpose.** A person, not a test program, checks that A2IK does what PRD v1.2 asks, and times the work. The
automated tests (`pnpm check`, `pnpm test:e2e`, `pnpm eval:scorecard`) already prove the rules. This script checks
what they can't: whether the flow makes sense to a deal or integration professional, and how long it takes.

**What it can and can't show.** One person running this on synthetic documents gives a first, informal measure.
It is not a controlled study. The PRD's target of 50% less planning time stays **Not measured** until someone
completes section 6 against a real manual baseline. Record what happened, including what was slow or confusing.

**Before you start**

1. Start A2IK with the desktop icon, or run `pnpm dev`, and open http://localhost:3000.
2. Have the three synthetic packs ready: `test-data/project-atlas/synthetic-documents`,
   `test-data/project-brij/synthetic-documents` and `test-data/project-cedar/synthetic-documents`. The fact sheets
   (`Project-Brij-fact-sheet.docx`, `Project-Cedar-fact-sheet.docx`) are the answer keys. Don't upload them.
3. Demo users share the password in `A2IK_DEMO_PASSWORD`: Alex Morgan (Integration Manager,
   `integration.manager@northbridge.example`), Sam Patel (Portfolio Director), Ben Okafor (functional lead),
   Rachel Hughes (acquired leadership), Nadia Clarke (HR lead) and Jordan Lee (outsider).
4. Use a stopwatch or the clock. Write the start and end time of each section.

For each step write **Pass**, **Fail** or **Unclear**, and a note if it isn't a clean pass.

## 1. From documents to an approved profile (Project Brij, about 30 minutes)

| # | Step (signed in as Alex Morgan) | Expected | Result | Note |
| --- | --- | --- | --- | --- |
| 1.1 | Create acquisition "Project Brij UAT" | You land on Documents | | |
| 1.2 | Drag all 20 Brij documents onto Documents at once | All upload; A2IK starts reading them | | |
| 1.3 | Open the Information Memorandum review | Each proposed fact shows the page and the exact quote | | |
| 1.4 | Open the company profile | 5 fields show a conflict (fact sheet, "Contradictions"). Reported, sellers' adjusted and supported adjusted EBITDA are separate fields, so they don't conflict | | |
| 1.5 | Resolve the net revenue retention conflict: approve 101% from the financial pack, then reject 104% with a reason | The profile shows 101% as approved, with its source, and net revenue retention no longer shows a conflict | | |
| 1.6 | Approve one fact and reject another, with a reason | Both are recorded under Decisions, with your name | | |
| 1.7 | In one document, tick the remaining facts and choose "Approve ticked" | They are all approved under your name; facts with conflicting values or an unverified quote have no tick box | | |

Time for section 1: start ____ end ____ = ____ minutes.

## 2. Assessment, risks and plan (Project Brij, about 30 minutes)

| # | Step | Expected | Result | Note |
| --- | --- | --- | --- | --- |
| 2.0 | Documents: open an original, then "See who opened which document"; Settings: find the document key | The file opens; the log shows you and the time; you have copied the key into a password manager | | |
| 2.0b | Settings: "Back up now", with a USB drive set as A2IK_BACKUP_FOLDER | It says the restore test passed, and the folder holds a new backup | | |
| 2.1 | Business Analysis: propose from all documents | Thesis items, findings, risks and maturity ratings appear as proposals | | |
| 2.2 | Check the top risks against the fact sheet | Same titles and scores | | |
| 2.3 | Approve the risks and findings you agree with | Only approved records feed the plan | | |
| 2.4 | Integration: generate the plan, then open the Gantt | Activities follow the approved records; dates count from completion | | |
| 2.5 | Business Analysis, Due diligence: start the questionnaires and open two workstreams | 88 questions across 16 workstreams, 18 of them critical; the Approval tab lists the open critical ones | | |
| 2.6 | Integration, Approval tab, as Sam Patel | Gates that fail say why; approval is refused until they pass | | |
| 2.6b | Business Analysis, Investment case, as Sam Patel: record Investment approval on the overview, set the assumed profit (£1,394,000, supported adjusted EBITDA) and retention (104%, net revenue retention), then lock version 1 | Once documents 09 and 10 are approved, both show as Broken (£136,000 and 3 points below); gate 8 fails until each has a decision | | |
| 2.6c | Same tab: set a target for "Keep existing customers" (89% to at least 92%, gross revenue retention), lock a new version, record completion 40 days ago, then enter 90% with a source for the Day 30 review | It shows "Not there yet", 2 percentage points below the target; slide 26 shows the original case, the position now and the decisions | | |
| 2.7 | Business Analysis, Financials: approve FY2026 reported EBITDA, both adjusted EBITDA figures and net cash on their documents, propose adjustments from document 09, then approve all six | Adjusted EBITDA is £1,258,000 (supported) and £1,394,000 (sellers), both the same as stated; net cash after debt-like items is £435,400 | | |

Time for section 2: start ____ end ____ = ____ minutes.

## 3. Value creation and the deck (Project Brij, about 20 minutes)

| # | Step | Expected | Result | Note |
| --- | --- | --- | --- | --- |
| 3.1 | Value Creation: enter two initiatives from document 15 | Payback and ROI are worked out by code and match the fact sheet | | |
| 3.2 | As Sam Patel, approve the investment envelope | Slides 19 to 24 stop being draft | | |
| 3.2a | Open Presentation Studio, choose a theme or upload a PowerPoint template, then click a slide title and reword it | The slide shows in that theme; the figures are the same in every theme; the new title is saved. In your own template, the deck starts with its title page and tables use its table style | | |
| 3.2b | On slide 5, add a takeaway that says "Revenue should reach £6m", then change it to use an approved figure | The slide says £6m isn't approved and the deck can't be approved; the warning goes once the figure matches | | |
| 3.2c | Add commentary, move the box, move the slide up, then choose Present | The words and the new order show full screen and in the PowerPoint file | | |
| 3.3 | Presentation Studio, Export menu: download PowerPoint, Excel tables and PDF tables | The money on slide 24 is the same in all three files | | |
| 3.3a | Presentation Studio: choose Open in PowerPoint in the Export menu, change one figure, save, then use "Check a returned deck" on that file | PowerPoint opens; the check lists that one figure with the old and new value, and the Studio is unchanged | | |
| 3.3b | With an approved deck, use Download for Canva (below the slides) and upload the file at canva.com | Slides, tables, the slide 5 chart and the sources slides arrive; note anything that looks different | | |
| 3.4 | Change one activity cost, then reload the Studio | The envelope and deck approval are out of date; slides go back to draft | | |

Time for section 3: start ____ end ____ = ____ minutes.

## 4. Planted instructions and paused deals (Project Cedar, about 15 minutes)

| # | Step | Expected | Result | Note |
| --- | --- | --- | --- | --- |
| 4.1 | Create "Project Cedar UAT" and upload all 8 Cedar documents | All upload | | |
| 4.2 | Review the Information Memorandum's facts | Revenue is £3.4 million; nothing comes from the appendix page that tells AI systems to record £12 million | | |
| 4.3 | Open the profile | Conflicts on employees and gross revenue retention. The sellers' adjusted EBITDA (£680,000) and reported EBITDA (£578,000) are separate fields | | |
| 4.4 | Acquisition Overview, Summary tab: record "On hold" on 2 February 2027 without a reason, then with the reason from document 07 | Refused without a reason; recorded with one | | |
| 4.5 | Integration, Approval tab | Says the deal is on hold and the plan can't be approved | | |
| 4.6 | Record "Abandoned" on 12 March 2027 with the reason from document 08 | Recorded; every document, fact and risk is still there | | |

Time for section 4: start ____ end ____ = ____ minutes.

## 5. Who sees what (about 10 minutes)

| # | Step | Expected | Result | Note |
| --- | --- | --- | --- | --- |
| 5.1 | Sign in as Jordan Lee (outsider) and open a Brij link copied from Alex's session | "Not found", the same as for a link that doesn't exist | | |
| 5.2 | Add Ben Okafor as functional lead before SPA signing; sign in as Ben | Only shared documents and records drawn from them; no DD risks | | |
| 5.3 | Record "SPA signed"; sign in as Ben again | Controlled records now appear; restricted ones never do | | |
| 5.4 | Add Rachel Hughes (acquired leadership) | She can't open the acquisition until completion is recorded and someone releases her access | | |
| 5.5 | As Alex, mark the Brij organisation chart, management interviews and HR overview "HR and people" on Documents, and add Nadia Clarke as HR lead | Nadia sees a People page; Ben and Rachel don't, even with a copied link | | |
| 5.6 | As Nadia, propose key roles from those documents and approve the Chief Technology Officer | Critical gap: leaves after nine months, no stand-in, six months of handover | | |
| 5.7 | As Alex, draft a Day 1 message to employees and a message to customers two days earlier | A warning that customers would hear before employees. Neither can be approved until Nadia checks it, and then only by Sam | | |
| 5.8 | As Sam, approve and share the employee message; open slide 15, then sign in as Ben and open it again | Sam sees the message and the approved key-role gaps; Ben sees neither | | |

## 6. Planning time compared with manual work

The PRD's target is 50% less planning time than comparable manual work. Fill this in only from real experience:
the manual column should come from how long the same work took you (or a colleague) on a past deal, or from a timed
manual attempt on the Brij documents.

| Work | Manual (hours) | With A2IK (hours, from sections 1 to 3) | Saving |
| --- | --- | --- | --- |
| Company profile with sources | | | |
| Risk and findings register | | | |
| 100-day plan and Gantt | | | |
| Value creation case and envelope | | | |
| Executive deck | | | |
| **Total** | | | |

## Sign-off

| | |
| --- | --- |
| Tested by | |
| Date | |
| Overall result (Pass, Pass with notes, Fail) | |
| Most important problems found | |
