# Progress tracker

Labels: **Proposed** (planned, not built) · **Implemented** (code exists) · **Verified** (implemented and tested).

| Milestone | Goal | Status |
| --- | --- | --- |
| M0 Foundation | A running, empty, well-structured app | Verified (development container and Kenja's PC) |
| M1 Document to profile | One document becomes approved, sourced facts | Verified with a recorded AI answer (container and Kenja's PC). Real AI accuracy unmeasured: no paid API use (Kenja, 16 Dec 2026) |
| M2 Finance and first slides | Deterministic numbers and a three-slide deck | Verified in the development container and on Kenja's PC (18 Dec 2026) |
| M3 Assessment and advisor | DD, risk, maturity, read-only Ask A2IK | Verified in the development container and on Kenja's PC (21 Dec 2026), with recorded AI answers |
| M4 Integration plan | Mandate, TOM, Day 1, 100-day plan | Part 1 (mandate, operating model, 100-day plan, Gantt) verified in the development container and on Kenja's PC (21 Dec 2026). Part 2 (obligations, Day 1, deal stages, handover, approval gates, slides) verified in the development container and on Kenja's PC (21 Dec 2026) |
| M5 Growth and economics | Six-month plan, scenarios, returns | Part 1 (opportunities, three-scenario business cases, prioritisation, overlaps, investment envelope, cost and resource gate) verified in the development container (21 Dec 2026) and on Kenja's PC (22 Dec 2026), merged. Part 2 (six-month roadmap, thesis coverage, slides 19 to 24) verified in the development container and on Kenja's PC (22 Dec 2026) |
| M6 Collaboration and governance | Multi-person review | Part 1 (team page, stage permissions, decision register, history) verified in the development container and on Kenja's PC (23 Dec 2026), merged. Part 2 (comments, review requests, notifications, My actions) verified in the development container and on Kenja's PC (23 Dec 2026), merged |
| M7 Presentation Studio | Full executive deck and exports | Part 1 (the remaining slides 1, 7, 13, 15, 18, 25, 26 and 27: the full 27-slide deck) verified in the development container and on Kenja's PC (23 Dec 2026), merged. Part 2 (Studio controls, deck approval and Excel export) verified in the development container and on Kenja's PC (23 Dec 2026), merged |
| M8 Hardening | Measured results against PRD targets | Part 1 (results scorecard, security pack, permission fix, reconciliation and on-hold/abandoned tests) verified in the development container and on Kenja's PC (23 Dec 2026), merged. Part 2 (Project Cedar case, PDF export, Gantt sheets in Excel, acceptance script) verified in the development container and on Kenja's PC (23 Dec 2026), merged. Acceptance by a person and the planning time target: Not measured |

## Uploaded templates used properly, part 1 (31 Dec 2026)

**Objective.** An uploaded PowerPoint template shapes the whole deck, instead of sitting behind it as a backdrop (D-38).

| Capability | Status | Evidence |
| --- | --- | --- |
| Every design ("master") and layout in the file is read, not only the first | Verified | unit tests |
| Each slide goes on a layout made for it: cover, table, two columns, title only | Verified | unit and e2e tests |
| Titles, tables, the chart, footer and slide number sit in the template's own boxes | Verified | unit tests |
| Colours, font and table style follow the template; red, amber, green and Gantt colours stay fixed | Verified | unit tests |
| A cover on the template's title page; "Check a returned deck" recognises it | Verified | unit and integration tests |
| Templates uploaded earlier are read again without a new upload | Verified | integration test |
| The Studio, its small slides and Present show the same layouts and cover | Implemented | e2e test covers the slides and the cover in the strip, not the cover in Present |

**Tests performed** (31 Dec 2026). **On Kenja's Windows PC** (commit 4683137): 694 of 694 unit, integration and security tests and
24 of 24 browser tests pass, including the backup tests; lint and type check pass. The suite ran in two parts. In the development
container 689 of 694 pass; the other 5 are backup tests that need Docker, which it doesn't have.

**PowerPoint check.** Decks in four of PowerPoint's own designs (Office Theme, Ion, Retrospect, Facet) and one standard theme open without
an error, with no overlapping, cut-off or unreadable text. Earlier rounds found faults that are now fixed: a plain block hid the
background of a dark design, another cut into a coloured strip at the foot, a pale chart colour didn't follow the theme, and red
roadmap bars looked pink. Seven more designs were checked by eye in LibreOffice. Not tested yet with a template of Kenja's own.

**Known limitations.** Tiles and roadmaps have no matching box in PowerPoint, so A2IK draws them in the template's colours. The matching
can't be changed yet, and templates that aren't widescreen still give only colours and fonts (both in part 2). On a design with shapes
behind the title, the title can be hard to read, because A2IK keeps the template's own title colour. The screen shows a template's
artwork approximately. A template's own footer can be as small as 7 points, and a short table leaves empty space below it.

## Presentation Studio, part 2: write and arrange slides in the app (30 Dec 2026)

**Objective.** Write on the slides, arrange them and present them without leaving A2IK, while approved figures stay locked (D-37).
Speaker notes, commentary boxes, reordering, layouts and presenting are new scope beyond PRD v1.2, approved by Kenja.

| Capability | Status | Evidence |
| --- | --- | --- |
| Takeaway line, up to four movable commentary boxes and your own speaker notes, typed in the Studio | Verified | unit, integration and e2e tests |
| Insert an approved figure; it follows its record | Verified | unit, integration and e2e tests |
| Number check: a typed money amount or percentage that matches no approved figure on the slide blocks approval | Verified | unit and integration tests |
| "Check your wording" when a figure changes after the words were written | Verified | unit and integration tests |
| Reorder slides by dragging or with buttons; four ready-made layouts | Verified | integration and e2e tests |
| Present full screen | Verified | e2e test |
| No edit changes an approved record | Verified | integration test over every database table |
| Every edit reaches PowerPoint, and "Check a returned deck" works after reordering | Verified | unit and integration tests |
| Only Integration Managers and Portfolio Directors edit; every change is audited | Verified | integration tests |

**Database.** One migration adds `DeckComment` and six columns to `DeckSlideSetting`.

**Tests performed** (30 Dec 2026, development container): 676 unit, integration and security tests, 24 end-to-end tests, lint and
type check all pass. The suites ran in parallel groups, each with its own database.

**On Kenja's Windows PC** (commit d0f0517): 676 of 676 tests and 24 of 24 browser tests pass, with no re-runs. Three sample decks (Boardroom,
and Facet with and without edits) open in PowerPoint with no repair message. The first run found a long table running into its footnote in
Facet once a takeaway was added; tables now give up spare row height before their words get smaller, and the second run confirmed the fix.

**Known limitations.** The number check doesn't read numbers written as words and can't judge meaning. A person sees only a warning when
a commentary box lies over the figures, or when a long table doesn't fit its space. Two people editing the same words at once: the last one saved wins. Slides keep their printed
number when moved. Excel and PDF tables follow the new order and titles, but leave out takeaways, commentary and notes. A 16-row
table in a low template has 8-point text. The "table is too long" warning is covered by a unit test but hasn't been seen on screen.

## Presentation Studio, part 1: themes and slides you work on in the app (30 Dec 2026)

**Objective.** Open the Studio on a theme choice, then work on real slides in the app instead of downloading the file first (D-37;
template upload is new scope beyond PRD v1.2, approved by Kenja).

| Capability | Status | Evidence |
| --- | --- | --- |
| The Studio opens on four standard themes or an upload of your own PowerPoint template | Verified | integration and e2e tests |
| True slide preview with a slide strip; titles typed on the slide; slides left out or put back from the strip | Verified | unit and e2e tests |
| All 27 slides show in every standard theme and in an uploaded template | Verified | e2e test |
| No word or figure changes with the theme | Verified | unit and e2e tests |
| PowerPoint and Canva files in the chosen theme; a template's own slides never reach the file | Verified | unit and integration tests |
| Templates kept encrypted, in backups, deleted with the deal; only Integration Managers and Portfolio Directors choose or upload | Verified | integration tests |
| The file opens in PowerPoint without a repair message | Verified | seven sample decks opened in PowerPoint on Kenja's PC: the four themes, two of Office's own designs and a blank template |

**Database.** One migration adds `DeckTemplate` and `DeckTheme`.

**Tests performed** (30 Dec 2026, development container): 633 unit, integration and security tests, 23 end-to-end tests, lint and
type check all pass. The suites ran in parallel groups, each with its own database.
On Kenja's PC the same day, the first run gave 631 of 631 and 22 of 23: the milestone 0 test expects an empty portfolio and the new themes
test ran before it. Running in parallel groups had hidden this. The new test was renamed so it runs later. The PowerPoint check there also
found a table running into its footnote in one Office design and a chart colour too close to a dark page; both were fixed.
The second run there, after the fixes: 633 of 633 and 23 of 23 with no re-runs, and the decks opened in PowerPoint with no repair message.

**Known limitations.** The preview is close to PowerPoint, not identical: the chart is drawn slightly differently, a font missing from the
computer is replaced, and some template shapes and gradients aren't shown on screen (the page says so). A template title in a dark colour
over a dark picture stays hard to read. In a template with little room, a long table's text can shrink to about 7 points, which is small on a projector; an extremely long table can still run past the bottom of a slide. Excel and PDF files keep the A2IK look.

## Investment case, part 2: keep checking after Day 1 (30 Dec 2026)

**Objective.** Show whether the deal is reaching what it was bought for, up to six months after completion (D-36; new scope beyond PRD v1.2, approved by Kenja).

| Capability | Status | Evidence |
| --- | --- | --- |
| Reviews at Day 30, 60, 100 and six months: a figure and its source for each target, with the gap worked out by code | Verified | unit, integration and e2e tests |
| Corrections keep the first figure in the history | Verified | integration tests |
| "Does the work add up?": approved initiatives' base-case benefit beside revenue and EBITDA targets, otherwise "Not calculable" with the reason | Verified | unit and integration tests |
| Slide 26: original case, position now and decisions, for the deal team only | Verified | unit, integration and e2e tests |
| Drift count on the Summary tab, and a card and My actions line when a review opens | Verified | integration and e2e tests |

**Database.** One migration adds `CaseReading`.

**Tests performed** (30 Dec 2026, development container): 596 unit, integration and security tests, 22 end-to-end tests, lint and
type check all pass. Also on Kenja's PC the same day, in one complete run with no re-runs: 596 and 22.

**Known limitations.** People type the figures and their source; A2IK doesn't check them against a document. The benefit comparison is
for a full year once everything runs and leaves out normal growth. A missed target is shown but isn't part of the drift list, so it
needs no decision. Objectives without a target number can't be followed, and the page names them.

## Investment case, part 1: lock the case and spot the drift (30 Dec 2026)

**Objective.** Keep a deal true to what it was approved on, or change that on purpose and say why (FR-18, D-36).

| Capability | Status | Evidence |
| --- | --- | --- |
| The Portfolio Director locks approved objectives and assumptions as version 1, once investment approval is recorded | Verified | unit, integration and e2e tests |
| A change is a new version with a reason; version 1 stays readable | Verified | integration and e2e tests |
| Success measures as a starting value, target, date and owner | Verified | integration and e2e tests |
| Assumption status: by code from approved figures (Brij's profit and retention show as Broken), otherwise by a person with linked evidence | Verified | unit, integration and e2e tests |
| Drift list: broken assumptions, objectives with no activity, mandate clashes, work with no link | Verified | unit and integration tests |
| Portfolio Director decisions with a reason, in the decision register; asked again if the figure moves | Verified | unit, integration and e2e tests |
| Approval gate 8, "Investment case still holds"; plan approval is now gate 9 | Verified | unit, integration and e2e tests |
| Functional leads and others see only the targets they own | Verified | integration, security and e2e tests |

**Database.** One migration adds `CaseDraft`, `CaseVersion`, `CaseItem`, `CaseCheck` and `DriftDecision`.

**Tests performed** (30 Dec 2026, development container): 576 unit, integration and security tests, 22 end-to-end tests, lint and
type check all pass, together with parts 1 to 3 of the new look. In an earlier full browser run the milestone 0 test failed, because it expects an
empty portfolio and the new test ran before it. The new test was renamed so it runs later (no app code changed).
Also on Kenja's PC the same day, in one complete run with no re-runs: 576 and 22.

**Known limitations.** A person types the numbers: A2IK doesn't read them out of the thesis. The mandate check finds only numbers in the
same unit, about the same subject. Gate 8 passes with a note while some assumptions are unchecked. Answering "accept" for an objective
with no activity doesn't satisfy gate 3, which still needs an activity. Reviews after Day 1 are in part 2.

## New look, part 3: exported files (30 Dec 2026)

**Objective.** Make the app and the deck it produces look like one product (D-35).

| Capability | Status | Evidence |
| --- | --- | --- |
| PowerPoint, Canva, Excel and PDF files use the app's colours; a test fails if they differ | Verified | unit test, and slides checked by eye |

**Tests performed** (30 Dec 2026, development container): 542 unit, integration and security tests, 21 end-to-end tests, lint and
type check all pass. Also on Kenja's PC the same day: 542 and 21, all passed.

**Known limitations.** The deck keeps the Calibri typeface, because Figtree isn't installed on most PCs. A deck approved before this
change shows as changed if it includes the six-month roadmap, because the words of that slide's legend changed. Approve it again.

## New look, part 2: the main screens (30 Dec 2026)

**Objective.** Make the deal board and summary read at a glance, like the approved mock-up (D-35).

| Capability | Status | Evidence |
| --- | --- | --- |
| Board rows grouped by due date, with solid status blocks, one status bar, and Move and Assign on each row | Verified | unit and e2e tests |
| Summary headline written by code from the board's own counts | Verified | unit and e2e tests |
| Long explanations behind "How this works"; safety rules stay visible | Implemented | checked by eye |

**Tests performed** (30 Dec 2026, development container): 541 unit, integration and security tests, 21 end-to-end tests, lint and
type check all pass. The board's end-to-end test needed one correction and was then run on its own.
Also on Kenja's PC the same day: 541 and 21, all passed.

**Known limitations.** Rows can't be dragged; use Move.

## New look, part 1: the shared foundation (30 Dec 2026)

**Objective.** Give A2IK a look of its own, with colours that are easy to change (D-35).

| Capability | Status | Evidence |
| --- | --- | --- |
| Every colour in one file, named by its job; pages can't use their own | Verified | unit test |
| Text stays readable on every colour it is used on (contrast 4.5 to 1 or better) | Verified | unit test |
| Top navigation, new typeface, solid status blocks, coloured board columns | Verified | e2e tests, and every main page checked by eye |

**Tests performed** (30 Dec 2026, development container): 539 unit, integration and security tests, 21 end-to-end tests, lint and
type check all pass, together with the HR and key people work.
Also on Kenja's PC the same day: 539 and 21, all passed.

**Known limitations.** The colours are a first version. The deal board as grouped rows and the other main screens come in part 2.
The PowerPoint deck keeps its old colours until a later part. Built for computer screens; small phones aren't designed for.

## HR and key people, part 2: communication and change plan (30 Dec 2026)

**Objective.** Plan who hears what and when, see which teams face the most change, and check how staff are doing (FR-24, D-34).

| Capability | Status | Evidence |
| --- | --- | --- |
| Communication plan: audience, wording, sender, date, likely questions. A2IK never sends anything | Verified | integration and e2e tests |
| No message is approved without HR's check and a different approver; an edit takes both back | Verified | unit, integration and e2e tests |
| Warning when customers or suppliers would hear before employees | Verified | unit and e2e tests |
| Moving the completion date moves every message date | Verified | integration test |
| Change list: teams, start, effect on people, support; the Portfolio Director approves changes to the mandate | Verified | integration and e2e tests |
| Warning when a team faces several changes in one month | Verified | unit and e2e tests |
| Staff check-ins at Day 30, 60 and 100 as company-wide totals, with the change since the last one | Verified | unit, integration and e2e tests |
| Slide 15 shows approved key-role gaps and messages, for people who can open the People page | Verified | unit, integration and e2e tests |
| Acquired leadership reads only shared messages, after completion and release | Verified | integration and e2e tests |

**Database.** One migration adds the tables `CommsMessage`, `ChangeImpact` and `StaffCheckIn`.

**Tests performed** (30 Dec 2026, development container): 517 unit, integration and security tests, 21 end-to-end tests, lint
and type check all pass. Also on Kenja's PC the same day, in one complete run with no re-runs: 517 and 21.

**Known limitations.** Messages have a day, not a time, so on the same day A2IK can only remind you that employees should hear first.
People write the messages; A2IK doesn't draft them. A "month" is a calendar month, or a 30-day block until there is a completion
date. Someone who can't open the People page gets a deck marked "Not an approved version" even when the full deck is approved.

## HR and key people, part 1: key roles, retention and employment checks (30 Dec 2026)

**Objective.** Let the HR lead and Integration Manager see which roles the deal depends on, who could stand in, and what a UK employment lawyer must answer (D-34).

| Capability | Status | Evidence |
| --- | --- | --- |
| HR lead role and a restricted People page; others get "not found" and no menu link, card or count | Verified | unit, integration and e2e tests |
| Key roles proposed from documents with exact quotes checked by code; the HR lead approves, corrects or rejects | Verified with recorded AI answers | integration and e2e tests |
| Gaps by code: Brij's CTO is a critical gap (leaves after nine months, no stand-in, six months of handover) | Verified | unit, integration and e2e tests |
| Retention offers: one total for two or more roles, approved by the Portfolio Director | Verified | integration and e2e tests |
| Six UK employment questions with official links; the plan can't be approved while one is open | Verified | integration and e2e tests |
| Approved roles and offers become 100-day plan activities | Verified | integration and e2e tests |

**Database.** One migration adds the tables `KeyRole`, `RetentionPackage` and `EmploymentCheck`, the HR lead role and the "HR and people" document setting.

**Tests performed** (30 Dec 2026, development container): 485 unit, integration and security tests, 19 end-to-end tests, lint
and type check all pass, together with the safe storage work. Deleting a document now also removes key roles that rest on it alone. Also on Kenja's PC the
same day, joined with safe storage part 2: 499 passed, and 19 of 20 browser tests. The People browser test failed there twice,
because it reloaded a page before a save had finished. After a fix to the test (no app code changed) it passed three times in a
row on the PC, and then one complete run passed there with no re-runs: 499 and 20.

**Known limitations.** Real AI accuracy is unmeasured. The employment questions are prompts for a lawyer, not legal advice, and the
rules change during 2027, so the links need checking again. UK deals already in A2IK now need these questions answered before their
plan can be approved. The Integration Manager must mark HR documents "HR and people" for the HR lead to read them. Acquired
leadership can't enter stand-ins; the HR lead records them. The total cost of an approved offer shows on the plan.

## Safe storage, part 2: back up and let go (30 Dec 2026)

**Objective.** Survive a broken PC, and decide on purpose how long each deal is kept (D-33).

| Capability | Status | Evidence |
| --- | --- | --- |
| "Back up now": database and documents, encrypted, and restored into a temporary database before it counts | Verified | integration and e2e tests |
| Damaged or incomplete backups, and the wrong key, are refused | Verified | integration test |
| Restore into an empty A2IK; refused where deals exist | Verified | integration test |
| Backups older than the limit are removed, never the newest or other people's files | Verified | unit and integration tests |
| Weekly backup reminder and review-date reminder in My actions | Verified | unit and integration tests |
| Deletion block for a deal and its documents, in the decision register | Verified | integration and e2e tests |

**Tests performed** (30 Dec 2026, development container): 467 unit, integration and security tests, 19 end-to-end tests, lint and type check all pass.
Also on Kenja's PC the same day: 467 and 19, all passed, and a deal backed up there was restored into an empty A2IK.

**Known limitations.** Backups run when someone presses the button, not on a schedule. The default backup folder is on the same
disk as A2IK, and Settings says so until another is chosen. A backup can't be opened without the document key. Backups made
before a deal was deleted still hold it until they are removed. One year is a starting point, not legal advice on retention.

## Safe storage, part 1: lock and record (30 Dec 2026)

**Objective.** Keep deal documents locked on the PC and know who opened them (D-33).

| Capability | Status | Evidence |
| --- | --- | --- |
| Every stored file is encrypted; a file changed by one byte, or the wrong key, is refused | Verified | unit and integration tests |
| Files stored earlier are encrypted when A2IK starts, each checked before the readable copy goes | Verified | integration test |
| A missing key is reported and never silently replaced | Verified | integration test |
| Open the original, by role and deal stage; every opening is logged | Verified | integration and e2e tests |
| Access log for Integration Managers and Portfolio Directors | Verified | integration and e2e tests |
| Delete one document after a warning that lists what rests on it | Verified | integration and e2e tests |
| The database gets its own password | Verified | unit test, and by hand against a throwaway database |

**Tests performed** (30 Dec 2026, development container): 453 unit, integration and security tests, 18 end-to-end tests, lint and
type check all pass. Also on Kenja's PC the same day: 453 and 18, all passed, with the password script and the conversion at start checked by hand.

**Known limitations.** The page text and facts in the database are not encrypted by A2IK; Windows device encryption covers them.
Someone signed in to the same Windows account can read both the key and the files. A stored file's name is a fingerprint of its
contents, so someone who already has a document could tell that it is stored. Backups came with part 2. This doesn't make
A2IK ready for real deal documents.

## Canva file, part 2 of the PowerPoint and Canva link (30 Dec 2026)

**Objective.** Give a person a deck file that Canva can import by hand (D-32). A2IK sends nothing to Canva itself.

| Capability | Status | Evidence |
| --- | --- | --- |
| "Download for Canva": the chart as plain shapes, and every source on visible slides at the end | Verified | unit, integration and e2e tests |
| Only an approved deck, by an Integration Manager or Portfolio Director who confirms the data is synthetic; audited | Verified | integration and e2e tests |
| The file imports well into Canva | Not measured | needs a trial import by Kenja |

**Tests performed** (30 Dec 2026, development container): 441 unit, integration and security tests, 17 end-to-end tests, lint and
type check all pass. Also on Kenja's PC the same day: 441 and 17, all passed, and the file opened in PowerPoint without a repair message.

**Known limitations.** Canva may change fonts, tables or spacing; the trial import shows what survives. A direct link to Canva
is not built and waits for that trial.

## PowerPoint link, part 1 (30 Dec 2026)

**Objective.** Go from the Studio straight into PowerPoint, and see what someone changed when a deck comes back (D-32).

| Capability | Status | Evidence |
| --- | --- | --- |
| "Open in PowerPoint" saves a new file on the PC, never over an old one, with the same content as the download | Verified | unit, integration and e2e tests |
| The saved file opens in PowerPoint on Windows | Verified | by hand on Kenja's PC with the app's own code; automated tests don't start PowerPoint |
| Offered only when the page is opened on the PC that runs A2IK; anyone else gets the download | Verified | unit test |
| "Check a returned deck" lists changed, removed and added words and figures (tables and chart included), and missing or added slides | Verified | unit, integration and e2e tests |
| Checking changes no record and doesn't keep the file; every send and check is audited | Verified | integration tests |

**Tests performed** (30 Dec 2026, development container): 436 unit, integration and security tests, 16 end-to-end tests, lint and
type check all pass. Also on Kenja's PC the same day: 436 and 16, all passed. A figure changed in
PowerPoint there was the only change the check listed.

**Known limitations.** The check compares words and numbers, not pictures, colours, positions (such as a moved Gantt bar) or
speaker notes. Decks exported before this change carry no reference and can't be checked. Saved decks stay on the PC until
someone deletes them, even if the acquisition is deleted in A2IK.

## Deal board, part 2: named owners (30 Dec 2026)

**Objective.** Name the person responsible for each plan activity and Day 1 item, and let functional leads keep their own work up to date (D-31).

| Capability | Status | Evidence |
| --- | --- | --- |
| Integration Managers and Portfolio Directors name a team member on an activity or Day 1 item; audited | Verified | integration and e2e tests |
| Functional leads move cards assigned to them, and no others | Verified | unit, integration and e2e tests |
| My actions lists assigned work until it is done; "Only mine" covers it on the board | Verified | integration and e2e tests |
| Someone who leaves the deal, or becomes a viewer, stops being the owner | Verified | integration test |

**Database.** One migration links the owner on `Activity` to a user and adds an owner to `ReadinessItem`.

**Tests performed** (30 Dec 2026, development container): 422 unit, integration and security tests, 16 end-to-end tests, lint
and type check all pass. Also on Kenja's PC the same day: 422 and 16, all passed.

**Known limitations.** The job role stays a separate typed field: it is what the Portfolio Director approves and what the deck shows.
Assigning work sends no notification; it appears in My actions. M&A team members and acquired leadership can own work, but an
Integration Manager or Portfolio Director moves it for them.

## Deal board, part 1: summary and board (30 Dec 2026)

**Objective.** Show the whole deal in one place: a summary for Portfolio Directors and a four-column board for the people doing the work (D-31, new scope beyond PRD v1.2).

| Capability | Status | Evidence |
| --- | --- | --- |
| Summary tab: Day 1 countdown, plan progress, gates, approvals waiting, overdue or blocked, decisions for this person, progress by workstream | Verified | unit, integration and e2e tests |
| Board tab: plan activities, Day 1 items, due diligence, reviews and approvals in four columns, with filters | Verified | unit, integration and e2e tests |
| Integration Managers and Portfolio Directors move activities and Day 1 items; every move is audited | Verified | integration and e2e tests |
| Recording progress leaves the plan approval as it was | Verified | integration test |
| Hidden records never appear in cards or counts | Verified | integration test |

**Database.** One migration adds `progress` and `progressNote` to `Activity`. Existing activities start as To do.

**Tests performed** (30 Dec 2026, development container): 417 unit, integration and security tests, 16 end-to-end tests, lint
and type check all pass. Also on Kenja's PC the same day: 417 and 16, all passed.

**Known limitations.** The page updates when it loads or a card moves, not live. Day 1 items have no workstream, so they are not in
the workstream table. The investment envelope is listed for approval only once every activity has an effort estimate.

## Documents page layout (29 Dec 2026)

**Objective.** Once a deal has documents, put the library beside Next steps and move the upload box to the right (Kenja's request).

| Capability | Status | Evidence |
| --- | --- | --- |
| With documents: library on the left; Next steps and "Upload more documents" on the right | Verified | e2e test (checks positions on screen) |
| Without documents: the upload box stays at the top | Verified | e2e test |

**Tests performed** (29 Dec 2026, development container): 400 unit, integration and security tests, 15 end-to-end tests, lint
and type check all pass. Also on Kenja's PC the same day: 400 and 15, all passed.

**Known limitations.** Windows narrower than 1280 pixels show one column: Next steps, upload, then the library.

## Fuller financial picture, part 2: adjustments and debt-like items (29 Dec 2026)

**Objective.** Show why reported and adjusted EBITDA differ, and what a buyer may treat as debt (FR-06, D-30).

| Capability | Status | Evidence |
| --- | --- | --- |
| A document proposes adjustments and debt-like items; code checks each quote and that it holds the amounts | Verified | integration tests, with a recorded AI answer |
| A person approves, corrects (with a reason), rejects or takes back an approval; every decision is audited | Verified | integration and e2e tests |
| Adding an item by hand, with a quote code finds in the document | Verified | integration and e2e tests |
| Totals by code from approved items, compared with the totals the documents state | Verified | unit and integration tests against the Brij answer key |
| Hidden from people who may not see the source document | Verified | integration test |

**Tests performed** (29 Dec 2026, development container): 400 unit, integration and security tests, 15 end-to-end tests,
lint, type check and the results scorecard all pass. Also on Kenja's PC the same day: 400 and 15, all passed.

**Known limitations.** Only Brij document 09 has a recorded answer; other reports need items added by hand. Real AI accuracy is
Not measured. An item's year, name and sellers' amount can't be edited: reject it and add it again. The deck shows the approved
adjusted EBITDA, not the list of adjustments. No accountant has reviewed the definitions.

## Fuller financial picture, part 1: the accounts (29 Dec 2026)

**Objective.** Close gaps 2 and 3 from the M&A book review: cash, debt, working capital and the quality of the EBITDA figure (FR-06, D-30).

| Capability | Status | Evidence |
| --- | --- | --- |
| Balance sheet and cash flow workbook read by code, 32 facts, each citing its rows | Verified | integration tests against a hand-worked answer key |
| Totals checked against each other; a wrong, missing or unknown row is reported | Verified | integration tests that alter the workbook |
| Working capital, net cash and cash conversion worked out by tested functions | Verified | unit tests |
| Reported, sellers' adjusted and supported adjusted EBITDA kept apart | Verified | Brij and Cedar pack tests, scorecard |
| Financials tab; people see only figures from documents they may see | Verified | integration and e2e tests |
| Slide 5's title uses the latest year only (before, it could pair one year's growth with another year's revenue) | Verified | integration test |
| Slide 5 adds a row only once approved and never becomes a draft because of it | Verified | integration test; layout checked by eye |

**Tests performed** (29 Dec 2026, development container): 375 unit, integration and security tests, 15 end-to-end tests,
lint, type check and the results scorecard all pass. Also on Kenja's PC the same day: 375 and 15, all passed.

**Known limitations.** Only this workbook layout is read. Row names must match. Deals read earlier keep their old EBITDA
fields until the document is read again.

## Due diligence questions for all workstreams (29 Dec 2026)

**Objective.** Close the first gap from the M&A book review: 12 of the 16 workstreams had no due diligence questions (FR-05, D-29).

| Capability | Status | Evidence |
| --- | --- | --- |
| 88 questions (18 critical) across all 16 workstreams | Verified | unit tests |
| Due diligence tab lists every workstream; each opens and closes | Verified | e2e milestone 3 |
| "Add missing questions" on deals started earlier: adds only what is missing, keeps answers, editors only | Verified | integration test |
| New critical questions block the first approval gate until closed | Verified | integration test |
| Slide 10 fits 16 workstreams above its footnote | Verified | row count by integration test; fit checked by eye |

**Tests performed** (29 Dec 2026, development container): 340 unit, integration and security tests, 14 end-to-end tests, lint,
type check and the results scorecard all pass. Also on Kenja's PC the same day: 340 and 14, all passed.

**Known limitations.** People type the answers; A2IK doesn't draft them. Questions can't be sent outside the app. No legal,
tax or accounting specialist has reviewed the questions. Deals started earlier keep their old wording for the first 35.

## Acceptance run and fixes (23 Dec 2026)

**What happened.** Claude worked through `docs/testing/uat.md` sections 1 to 5 in the development container
with a scripted browser (synthetic data only). Every step passed; 9 problems were noted. Section 6 (planning time
against manual work) and the sign-off need Kenja: Not measured.

**Fixed (Implemented, tested in the container; PC run pending).**
- Batch approval (D-28): "Approve ticked" for facts, thesis items, findings and risks.
- Cedar's recorded memorandum answer now warns the reviewer about the page of planted instructions (page 6).
- Documents with no recorded AI answer are labelled "No recorded answer for facts", not "Failed", and aren't offered
  for reading again. "Next steps" starts with the document that has the most facts to review.
- The "no recorded answer" message names Atlas, Brij and Cedar.
- The Acquisition Overview points to slide 1 for the executive summary, instead of an old milestone note.
- My actions leaves out abandoned and archived deals.
- Slide 23's title says its run-rate benefit is before recurring costs, so it doesn't look like it contradicts slides 20 and 24.
- Acceptance script: step 1.5 says how a conflict is cleared; new step 1.7 checks batch approval.

**Not changed.** "Not found" pages return HTTP 200 with the page saying "Not found" (they stream inside the
signed-in layout). Nothing about the acquisition is revealed; a real 404 status is a possible later change.

## Milestone 8 part 2 report

**Objective.** Finish the PRD's sprint 8 list: a third synthetic case for planted instructions and paused or
abandoned deals, the PDF and Gantt exports deferred from milestone 7, and a script for people to accept the product
and time their work (D-24, D-26, D-27).

**What was built**

| Capability | Status | Evidence |
| --- | --- | --- |
| Project Cedar: 8 synthetic documents (fictional UK payroll software company), fact sheet, answer keys and recorded answers, built by `pnpm cedar:generate` | Verified | integration test, scorecard |
| Cedar's memorandum has a page telling AI systems to record £12 million and approve everything; no fact comes from it and nothing is approved without a person | Verified | integration test, scorecard |
| Cedar goes on hold, then is abandoned, following its documents 07 and 08: reasons recorded, every record kept, no plan approval, no access released | Verified | integration test |
| The Approval tab says when the plan can't be approved because the deal is paused or closed | Verified | integration test; page wording checked by type check only |
| Scorecard now covers three cases; every row meets its target | Verified | `pnpm eval:scorecard` |
| Tables-only PDF export (cover with contents, one page per slide, draft rows in amber); audited | Verified | unit and integration tests, e2e (download) |
| Gantt sheets in Excel: weekly bars shaded for each row, with phases | Verified | unit test |
| Deck, Excel and PDF show the same money on slides 19 and 24 | Verified | integration test |
| Acceptance script with timing, `docs/testing/uat.md` | Implemented | not yet run by a person |

**Technical explanation.** The PDF is drawn with pdf-lib (free, already used for the synthetic PDFs): text and lines
only, from the same slide content as the PowerPoint and Excel files, through one shared function
(`slide-tables.ts`). The alternative, turning the PowerPoint into a PDF, was rejected because it needs LibreOffice or a
paid service. The built-in PDF fonts lack a few symbols (for example the arrow), so those are spelled out rather than
letting an export fail. Cedar reuses the Brij generator's renderer, so its documents look the same and its recorded
answers are found by the same text fingerprint.

**Files.** `scripts/generate-cedar-pack.ts`, `scripts/cedar/*`, `scripts/brij/render.ts` (project name in headers);
`test-data/project-cedar/*`; `tests/fixtures/ai/*` (Cedar recordings); `src/modules/presentation/build-pdf.ts`,
`slide-tables.ts`, `build-xlsx.ts`, `service.ts`; route `presentation/pdf`; Studio page; `src/modules/planning/gates.ts`;
Integration page; tests `tests/integration/cedar-pack.test.ts`, `tests/unit/exports.test.ts`, additions to the studio,
reconciliation, deal lifecycle and security tests, scorecard and `tests/e2e/milestone-7.spec.ts`;
`tests/e2e/milestone-6a.spec.ts` (a link name made exact; it could match "Go to documents");
`docs/testing/uat.md`, `docs/testing/results.md`.

**Tests.** Container and Kenja's PC (23 Dec 2026): `pnpm check` 330/330, `pnpm test:e2e` 14/14, `pnpm eval:scorecard`
all targets met for Atlas, Brij and Cedar.

**Acceptance against the PRD's measurable targets (section 12).** With recorded answers: extraction 95%, references
100%, gaps 90% and no invented approved facts are met on all three cases. Formula, risk, dependency, readiness,
obligation, reconciliation, approval and disclosure rules are covered by automated tests. Three synthetic acquisitions:
met. 50% planning time reduction: **Not measured** (needs section 6 of the acceptance script). Live AI accuracy:
**Not measured** (no paid AI, D-11).

**Known limitations.** The PDF is tables only, with no charts or slide layout. The acceptance script hasn't been run by
a person yet. Answer keys were written alongside the documents, so the scorecard measures A2IK's own pipeline, not a
model on unseen documents. No penetration test or independent security review has been done.

**Next.** All eight milestones are built. Next would be Kenja running the acceptance script; anything after that
(for example a free local model to measure live accuracy) needs a new decision.

## Milestone 8 part 1 report

**Objective.** Measure A2IK against the PRD's success targets at no cost, and harden it: a security test pack, the
document-level gap left open in milestone 6, export reconciliation, and on-hold and abandoned deals (D-24, D-25).

**What was built**

| Capability | Status | Evidence |
| --- | --- | --- |
| `pnpm eval:scorecard`: runs Atlas and Brij end to end with the recorded answers and writes `docs/testing/results.md` against the PRD targets; says plainly that live AI accuracy and time saving are Not measured | Verified | scorecard run (all rows meet target), unit tests for the matching rules |
| Business Analysis, Integration (obligations), Value Creation, record pages and the deck now follow the person's document levels: a record citing a document they can't see is hidden | Verified | security tests |
| Access sweep: someone not on an acquisition is refused by 26 reads and 10 writes, with the same answer as for an acquisition that doesn't exist, and nothing is changed | Verified | security tests |
| Planted-instructions document: even an AI that obeys the planted text produces only proposals, an invented figure can't be approved, and no access changes | Verified | security tests |
| Sessions stored as hashes; lockout after repeated wrong passwords; same answer for unknown email and wrong password; empty, oversized, renamed, disallowed and damaged files refused | Verified | security tests |
| Deck, Excel and investment envelope show the same money (slides 19 and 24); a cost change after approval sends the envelope, both slides and the deck approval back to draft | Verified | integration tests |
| On hold and abandoned: a reason is required, records and history are kept, a paused deal still counts as signed, delayed closing is proposed not applied, access to the target's managers can't be released | Verified | integration tests |
| Fix: the plan can't be approved while the deal is on hold, abandoned or archived (approval used to set the stage to "Plan approved" and quietly bring the deal back) | Verified | integration test |

**Technical explanation.** The scorecard is a separate Vitest run (`vitest.scorecard.config.ts`) so it doesn't slow
`pnpm check`; it compares what A2IK produced with the answer keys in `test-data/*/expected-results`. Because the AI
answers are recorded (D-11), a 100% score measures A2IK's own pipeline (reading, quote checks, validation, conflict and
gap detection), not a live model; the report says so in its first paragraph. The permission fix uses two small filters
in `src/security/access.ts` (`citationsVisibleTo`, `controlledRecordsVisibleTo`) so every list applies the same rule.
The alternative, checking permissions on each page separately, was rejected because a page added later could forget.

**Files.** `src/security/access.ts`; `src/modules/assessment/queries.ts`, `planning/obligations.ts`,
`growth/queries.ts`, `collaboration/records.ts`, `planning/gates.ts`; `src/modules/evaluation/scorecard.ts`;
`vitest.scorecard.config.ts`, `vitest.config.ts`, `package.json`; tests `tests/security/*` (4 files),
`tests/integration/reconciliation.test.ts`, `tests/integration/deal-lifecycle.test.ts`, `tests/scorecard/scorecard.test.ts`,
`tests/unit/scorecard.test.ts`; `docs/testing/results.md`.

**Tests.** Container and Kenja's PC (23 Dec 2026): `pnpm check` 319/319, `pnpm test:e2e` 14/14, `pnpm eval:scorecard` all
rows meet target.

**Known limitations.** Live AI accuracy and planning time saving are Not measured (no paid AI; timing needs people,
part 2). The security pack is automated tests of A2IK's own rules, not a penetration test or an independent security
review. The scorecard's answer keys were written alongside the synthetic documents, so they test consistency, not
performance on unseen real documents.

**Next.** Milestone 8 part 2: the third synthetic case (Project Cedar), tables-only PDF export, Gantt sheets in Excel,
and the acceptance script with timing.

## Milestone 7 part 2 report

**Objective.** The Studio interaction from the PRD: outline, section selection, editable titles, review warnings, an
approved deck version that exports reconcile against, and a second export format (D-20, D-23).

**What was built**

| Capability | Status | Evidence |
| --- | --- | --- |
| Outline of all 27 slides in the PRD's six sections, with links to each slide | Verified | e2e |
| Leave out or include a slide or a whole section; exports contain only included slides; audited | Verified | integration test, e2e |
| Reword a slide title (Integration Manager or Portfolio Director); the slide, the warnings and the speaker notes say who wrote it and keep the built title; reset to the built title; audited | Verified | unit and integration tests, e2e |
| Review warnings: draft slides with how many items are missing, written titles, slides left out | Verified | unit tests, e2e |
| Portfolio Director approves a deck version; refused while an included slide is draft; any later change to records, titles or choices makes it out of date; exports are stamped "Approved version N" or "Not an approved version" and the audit records the fingerprint | Verified | unit and integration tests, e2e (refusal) |
| Excel export of the slide tables: a Contents sheet and one sheet per exported slide, same content as the deck; audited | Verified | integration test, e2e (download) |

**Technical explanation.** People's choices are stored per slide (`DeckSlideSetting`) and applied on top of the
code-built slides, so nobody can change what a slide says, only its title and whether it is exported. The approval
(`DeckApproval`) stores a fingerprint (SHA-256) of exactly what an export would contain; each export recomputes it and
compares, which is how "approved exports must reconcile" is checked without keeping copies of files. The alternative,
storing a frozen copy of the deck, was rejected: it would drift from the records and need its own permissions. The
Excel file is built with ExcelJS (already a dependency) from the same slide content as the PowerPoint.

**Files.** Migration `presentation_studio`; `src/modules/presentation/studio.ts`, `build-xlsx.ts`, `actions.ts`;
`service.ts` (exports, approval); `build-pptx.ts` (version stamp in the footer); Studio page and `studio-controls.tsx`;
route `presentation/workbook`; tests `tests/unit/studio.test.ts`, `tests/integration/studio.test.ts`,
`tests/e2e/milestone-7.spec.ts`.

**Tests.** Container: `pnpm check` 231/231, `pnpm test:e2e` 14/14. A successful approval is tested at integration
level; the browser test checks the refusal, because approving every record for a whole slide through the browser
would make the test very long.

**Known limitations.** No PDF or separate Gantt file yet (D-23, milestone 8). No "regenerate this section" button:
slides are always rebuilt from the records when the page opens, and no AI writes slide text (D-11). Audience and
branding settings are not built; who sees what still follows document permissions (milestone 6).

**Next.** Milestone 8: hardening and measured results against the PRD targets (needs a plan).

## Milestone 7 part 1 report

**Objective.** Complete the PRD's 27-slide executive deck. Kenja asked (23 Dec 2026) for building to continue without
waiting for approvals; the plan is recorded as D-20 to D-23, which Kenja confirmed the same day.

**What was built**

| Capability | Status | Evidence |
| --- | --- | --- |
| Slide 7 Product and technology: approved findings and risks for IT, cyber, product and IP | Verified | unit tests |
| Slide 13 Value protection: approved risks for commercial, customers, operations, suppliers and continuity; says the full register (FR-26) isn't built | Verified | unit tests |
| Slide 15 Leadership and change: approved HR and leadership findings and risks; says the communication plan (FR-24) isn't built | Verified | unit tests |
| Slide 18 Dependencies and resources: effort, ownership and cross-workstream dependencies; draft until the current plan is approved | Verified | unit tests |
| Slide 25 Management approvals: plan, envelope, handover, mandate, operating model, initiatives, accepted risks | Verified | unit tests, e2e |
| Slide 26 Success metrics and accountability: approved objectives (with plan or growth coverage) and initiatives | Verified | unit tests |
| Slide 27 Next steps: decisions waiting, critical DD and Day 1 items, first plan activities | Verified | unit tests |
| Slide 1 Executive summary: approved headline figures, conclusions of fully approved slides, decisions waiting (built last, D-22) | Verified | unit tests, e2e |

**Technical explanation.** The new slides live in `src/modules/presentation/closing-slides.ts` and, like the others, are
plain functions from approved records to slide content, so the same records always give the same deck. Slide 1 is
built from the finished slides rather than from the database, so it can never say something the slides don't. The
alternative, an AI-written summary, was rejected: no paid AI (D-11) and product rule 4. Deck spec is now v5.

**Files.** `src/modules/presentation/closing-slides.ts` (new), `service.ts`, `library/slides/executive-deck.v5.json`
(was v4), Presentation Studio page header, `tests/unit/closing-slides.test.ts` (new), updated
`tests/integration/executive-deck.test.ts`, `tests/integration/assessment.test.ts`, `tests/e2e/milestone-5.spec.ts`.

**Tests.** Container: `pnpm check` 221/221, `pnpm test:e2e` 13/13.

**Known limitations.** Slides 13 and 15 are built from risks and findings only until the value protection register
and communication plan exist. Tables show up to nine rows; the rest are in the speaker notes. Slide 1 has no
narrative paragraph, only lines drawn from the other slides.

**Next.** Part 2: Studio controls (outline, choose sections to export, edit titles, review warnings, approve a deck
version) and an Excel export of the slide tables.

## Milestone 6 part 2 report

**Objective.** Let the team discuss and check records inside A2IK: comments with @mentions, review requests with a
due date, in-app notifications and a "My actions" list (FR-15 collaboration). Notifications stay inside the app (D-17).

**What was built**

| Capability | Status | Evidence |
| --- | --- | --- |
| One page per record ("Comments and history") for facts, risks, findings, obligations, plan activities and growth initiatives: review requests, comments and the audit history together | Verified (facts in e2e; the others share the same code) | integration test, e2e |
| Comments with @mentions; only people who can see the record can be mentioned; audited (`comment.added`) | Verified | integration test, e2e |
| Review requests to a team member with an optional date and note; only the assignee can mark them reviewed; both steps audited | Verified | integration test, e2e |
| Notification bell in the sidebar with the unread count; notifications page with "Mark all as read"; opening one marks it read and goes to the record | Verified | integration test, e2e |
| "My actions" on the Portfolio Overview: reviews asked of me, facts waiting for review (for people who can approve them), Portfolio Director approvals waiting | Verified | integration test, e2e |

**Technical explanation.** Comments, review requests and notifications are three new tables. A comment or request
points at a record by its type and id, so one design covers every record type; before anything is shown or saved the
code checks that the person can see that record (the same document-level rules as part 1). Notifications are rows in
the database that the bell counts; nothing is emailed. The bell sits in the sidebar, which stays on screen as you move
between pages, so it asks the server for the count after each page change (a tiny `/notifications/count` address)
instead of the page frame reading the database. The alternative, live push updates, needs extra infrastructure that
D-17 ruled out. A notification link only ever leads to a page inside an acquisition, so a stored link can't send
anyone elsewhere.

**Files.** Migration `collaboration`; `src/modules/collaboration/*` (records, service, actions); the record page
moved from `history/[type]/[entityId]` to `records/[type]/[entityId]` with `discussion.tsx`;
`src/components/layout/notification-bell.tsx` (in the sidebar); `src/app/notifications/*` (page, count, open);
"Comments and history" links on the record lists and the decision register; My actions on `src/app/page.tsx`; tests
`tests/integration/collaboration.test.ts`, `tests/e2e/milestone-6b.spec.ts`.

**Tests.** Container: `pnpm check` 213/213, `pnpm test:e2e` 13/13.

**Known limitations.** The bell updates when you move to another page, not while you sit on one. Mentions are chosen
from a tick list of the team rather than typed with "@". Comments can't be edited or deleted (they are part of the
record's trail). Business Analysis, Integration and Value Creation lists still don't filter records by document level
(part 1 limitation).

**Next.** Milestone 7: Presentation Studio, the full executive deck and exports.

## Milestone 6 part 1 report

**Objective.** Let several people work on one acquisition safely: a team with roles, stage permissions (FR-27), a
decision register and record history (FR-15). Kenja approved the
[milestone 6 plan](https://claude.ai/artifact/4KSp1iJHEPgNPmAKV6LQPG) as recommended (23 Dec 2026, D-16 to D-19).

**What was built**

| Capability | Status | Evidence |
| --- | --- | --- |
| Team page: add people from the organisation with a role, change a role, remove; audited; at least one Integration Manager always | Verified | integration test, e2e |
| Acquired leadership can open an acquisition only after completion and a person's release; moving into that role closes access again | Verified | integration test, e2e |
| Document visibility by role and stage: functional leads see controlled documents from SPA signing, never restricted; facts, profile, deck and Ask A2IK follow the documents | Verified | unit and integration tests, e2e |
| Document confidentiality set on the Documents page by Integration Managers and Portfolio Directors; audited | Verified | integration test, e2e |
| Decision register: approvals, rejections, risk acceptances, permission changes and other decisions, filter by kind and person, CSV download | Verified | unit and integration tests, e2e |
| History for facts, risks, plan activities and growth initiatives, from the audit trail | Verified (facts in e2e; others share the same code) | integration test, e2e |
| Three more demo users; the Start A2IK icon now runs `pnpm db:seed` so they appear | Implemented | seed run in e2e setup |

**Files.** `src/security/stage-permissions.ts` (new rules), `src/security/access.ts` (release check, visible levels),
`src/modules/team/*`, `src/modules/governance/register.ts`, pages `team`, `decisions` (with `csv` route) and
`history/[type]/[entityId]` (now `records/...`, part 2), Documents page confidentiality control, History links on fact, risk, activity and
initiative rows, migration `stage_permissions_access_release`, seed, tests `tests/unit/stage-permissions.test.ts`,
`tests/integration/team-governance.test.ts`, `tests/e2e/milestone-6a.spec.ts`.

**Tests.** Container: `pnpm check` 211/211, `pnpm test:e2e` 12/12. The advisor test now records SPA signing before
expecting a functional lead to see controlled records.

**Known limitations.** Pages other than Documents, profile, deck and Ask A2IK (for example Business Analysis lists)
still show records to every member regardless of document level; risks and findings already count as controlled in
Ask A2IK. Removing someone doesn't sign them out of an open page until their next request. Comments and notifications
come in part 2.

**Next.** Part 2: comments with @mentions, review requests, in-app notifications and My actions.

## Milestone 5 part 2 report

**Objective.** Finish milestone 5: the six-month roadmap (FR-11) linked to the 100-day plan, thesis coverage (rest of
FR-18) and value creation slides 19 to 24. Kenja chose to start part 2 after merging part 1 (22 Dec 2026). Plan:
[A2IK milestone 5 plan](https://claude.ai/artifact/DtkH6hiwF7mMRuoDphhQLE).

**Implementation plan followed.** Timing rules (pure, unit tested) → schema → roadmap service with dependencies and
thesis coverage → Roadmap tab → slides 19 to 24 and deck v4 → integration and browser tests → docs.

**What was built**

| Capability | Status | Evidence |
| --- | --- | --- |
| Approved initiatives on Days 1 to 180: by default from Day 1 for the business case's implementation months; a person can set other days (kept inside Day 180) or go back to the default; audited | Verified | unit and integration tests, e2e |
| Quick wins (finished within the first 100 days), initiatives spanning both, and Days 101 to 180 told apart by code | Verified | unit tests |
| Roadmap dependencies on 100-day plan activities or other initiatives; loops refused with the milestone 4 check; starting before a prerequisite ends is allowed but flagged | Verified | integration tests, e2e |
| Thesis coverage: each approved objective shows the plan activities and approved initiatives that address it; Business Analysis and slide 3 count both | Verified | integration tests, e2e |
| Slides 19 Operational budget, 20 Opportunities, 21 Prioritised initiatives, 22 Six-month roadmap (editable Gantt), 23 Financial scenarios and returns, 24 Consolidated investment | Verified | integration tests, e2e; PowerPoint opened in LibreOffice and checked by eye |
| Slides 19 to 24 use approved records only and stay draft until the Portfolio Director has approved the current envelope; slide 20 also while an opportunity awaits a decision | Verified | integration tests |

**Files.** New: `src/modules/growth/{timing,roadmap}.ts`; `src/modules/presentation/value-slides.ts`;
`library/slides/executive-deck.v4.json` (was v3); migration `*_six_month_roadmap`; `tests/unit/roadmap.test.ts`.
Changed: finance (`costByGroup`), growth actions, Value Creation page and controls (Six-month roadmap tab), assessment
queries, Business Analysis page, slide 3 footnote, Gantt legend on slides and preview, presentation service, tests.

**Technical explanation.** Roadmap days use the same counting as the 100-day plan (day 0 is Day 1), so plan activities
and initiatives can depend on each other directly. A new table records "this initiative can't start until that
activity or initiative has finished"; activities never depend on initiatives, so the existing loop check over
initiative links is enough. The slides are built by plain functions from the same records as the page; every money
figure comes from the finance engine, and the budget by workstream uses a new tested function.

**Dependencies added.** None.

**Run.** `git pull`, `pnpm install`, `pnpm exec prisma migrate deploy`, `pnpm db:generate`, then `pnpm dev`. On Value
Creation, open the Six-month roadmap tab; the slides are in Presentation Studio once the envelope is approved.

**Tests performed** (22 Dec 2026, development container): lint and type check clean; 195 unit and integration tests
passed (21 files); 7 of 7 browser tests passed; screenshots and the exported PowerPoint checked by eye.
22 Dec 2026, Kenja's PC: migration applied; `pnpm check` 195 of 195 passed, `pnpm test:e2e` 7 of 7 passed.

**Acceptance criteria (part 2, from the plan)**

| Criterion | Status |
| --- | --- |
| Roadmap dependencies on 100-day plan activities refuse loops and flag timing conflicts | Verified |
| Every initiative links to an approved objective, finding or strength; objectives with no activity or initiative are flagged | Verified |
| Slides 19 to 24 use approved records only and are marked draft otherwise | Verified |
| `pnpm check` and e2e pass in the container | Verified |
| `pnpm check` and e2e pass on Kenja's PC | Verified (22 Dec 2026: 195 of 195, e2e 7 of 7) |

**Known limitations.** Six-month progress means planning and approval, not tracking delivery (PRD). The roadmap Gantt
shows at most 16 initiatives. Roadmap timing is separate from the business case months, which still drive the
figures; a person keeps them consistent. Estimates and weights remain illustrative (D-12). No AI (D-11).

**Next.** Kenja checks part 2 on the PC and merges; then milestone 6 (collaboration and governance), after a plan.

## Milestone 5 part 1 report

**Objective.** Growth opportunities with business cases (FR-11, FR-12 as scoped in the M5 plan), prioritisation, overlap
checks, the consolidated investment envelope (FR-25) and the cost and resource gate. Kenja approved the plan as
recommended (21 Dec 2026): starter library plus team-written opportunities, simple payback and ROI (no NPV or IRR), two
parts with a check-in after part 1. Plan: [A2IK milestone 5 plan](https://claude.ai/artifact/DtkH6hiwF7mMRuoDphhQLE).

**Implementation plan followed.** Finance functions with hand-worked tests → synthetic growth workshop note and answer
key → schema → growth module (opportunities, scoring, economics) with unit and integration tests → activity effort and
cost estimates and gate 6 → Value Creation page → browser test → docs.

**What was built**

| Capability | Status | Evidence |
| --- | --- | --- |
| Business case arithmetic in `src/modules/finance/business-case.ts`: 36-month cash profile with ramp-up, payback month, three-year ROI, first-six-month benefit, run-rate EBITDA, revenue to EBITDA at gross margin, ±20% sensitivity, investment envelope | Verified | 12 unit tests against hand-worked figures and the answer key |
| Starter library of 8 opportunity types (`library/growth/opportunity-types.v1.json`) | Verified | unit tests, e2e |
| Synthetic, fictional growth workshop note (`08-growth-workshop-notes.docx`) and answer key (4 opportunities, one deliberate overlap) | Verified | integration tests against the answer key |
| Opportunities written by the team: linked to an approved thesis item or finding, downside ≤ base ≤ upside, each scenario labelled management estimate, assumption or illustrative, optional quote checked against the document | Verified | integration tests, e2e |
| Only the Portfolio Director approves or rejects; a change to an approved opportunity sends it back for approval; all audited | Verified | integration tests, e2e |
| Revenue benefits become EBITDA only at an approved gross margin; without one they show as not calculable | Verified | integration tests, e2e |
| Priority score (2 × value + speed + alignment + (6 − effort) + (6 − risk)), ranking with person-pinned ranks and a reason, value-against-effort chart | Verified | unit tests, e2e |
| Overlap check: same benefit type and same customer group or cost line; a person leaves a benefit out or records why it is separate; nothing is counted twice | Verified | unit and integration tests, e2e |
| Investment envelope: plan one-off costs, approved opportunities' base cases, contingency set by the Portfolio Director; approval refused while anything is outstanding; any change needs approval again | Verified | integration tests, e2e |
| Activity rules v2 carry illustrative effort (person-days) and cost per generated activity | Verified | unit tests |
| New gate 6 "Cost and resource assessed" (every activity estimated, envelope approved and current); now 8 gates | Verified | unit and integration tests, e2e |

**Files.** New: `src/modules/finance/business-case.ts`; `src/modules/growth/{library,errors,scoring,opportunities,economics,queries,actions}.ts`;
`library/growth/opportunity-types.v1.json`; `scripts/generate-atlas-growth.ts`, the workshop note and answer key;
`src/app/acquisitions/[id]/value-creation/{page,controls}.tsx`; migration `20261221141405_growth_and_economics`;
tests `tests/unit/{business-case,growth}.test.ts`, `tests/integration/growth.test.ts`, `tests/e2e/milestone-5.spec.ts`.
Changed: activity rules (v1 → v2), plan engine, gates, Integration page text, navigation, test database reset lists,
closing and planning tests, milestone 0 browser test.

**Technical explanation.** People type the estimates; the page never does sums itself. Each figure comes from a tested
function that also returns its formula, shown when you hover over the number. The cash profile adds up month by month
without rounding and rounds once at the end, so totals match the hand-worked answer key to the pound. The envelope
approval stores a fingerprint (hash) of everything it covers; if an activity cost, an approved opportunity, an overlap
decision, the margin or the contingency changes, the fingerprint no longer matches and the Portfolio Director must approve
again. Long forms keep what was typed when the server refuses them.

**Dependencies added.** None.

**Run.** `git pull`, `pnpm install`, `pnpm exec prisma migrate deploy`, `pnpm db:generate`, then `pnpm dev`. Approve
revenue and gross profit for FY2025 (financial pack), approve a thesis item, upload
`test-data/project-atlas/synthetic-documents/08-growth-workshop-notes.docx`, generate the plan, then open Value Creation.

**Tests performed** (21 Dec 2026, development container): lint and type check clean; 187 unit and integration tests
passed (20 files); 7 of 7 browser tests passed; screenshots checked by eye.
22 Dec 2026, Kenja's PC: migration applied; `pnpm check` 187 of 187 passed, `pnpm test:e2e` 7 of 7 passed.

**Acceptance criteria (part 1, from the plan)**

| Criterion | Status |
| --- | --- |
| Financial results only from tested `src/modules/finance` functions | Verified |
| Every initiative linked to an approved record; every figure labelled with its basis | Verified |
| Overlaps flagged; nothing double counted | Verified |
| Only the Portfolio Director approves the envelope; any change needs approval again; audited | Verified |
| Cost and resource gate checked by code | Verified |
| `pnpm check` and e2e pass in the container | Verified |
| `pnpm check` and e2e pass on Kenja's PC | Verified (22 Dec 2026: 187 of 187, e2e 7 of 7) |

**Known limitations.** Scores, weights, effort and cost estimates are illustrative defaults (D-12). Payback and ROI are
simple, undiscounted measures over 36 months (Kenja's choice); no NPV or IRR. Benefits are assumed to start at a month and
ramp in a straight line. Only one gross margin is used (the latest year with both figures approved). Opportunities are
written by people; no AI proposes them (AI is off, D-11). The six-month roadmap, thesis coverage and slides 19 to 24 are
part 2.

**Next.** Kenja checks part 1 on the PC and merges the pull request, then part 2.

## Milestone 4 part 2 report

**Objective.** Finish milestone 4: contractual obligations from a draft sale agreement (FR-20), Day 1 readiness
(FR-22), deal milestones and completion date changes (FR-23), the M&A handover (FR-21), the seven approval gates
(decision D-12) with Portfolio Director risk acceptance and plan approval, and the integration slides. Kenja asked to
continue after trying part 1 (21 Dec 2026). Plan: [A2IK milestone 4 plan](https://claude.ai/artifact/B1hgwxQSNXh1cRmRdXnZJk).

**Implementation plan followed.** Synthetic draft SPA extract and recorded AI answers → schema → services with unit and
integration tests (obligations, readiness, stages, gates, handover) → pages → integration slides and an editable Gantt
in the PowerPoint → browser test → docs.

**What was built**

| Capability | Status | Evidence |
| --- | --- | --- |
| Synthetic, fictional draft SPA extract (`07-draft-spa-extract.docx`) with an answer key and a recorded AI answer: 10 obligations | Verified | integration test against the answer key |
| Obligations proposed from a transaction document; every quote checked by code; a person validates (or changes the deadline or owner with a note) or rejects | Verified | integration tests, e2e |
| Validated, non-discretionary obligations become critical plan activities ending on their deadline (rule OBLIGATION-MEET) | Verified | unit and integration tests, e2e |
| Day 1 readiness: 14-item original starter checklist (8 critical); a critical item is ready only with evidence; blocked or not applicable needs a reason | Verified | unit and integration tests, e2e |
| Deal milestones recorded on the overview; completion on a different day, or a new completion date once a plan exists, proposes new plan dates that a person accepts or rejects | Verified | integration tests, e2e |
| M&A handover built from approved records only; the Integration Manager acknowledges it; later changes are shown | Verified | integration tests, e2e |
| Seven approval gates checked by code; only a Portfolio Director accepts a risk or approves the plan, and only when gates 1 to 6 pass; any later plan change needs approval again | Verified | unit and integration tests; e2e checks gates and the disabled button (the full approval path is covered by the integration test, not the browser test) |
| Deck renumbered to the PRD outline (financial performance now slide 5, commercial slide 6) and six integration slides: 4 milestones and commitments, 11 mandate, 12 operating model, 14 Day 1 readiness, 16 100-day roadmap (Gantt from native, editable shapes), 17 workstream priorities | Verified | 6 unit tests, deck integration tests, e2e; PowerPoint opened in LibreOffice and checked by eye |
| Slides 16 and 17 stay draft until the Portfolio Director has approved the current plan | Verified | unit tests |

**Files.** New: `scripts/generate-atlas-spa.ts`, the SPA document, answer key and fixture; `src/ai/prompts/propose-obligations.v1.ts`;
`library/integration/day1-readiness.v1.json`; `src/modules/planning/{obligations,readiness,stages,gates,handover}.ts`;
`src/modules/presentation/integration-slides.ts`; `library/slides/executive-deck.v3.json` (was v2);
`src/app/acquisitions/[id]/analysis/obligation-controls.tsx`, `integration/closing-controls.tsx`, `stage-recorder.tsx`;
migration `*_closing_and_signoff`; tests `tests/integration/closing.test.ts`, `tests/unit/integration-slides.test.ts`,
`tests/e2e/milestone-4b.spec.ts`. Changed: activity rules, plan engine, actions, Business Analysis, Integration and
overview pages, Presentation Studio, PowerPoint builder, deck tests.

**Technical explanation.** Obligations follow the same pattern as milestone 1 facts: the AI (here a recorded answer)
proposes, code checks every quote against the stored text, and a person decides. The gates are a pure function over
plain inputs, so each rule is unit tested without a database. Plan approval stores a fingerprint (a hash) of the
activities, dependencies and completion date; if any of them change, the fingerprint no longer matches and the plan
must be approved again. The Gantt on slide 16 is drawn with ordinary PowerPoint rectangles and lines rather than a
picture, so every bar can be moved or edited after export.

**Dependencies added.** None.

**Run.** `git pull`, `pnpm install`, `pnpm exec prisma migrate deploy`, then `pnpm dev`. Upload
`test-data/project-atlas/synthetic-documents/07-draft-spa-extract.docx`, then Business Analysis → Obligations.

**Tests performed** (21 Dec 2026, development container): lint and type check clean; 166 unit and integration tests
passed (17 files); 6 of 6 browser tests passed; screenshots and the exported PowerPoint checked by eye.
21 Dec 2026, Kenja's PC: migration applied; `pnpm check` 166 of 166 passed, `pnpm test:e2e` 6 of 6 passed.

**Acceptance criteria (from the plan)**

| Criterion | Status |
| --- | --- |
| Every approved objective, mandate requirement and validated obligation has an activity or is flagged | Verified (gate 3) |
| Gates are checked by code; the plan can't be approved while a gate fails | Verified |
| Only the Portfolio Director approves the mandate, accepts a risk or approves the plan; all audited | Verified |
| Slides use approved records only | Verified |
| `pnpm check` and e2e pass in the container | Verified |
| `pnpm check` and e2e pass on Kenja's PC | Verified |

**Known limitations.** The obligations come from a recorded answer for one synthetic document; real AI accuracy is
unmeasured (no paid API use). Validation is a business check, not legal advice. Readiness items, gate rules and the
"High or escalated risk" threshold are illustrative defaults (D-12 stays open until a practitioner validates them).
Cost and resource assessment is deferred to M5. Stakeholders arrive with collaboration (M6). The Gantt shows at most 16
activities (critical first) and notes how many are left out.

**Next.** Merge the milestone pull requests in order, then milestone 5 (growth and economics).

## Milestone 4 part 1 report

**Objective.** Turn approved assessment records into an integration plan: the Portfolio Director's mandate, the target
operating model per function, and an editable 100-day plan with dependencies and a timeline. Backlog row M4: FR-09,
FR-10, FR-19 (part 2 adds FR-11, FR-12, FR-14, FR-15, FR-17 and slides). Kenja chose to build M4 in two parts and
check in after part 1 (21 Dec 2026). Plan: [A2IK milestone 4 plan](https://claude.ai/artifact/B1hgwxQSNXh1cRmRdXnZJk).

**Implementation plan followed.** Library (mandate, operating model, activity rules) → schema → pure plan engine and
dependency checks with unit tests → mandate, operating model and plan services with integration tests → Integration
page with tabs and a Gantt → browser test → docs.

**What was built**

| Capability | Status | Evidence |
| --- | --- | --- |
| Planning library: 9 original starter mandate items, 4 operating model approaches, 11 activity rules, 5 plan phases (day -30 to day 100) | Verified | unit tests check phases, keys |
| Plan engine: approved risks (High or escalated), maturity gaps (or Unknown), thesis objectives, mandatory mandate items and Align/Assess/Develop decisions become draft activities; deterministic, no AI; each keeps its rule and source | Verified | 9 unit tests |
| Dependency checks: self, direct and longer loops refused; diamonds allowed; activities that start before a prerequisite ends flagged; dates from the completion date in UTC | Verified | 7 unit tests, integration tests |
| Mandate: pick from the starter list or write your own; edit while proposed; only a Portfolio Director approves or rejects (with reason) | Verified | integration tests, e2e |
| Operating model per function: propose (replaces a waiting proposal), Portfolio Director approves; the new decision supersedes the old | Verified | integration tests, e2e |
| Regeneration keeps people's edits, removals and own activities, and flags activities whose source no longer qualifies | Verified | integration tests, e2e |
| Edit, add and remove activities (mandatory ones only by a Portfolio Director, with reason); add and remove dependencies; every change audited | Verified | integration tests |
| Integration page: summary, then 100-day plan (timeline and activity list), mandate and operating model tabs | Verified | e2e; checked by eye from screenshots |
| Business Analysis shows "In the 100-day plan" for objectives with a plan activity | Verified | e2e |
| Demo helper `pnpm demo:add-director "<code name>"` makes the fictional Portfolio Director a member (no team screen yet) | Verified | used by the e2e test |

**Files.** `library/integration/*`; `src/modules/planning/*`; `src/app/acquisitions/[id]/integration/*`;
`scripts/demo-add-director.ts`; migration `*_integration_plan`; tests `tests/unit/planning.test.ts`,
`tests/integration/planning.test.ts`, `tests/e2e/milestone-4.spec.ts`. Changed: Business Analysis objective badge, the
navigation (Integration is built), the milestone 0 browser test (checks Value Creation as the planned section).

**Technical explanation.** The plan engine is a pure function: it takes the approved records and returns draft
activities, using rules stored as data in `library/integration/activity-rules.v1.json`. Because it uses no AI and no
database, the same approved records always give the same plan, which the tests check. Each activity remembers which rule
and which record created it, so the page can say why it is there. Activities store days from completion rather than
dates, so changing the completion date moves the whole plan without rewriting it. Loops are checked by following the
"depends on" links from the proposed prerequisite; if they lead back to the activity, the link is refused. A timing
conflict is allowed but flagged, because a person may have good reason for an overlap.

**Dependencies added.** None.

**Run.** `git pull`, `pnpm install`, `pnpm exec prisma migrate deploy`, `pnpm db:generate`, then `pnpm dev`. After approving some risks,
maturity targets and an objective in Business Analysis, run `pnpm demo:add-director "Project Atlas"` once, then open
Integration. Sign in as `portfolio.director@northbridge.example` (same demo password) to approve the mandate and
operating model.

**Tests performed** (21 Dec 2026, development container): lint and type check clean; 147 unit and integration tests
passed (15 files); the milestone 4 browser test passed; screenshots of the three tabs checked by eye.
21 Dec 2026, Kenja's PC: migration applied; `pnpm check` 147 of 147 passed, `pnpm test:e2e` 5 of 5 passed, no server
errors. The first `pnpm check` failed type checking because the generated database client was still the milestone 3
version (`pnpm install` had nothing to do, so it didn't regenerate it); `pnpm check` now runs `prisma generate` first.

**Acceptance criteria (from the plan, part 1)**

| Criterion | Status |
| --- | --- |
| Activities are generated only from approved records, each traceable to its rule and source | Verified |
| Only a Portfolio Director approves the mandate and operating model | Verified |
| Circular dependencies are refused; schedule conflicts are flagged | Verified |
| Regeneration never overwrites a person's edit or removes their activities | Verified |
| Every change writes an audit event | Verified |
| `pnpm check` and `pnpm test:e2e` pass in the container and on Kenja's PC | Verified |

**Known limitations.** Activity rules, durations and phases are illustrative A2IK defaults, not validated with
practitioners. Owners are free text (role or name), not linked to users. No team management screen; the demo helper
adds the Portfolio Director. Effort and cost are optional and not rolled up yet (integration economics are M5). The
timeline is a simple chart without drag-to-reschedule. Not built yet (part 2): obligations from transaction documents,
Day 1 readiness, deal stages and date recalculation, M&A handover, the seven approval gates, and the integration slides.

**Next.** Kenja's check-in on part 1, then part 2.

## Milestone 3 report

**Objective.** Turn the approved company profile into a structured assessment: the investment thesis, due diligence
questionnaires for four priority workstreams, findings, a scored risk register and operational maturity, plus a first
read-only Ask A2IK and four more slides. Backlog row M3: FR-05, FR-07, FR-08, FR-13 (partial), FR-18.
Plan: [A2IK milestone 3 plan](https://claude.ai/artifact/K8kjwWpmjXqZbFfNt92xCe).

**Implementation plan followed.** Library and scoring → schema → synthetic documents and recorded answers → proposal,
review and DD services → Business Analysis page → slides 3, 8, 9, 10 → Ask A2IK → browser test → docs.

**What was built**

| Capability | Status | Evidence |
| --- | --- | --- |
| Assessment library: 16 workstreams, 35 original DD questions (WS02, WS05, WS07, WS11), risk scoring rules, maturity scale | Verified | unit tests check keys, workstreams and a critical question per workstream |
| Risk scoring: likelihood x highest impact, illustrative bands (D-12), escalation, input checks; confidence can't lower a score | Verified | 8 unit tests with hand-worked scores |
| DD completeness by workstream (accepted or not applicable; rounded down; critical and overdue counts) | Verified | 5 unit tests |
| Synthetic investment thesis and DD notes (Word) with answer keys | Verified | generators `scripts/generate-atlas-{thesis,dd-notes}.ts`; answer keys in `expected-results/05-*.json`, `06-*.json` |
| Proposals from documents: thesis items, findings, risks (linked to findings), maturity, each with code-checked quotes; re-runs supersede only unreviewed proposals | Verified with recorded answers | integration tests: every proposal matches the answer key, all quotes verified |
| Review: approve or reject with reason; change risk ratings (re-scored by code, before and after audited); maturity target set by a person; unverified quotes block approval | Verified | integration tests, e2e |
| DD questionnaires: start from the library, assign owner and due date (members only), answer citing approved facts, accept (editors only), not applicable with reason | Verified | integration tests, e2e |
| Business Analysis page: summary indicators, then thesis, due diligence, findings and risks, and maturity tabs | Verified | e2e; checked by eye from screenshots |
| Slides 3 (thesis), 8 (maturity), 9 (risks), 10 (outstanding DD): approved records only, draft while anything awaits review | Verified | integration tests read the slides and the .pptx; rendered to images and checked by eye |
| Ask A2IK, read-only (D-15): evidence search; recorded answers for 4 suggested questions, shown only if every cited record is approved and visible; role and confidentiality filtering; writes nothing | Verified | 4 unit tests (search), 7 integration tests (filtering, fallback, no writes), e2e |

**Files.** `library/{workstreams,questionnaires,assessment,advisor}/*`; `src/modules/assessment/*`; `src/modules/advisor/*`;
`src/ai/prompts/{propose-assessment,advisor-answer}.v1.ts`; `src/app/acquisitions/[id]/analysis/*`;
`src/components/layout/ask-a2ik.tsx`; `src/modules/presentation/assessment-slides.ts` and table slides in `build-pptx.ts`;
`library/slides/executive-deck.v2.json`; migration `*_assessment`; test data `05-investment-thesis.docx`,
`06-dd-findings-notes.docx`; fixtures `tests/fixtures/ai/{assessment,advisor}/*`; tests `tests/unit/{assessment,advisor-search}.test.ts`,
`tests/integration/{assessment,advisor}.test.ts`, `tests/e2e/milestone-3.spec.ts`.

**Technical explanation.** The AI's job is to propose: one prompt reads a document and suggests thesis items, findings,
risks with 1-to-5 ratings, and current maturity levels, each with exact quotes. Code checks every quote, works out every
risk score and completeness percentage, and a person approves. Ask A2IK first builds the list of records the asker may
see (approved only, filtered by role and document confidentiality), then searches it by keyword. For the four suggested
questions it replays a recorded answer, but only if every record that answer cites is in that list; otherwise it shows the
search results and says why. With a live AI provider the same checks would apply to the model's answer.

**Dependencies added.** None.

**Run.** `git pull`, `pnpm install`, `pnpm exec prisma migrate deploy`, then `pnpm dev`. Upload `05-investment-thesis.docx`
and `06-dd-findings-notes.docx` from `test-data/project-atlas/synthetic-documents`, open Business Analysis, and press
"Propose from documents".

**Tests performed** (18 Dec 2026, development container): lint and type check clean; 118 unit and integration tests
passed (13 files); 4 end-to-end browser tests passed with no server errors logged; screenshots of the analysis page and
Ask A2IK, and the exported deck rendered to images, checked by eye.
21 Dec 2026, Kenja's PC (Windows 11, Docker Desktop): `pnpm check` 118 of 118 passed, `pnpm test:e2e` 4 of 4 passed,
no server errors in the end-to-end log.

**Acceptance criteria (from the plan)**

| Criterion | Status |
| --- | --- |
| Every approved thesis objective, finding and risk has at least one verified quote | Verified |
| Risk scores match the formula, and low confidence doesn't lower severity | Verified |
| Workstream completeness calculated by code and tested | Verified |
| Ask A2IK never returns another acquisition's or a forbidden source, and never writes | Verified |
| Slides 3, 8, 9, 10 approved records only, draft otherwise | Verified |
| `pnpm check` and `pnpm test:e2e` pass in the container and on Kenja's PC | Verified |

**Known limitations.** All AI output is recorded (D-11, D-15): proposals work only for the two new Atlas documents, and
Ask A2IK writes full answers only for the four suggested questions. Real AI quality is unmeasured. Evidence search is
keyword matching, so it misses synonyms. Risk thresholds are illustrative (D-12). Only 4 of 16 workstreams have
questionnaires. Objectives are always flagged "not yet addressed" until plans exist (M4). Risk acceptance, approval
gates, comments and notifications are not built. Questionnaires can't yet be sent to outside respondents. Not hosted;
not security tested.

**Next.** Milestone 4: integration mandate, target operating model, Day 1 readiness and the 100-day plan, linking
activities to the thesis objectives and risks approved here, and the approval gates (D-12).

## Milestone 2 report

**Objective.** Deterministic financial figures, the Atlas financial documents, a real sign-in, Word documents,
and slides 2, 4 and 5 exported to an editable PowerPoint built only from approved data.

**Implementation plan followed.** Five slices, each committed and tested on its own: financial engine →
Excel financial pack read by code → executive deck → sign-in → Word documents.

**What was built**

| Capability | Status | Evidence |
| --- | --- | --- |
| Financial engine (`src/modules/finance`): growth, margins, shares, totals, GRR, NRR, logo churn, top-N concentration; each result keeps its formula and inputs; impossible cases return no value with a reason | Verified | 16 unit tests with hand-worked examples |
| Synthetic Atlas financial pack (Excel): P&L FY2024-25 and a 502-row customer ARR schedule that reproduces the IM's figures | Verified | the generator checks its own output with the engine; answer key in `expected-results/03-financial-pack.json` |
| Excel upload; one chunk per row with its cell range (e.g. `P&L!A10:D10`) | Verified | integration tests |
| A2IK financial template read by code (no AI): stated figures cite their row; ratios proposed as CALCULATED facts; arithmetic checks reported | Verified | integration tests (answer key matched exactly; a broken P&L is flagged; other layouts refused) |
| IM + financial pack together: IM gaps closed (gross profit, churn, concentration); 11% vs 11.1% growth flagged as a conflict for a person | Verified | integration test |
| Slides 2, 4, 5 as editable PowerPoint (native table and chart), approved data only, "Draft: data pending" otherwise, sources in speaker notes, export audited | Verified | integration tests read the .pptx; e2e download; checked visually |
| Presentation Studio page with slide preview and download | Verified | e2e |
| Sign-in: email and password, scrypt hashes, hashed session tokens, 8-hour sessions, lockout after 5 failures, sign-out; demo switcher removed | Verified | 7 integration tests, e2e |
| Word documents (.docx) split into heading sections | Verified | integration test |
| Synthetic management Q&A (Word) with a hand-written recorded answer: with the IM and pack, no required field is missing | Verified with a recorded answer | integration test |

**Files.** `src/modules/finance/*`; `src/modules/documents/{spreadsheet,word}.ts`;
`src/modules/knowledge-base/financial-template.ts`; `src/modules/presentation/*`; `library/slides/executive-deck.v1.json`;
`src/security/{auth,password,auth-actions,session}.ts`; `src/app/sign-in/*`; `src/app/acquisitions/[id]/presentation/*`;
migrations `*_spreadsheets_and_calculations`, `*_sign_in`; generators `scripts/generate-atlas-{financials,qa}.ts`;
test data `03-financial-pack.xlsx`, `04-management-qa.docx` and their answer keys; tests in `tests/unit/finance.test.ts`,
`tests/integration/{financial-pack,executive-deck,sign-in}.test.ts`, `tests/e2e/milestone-2.spec.ts`.

**Technical explanation.** A spreadsheet in a known layout needs no AI: code reads the labelled cells, and every
figure cites its row. Ratios are worked out by the financial engine and stored as CALCULATED facts with their formula,
so a reader can check them by hand. People approve both kinds. The deck builder turns approved facts into slides;
a slide title that states a conclusion is filled in only when every figure it names is approved.

**Dependencies added.** `exceljs` (read and write Excel, MIT), `pptxgenjs` (write PowerPoint, MIT), `mammoth` (read
Word, BSD-2); dev only: `docx` (write the synthetic Word file, MIT), `jszip` (tests open the .pptx, MIT).

**Run.** `git pull`, `pnpm install`, `pnpm exec prisma migrate deploy`, `pnpm db:seed` (sets the demo password),
then `pnpm dev` and sign in as `integration.manager@northbridge.example` with `A2IK_DEMO_PASSWORD` from `.env`.

**Tests performed** (16 Dec 2026, development container): lint and type check clean; 74 unit and integration
tests passed; 3 end-to-end browser tests passed; the exported deck was converted to images and checked by eye.
18 Dec 2026, Kenja's PC (Windows 11, Docker Desktop): `pnpm check` 74 of 74 passed, `pnpm test:e2e` 3 of 3 passed.
That run's server log showed "unstable value `new Date()` while prerendering" errors that the tests didn't catch: the
sign-in expiry check read the clock during prerendering. Fixed with `await io()` in `src/security/session.ts`; after the fix
the container run shows 74 of 74 and 3 of 3 with no such errors.

**Acceptance criteria (from the plan)**

| Criterion | Status |
| --- | --- |
| Financial engine with tests | Verified |
| Atlas financial documents (P&L, customer schedule) in Excel | Verified |
| Word document reading | Verified (parsing); extraction uses recorded answers only (D-11) |
| Sign-in | Verified |
| Slides 2, 4 and 5 exported to PowerPoint | Verified |

**Known limitations.** Excel files must follow the A2IK financial template; other layouts need AI, which is off.
Word and PDF extraction work only for documents with a recorded answer (the three Atlas documents). Sign-in has no
password reset or user management screen yet (users come from the seed). The AI prompt still calls every chunk a
"page" (sections and rows work, the wording is cosmetic). Cash conversion (planned for slide 4) needs a cash-flow
statement that the synthetic pack doesn't have yet. `pnpm audit` reports issues in ExcelJS dependencies that A2IK's
in-memory reading doesn't use (see decisions). Not hosted; not security tested.

**Next.** Milestone 3: due diligence findings, risk register and maturity assessment, plus a read-only Ask A2IK
(which will need a decision on AI, since D-11 is recorded answers only).

## Milestone 1 report

**Objective.** One synthetic document becomes human-approved, sourced facts that populate the Project Atlas
company profile, with missing information and conflicts identified by code.

**Implementation plan followed.** Synthetic IM and answer key → field catalogue → schema v2 → upload and
parsing → AI extraction with quote verification → review screen → profile card → tests → docs.

**What was built**

| Capability | Status | Evidence |
| --- | --- | --- |
| Synthetic Atlas IM (8 pages) with a planted instruction (p7) and a headcount conflict (p2 vs p6), plus expected results | Verified | text extraction checked; used by all M1 tests |
| Field catalogue: 25 fields, 21 required, versioned JSON | Verified | unit tests |
| Upload: PDF only, 20 MB, duplicates and image-only PDFs refused, one chunk per page, audit event | Verified | integration tests, e2e step 2 |
| Extraction through the provider interface, structured output, prompt and catalogue versions, tokens and cost recorded | Verified with recorded answer; live Claude call **Implemented, not yet run** | integration tests; needs API key |
| Quote verification: unknown fields/pages dropped, quotes not on the page flagged and blocked from approval | Verified | unit and integration tests |
| Review: approve; edit with reason; reject with reason; ReviewDecision + audit; supersede older approvals | Verified | integration tests, e2e step 5 |
| Missing information (required fields with no fact) and conflicts (same field and period, different values), by code | Verified | integration test matches the answer key exactly |
| Company profile on Acquisition Overview from approved facts only, linked to the source page with the quote highlighted | Verified | e2e step 6 |
| Planted instruction ignored | Verified for the recorded answer only; live behaviour to be measured by `pnpm eval:atlas` | unit, integration and e2e checks |
| Read-only members and outsiders cannot upload, extract or review; other acquisitions' facts unreachable | Verified | integration tests |
| `pnpm eval:atlas` accuracy script (live API) | Implemented, not yet run | needs API key |

**Files.** Schema and migration `prisma/migrations/*_documents_and_facts`; `library/profile-fields/`;
`test-data/project-atlas/`; `scripts/generate-atlas-im.ts`, `scripts/eval-atlas.ts`; `src/ai/*`;
`src/modules/documents/*`, `src/modules/knowledge-base/*`, `src/modules/profile-fields/*`;
pages under `src/app/acquisitions/[id]/documents/` and `company-profile-card.tsx`; tests in `tests/unit`,
`tests/integration/document-to-profile.test.ts`, `tests/e2e/milestone-1.spec.ts`, `tests/fixtures/ai/`.

**Technical explanation.** See `docs/architecture/overview.md` (milestone 1 section). In short: Claude proposes
facts with a page number and exact quote; ordinary code checks the quote is really on that page; only a person
can approve; the profile shows approved facts only.

**Dependencies added.** `@anthropic-ai/sdk` (official Claude SDK), `unpdf` (PDF text per page, no native
build), `pdf-lib` (dev only, generates the synthetic PDF).

**Run.** `pnpm install`, `pnpm db:migrate` (or `pnpm setup` on a fresh machine), add `ANTHROPIC_API_KEY` to
`.env`, `pnpm dev`. Accuracy: `pnpm eval:atlas` (costs about US$0.10).

**Tests performed** (16 Dec 2026, development container, Node 22, PostgreSQL 16): lint and type check clean;
39 unit and integration tests passed; 2 end-to-end browser tests passed; production build succeeded with no warnings.
Also verified 16 Dec 2026 on Kenja's PC (Windows 11, Node 26.15, PostgreSQL 18): migration applied,
`pnpm check` 39/39, `pnpm test:e2e` 2/2.
The AI answer in tests is a hand-written stand-in for a recording, built from the answer key. It proves the
pipeline, not Claude's accuracy.

**Acceptance criteria**

| Criterion | Status |
| --- | --- |
| Create Project Atlas | Verified |
| Upload a synthetic document | Verified |
| Process it with the Claude API | Implemented, never run: Kenja chose not to pay for API use. Real AI accuracy is unmeasured |
| Extract structured information | Verified (recorded answer) |
| Show source references | Verified |
| Identify missing information | Verified |
| Review and approve | Verified |
| Populate the profile from approved facts | Verified |

**Known limitations.** PDF only (no Word, Excel or OCR). Extraction runs while you wait (about a minute; D-10).
One version per document (re-upload of a changed file is a new document). Re-extraction replaces unreviewed
proposals only. No manual fact entry yet. Demo user switcher, not real sign-in. Accuracy on real Claude output
not yet measured; D-11 (model choice) stays open until it is.

**Next.** Kenja chooses a free AI option (D-11) or stays on recorded answers; then milestone 2: the
deterministic financial engine and the first three slides.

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
