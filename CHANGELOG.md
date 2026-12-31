# Changelog

## Your own PowerPoint template, used properly (31 Dec 2026)

- **The right layout for each slide:** A2IK reads every design in your file and puts tables, figures with a chart, tiles and roadmaps on the layouts made for them. The theme page shows which layout each kind of slide gets.
- **Your template's own boxes:** titles, tables, the chart, footer and slide number sit in the template's boxes, so they behave like slides made by hand in PowerPoint.
- **Your colours, font and table style:** change the theme in PowerPoint and the slides follow. Red, amber and green keep their meaning.
- **A cover:** decks in your own template start with its title page.
- **Templates you already uploaded** work without uploading them again.

## Investment case, part 2 (30 Dec 2026)

- **Reviews after Day 1:** at Day 30, 60 and 100 and at six months, enter the latest figure for each target and say where it comes from. A2IK works out the gap. Six months is the last review.
- **Does the work add up?** The approved growth initiatives' yearly benefit beside the rise a revenue or EBITDA target needs. Other targets say "Not calculable" and why.
- **Slide 26:** adds the original case, the position now and the decisions taken, for the deal team only.
- **Deal board:** the Summary tab counts drift that still needs a decision, and a card appears when a review opens.

## Investment case, part 1 (30 Dec 2026)

- **Lock the case:** a new Investment case tab in Business Analysis. Once "Investment approval" is recorded, the Portfolio Director locks the approved objectives and assumptions as version 1.
- **Targets as numbers:** give each objective a starting value, a target, a date and an owner.
- **Assumptions:** code marks one Holding or Broken from the approved figures. For the rest, a person decides and links the evidence.
- **Drift list:** broken assumptions, objectives with no activity, a mandate that asks for less than the target, and work with no link to the deal.
- **Decisions:** the Portfolio Director chooses to get back on plan, change the case or accept it, with a reason. A changed case is a new version beside the old one.
- **Ninth approval gate:** "Investment case still holds" is gate 8 and your approval is now gate 9. **Deals already in A2IK need their case locked before their plan can be approved.** A plan you approved earlier stays approved.

## New look, part 3 (30 Dec 2026)

- **Decks and exports match the app:** PowerPoint, Canva, Excel and PDF files use the same colours. In Gantt charts red is critical, amber is high and purple is normal.

## New look, part 2 (30 Dec 2026)

- **Deal board as rows:** work is grouped by when it is due (up to Day 1, Days 1 to 30, after Day 30), with a solid block for its status. Waiting approvals come first, and finished work is folded away.
- **One bar for the whole deal:** see at a glance how much is done, waiting, in progress or blocked.
- **Summary:** opens with the position in one sentence, for example "Project Brij is 42 days from Day 1, with 2 pieces of work overdue or blocked".
- **Less text on the page:** longer explanations sit behind "How this works".

## New look, part 1 (30 Dec 2026)

- **Workboard look:** navigation moves to the top, so pages get the full width. New typeface, large headline figures, and sections under strong rules instead of grey boxes.
- **Status you can see at a glance:** solid blocks of colour, each with its word. The deal board's columns are coloured too.
- **Colours in one place:** the whole scheme is one short list in `src/app/globals.css`, ready for the final colours.

## HR and key people, part 2 (30 Dec 2026)

- **Communication plan:** draft who hears what, from whom and when. HR checks each message and a different person approves it. A2IK never sends anything.
- **Warnings:** if customers or suppliers would hear before employees, or a team faces several changes in one month.
- **Changes:** list what changes for which teams. HR rates how hard it is; the Portfolio Director approves changes to the mandate.
- **Staff check-ins:** type in company-wide totals at Day 30, 60 and 100 and see the trend. Single answers are never stored.
- **Slide 15:** shows approved key-role gaps and messages, by job and never by name.
- **Acquired leadership:** once released, they see the messages you share with them.

## HR and key people, part 1 (30 Dec 2026)

- **HR lead:** a new team role (demo user Nadia Clarke) with a People page that only the HR lead, Integration Manager and Portfolio Director can open.
- **Key roles:** A2IK proposes them from documents with exact quotes. Once approved, code flags roles with no stand-in or a leaving date that is too early for the handover.
- **Retention offers:** one total for two or more roles, never one person's pay. The Portfolio Director approves.
- **UK employment checks:** six questions for a lawyer. The 100-day plan can't be approved while one is open, including on UK deals you already started.

## Safe storage, part 2 (30 Dec 2026)

- **Back up now:** one button in Settings saves an encrypted copy of every deal and document, then proves it restores. Set a USB drive as the backup folder in `.env`.
- **Backup reminder:** My actions tells you when the last backup is a week old.
- **Restore:** `pnpm backup:restore` puts a backup into a new, empty A2IK, for example on a new PC.
- **Review dates:** each deal has one, a year after it was added. When it arrives, My actions asks you to keep, archive or delete the deal.
- **Only this PC:** A2IK now answers only on your own computer. Before, other devices on the same network might have reached the sign-in page.
- **Block deletion:** stop a deal and its documents from being deleted, with a reason.

## Safe storage, part 1 (30 Dec 2026)

- **Locked files:** every uploaded document is now encrypted on your PC, including the ones already there. Settings shows where the key is. **Copy it into a password manager.**
- **Open original:** see the real PDF, Word or Excel file from the Documents page.
- **Access log:** Integration Managers and Portfolio Directors can see who opened which document.
- **Delete one document:** A2IK first shows which facts and other records would go with it.
- **Database password:** the Start A2IK icon replaces the example password once.

## Canva file (30 Dec 2026)

- **Download for Canva:** once the deck is approved, the Studio gives you a version Canva can import, with the chart drawn as shapes and the sources on their own slides. The import steps are on the page.

## PowerPoint link, part 1 (30 Dec 2026)

- **Open in PowerPoint:** one button in the Studio saves a new copy of the deck on your PC and opens it. Earlier copies are never replaced.
- **Check a returned deck:** choose a PowerPoint file someone edited and A2IK lists every changed word, figure and slide. It takes nothing in.
- **A reference on every deck:** the footer now carries a short code, so A2IK can tell which copy came back.

## Deal board, part 2 (30 Dec 2026)

- **Named owners:** Integration Managers and Portfolio Directors can assign a plan activity or Day 1 item to a team member from its card.
- **Functional leads:** can move the cards assigned to them, and no others.
- **My actions:** shows the work assigned to you, with a link to it on the board.

## Deal board, part 1 (30 Dec 2026)

- **Summary:** Portfolio Directors open a deal on how close it is to Day 1, what needs their decision, what is in trouble and progress by workstream.
- **Board:** everyone else opens on the deal's work in four columns (To do, In progress, Needs approval, Done), with filters. Either tab is one click away.
- **Progress on plan activities:** Integration Managers and Portfolio Directors can mark an activity as in progress, blocked or done. This never undoes the plan's approval.
- **Next steps box removed:** the three fixed tips on the Acquisition Overview are replaced by the deal's real work.

## Documents page layout (29 Dec 2026)

- **Once a deal has documents:** the document library sits side by side with Next steps, and the upload box moves to the right as "Upload more documents". A deal with no documents still opens with the upload box at the top.

## Fuller financial picture, part 2: adjustments and debt-like items (29 Dec 2026)

- **Why adjusted EBITDA differs:** the Financials tab lists each adjustment with the sellers' amount, the supported amount, the reason and an exact quote. Debt-like items work the same way.
- **You decide:** approve, correct with a reason, reject, take back an approval, or add an item by hand.
- **Totals by code:** adjusted EBITDA and net cash after debt-like items use approved items only. A2IK says so when a total differs from the one a document states.

## Fuller financial picture, part 1: the accounts (29 Dec 2026)

- **Balance sheet and cash flow:** a workbook with these sheets is now read by code, with checks that the totals add up and agree with each other.
- **Financials tab in Business Analysis:** profit, cash and balance sheet by year, with working capital, net cash and cash conversion.
- **Three EBITDA figures:** reported, the sellers' adjusted and the adjusted figure diligence supports are separate, so they no longer show as a conflict.
- **Slide 5:** also shows supported adjusted EBITDA, cash conversion, working capital and net cash once you approve them.
- **Slide 5 title fix:** if this year's growth isn't approved, the title no longer borrows last year's.
- **Audited or not, by year:** one unaudited year no longer marks every year as unaudited.
- **Deals you already started:** read the document again to get the new fields. Figures you already approved stay as they are.

## Due diligence questions for all workstreams (29 Dec 2026)

- **88 questions:** every one of the 16 workstreams now has due diligence questions (it was 35 questions across four). 18 are critical and must be closed before the plan can be approved.
- **Easier to scan:** each workstream's questions open and close on the Due diligence tab.
- **Add missing questions:** deals that already started change only when an Integration Manager or Portfolio Director adds the new questions. Existing answers stay.
- **Slide 10:** fits all 16 workstreams.

## Acceptance fixes (23 Dec 2026)

- **Approve ticked:** tick routine facts, thesis items, findings or risks and approve them together. Each approval is still recorded under your name; conflicting values and unverified quotes stay one at a time.
- **Cedar warning:** the reviewer is told about the page of planted instructions.
- **Clearer documents page:** documents without a recorded AI answer aren't shown as failures or offered for reading again; review starts with the document that has the most to check.
- **Small fixes:** executive summary pointer, My actions skips abandoned deals, slide 23 wording, acceptance script wording.

## Milestone 8 part 2: third case, PDF export and acceptance script (23 Dec 2026)

- **Project Cedar:** a third synthetic case (8 documents) with a page of planted instructions, and a deal that goes on hold and is then abandoned. The scorecard now covers Atlas, Brij and Cedar.
- **PDF tables:** download the slide tables as a PDF from the Presentation Studio.
- **Gantt sheets:** the Excel export shades the weeks each activity or initiative runs in.
- **Paused deals:** the Approval tab says when the plan can't be approved because the deal is on hold, abandoned or archived.
- **Acceptance script:** `docs/testing/uat.md`, for a person to check the product and time the work.

## Milestone 8 part 1: measured results and hardening (23 Dec 2026)

- **Results scorecard:** `pnpm eval:scorecard` measures Atlas and Brij against the PRD targets for free and writes `docs/testing/results.md`. It says plainly what is not measured (live AI accuracy, time saved).
- **Permissions fix:** Business Analysis, Integration, Value Creation, record pages and the deck now hide records that cite a document you can't see.
- **Security tests:** access by outsiders, document levels, a document with planted instructions, sign-in and upload checks.
- **Totals agree:** tests check the deck, the Excel tables and the investment envelope show the same money, and that a change after approval is caught.
- **Paused deals:** the plan can't be approved while a deal is on hold, abandoned or archived.

## Milestone 7 part 2: Presentation Studio controls (23 Dec 2026)

- **Outline:** all 27 slides in six sections. Leave out or include a slide or a whole section; exports contain only the included slides.
- **Your own titles:** Integration Managers and Portfolio Directors can reword a slide title. The slide shows who wrote it, and the speaker notes keep the title built from the records.
- **Review warnings:** draft slides, written titles and slides left out, in one list.
- **Deck approval:** the Portfolio Director approves a version once every exported slide is approved. Exports say "Approved version N" or "Not an approved version", and any later change needs approval again.
- **Excel tables:** download the slide tables as an Excel workbook.

## Milestone 7 part 1: the full 27-slide deck (23 Dec 2026)

- Eight more slides complete the executive deck: 1 Executive summary, 7 Product and technology, 13 Value protection, 15 Leadership and change, 18 Dependencies and resources, 25 Management approvals, 26 Success metrics and accountability, 27 Next steps.
- Each reads approved records only and is marked draft while anything it uses waits for review. The executive summary is built from the other slides, so it never says more than they do.

## Milestone 6 part 2: comments, reviews and notifications (23 Dec 2026)

- **Comments and history:** each fact, risk, finding, obligation, plan activity and growth initiative has one page with its review requests, comments and history.
- **@mentions:** tick team members when you comment; they get a notification. Only people who can see the record are offered.
- **Ask for review:** pick a reviewer, an optional date and what to check. They mark it reviewed with a note, and you are told.
- **Notifications:** a bell in the sidebar shows the unread count; the Notifications page lists them, with "Mark all as read". Nothing is emailed.
- **My actions:** the Portfolio Overview lists reviews asked of you, facts waiting for review and approvals waiting for a Portfolio Director.

## Milestone 6 part 1: team, stage permissions and governance (23 Dec 2026)

- **Team page:** add people from your organisation with a role, change roles, remove people (audited). There is always at least one Integration Manager.
- **Stage permissions:** acquired leadership gets access only after completion, and only once someone releases it. Functional leads see controlled documents from SPA signing and never see restricted ones. Facts, the profile, the deck and Ask A2IK follow the documents.
- **Documents page:** a "Who can see it" setting on each document.
- **Decision register:** filter by kind and person, and download as CSV.
- **History:** a History link on facts, risks, plan activities and growth initiatives.
- **Demo users:** three more (M&A team, functional lead, acquired leadership). The Start A2IK icon now updates the demo users each time.

## Test time limits (23 Dec 2026)

- Unit and integration tests may each take up to 30 seconds, up from 5. Slow database tests on a busy PC no longer fail just because they took too long.

## Delete an acquisition (22 Dec 2026)

- A bin icon on the Portfolio Overview, and a "Delete this acquisition" link on its overview, open a confirmation page. The page lists what will be deleted. You type the code name, then press "Delete permanently".
- Only an Integration Manager or Portfolio Director of the acquisition can delete it. Everything in it is removed, including its stored files unless another acquisition uses the same file. The audit trail keeps an "acquisition.deleted" record of who deleted what.

## Smoother flow from upload to review (22 Dec 2026)

- Creating an acquisition opens its Documents page, since uploading is the next step.
- Each uploaded document is read straight away (AI extraction, or code for the Excel template). There's no "Extract facts" press per document. A document with no recorded AI answer is still stored, and the results say so.
- The Documents page has a "Next steps" box: how many facts are waiting for review, a button to the next document to review, and "Read all documents" for any not yet read. Each document shows "N to review" or "All N reviewed".
- The review screen names the next document. Once every fact in a document is reviewed, it offers "Next: <document>".

## Drag and drop on the Documents page (22 Dec 2026)

- Files can be dragged from File Explorer onto the drop area. They fill the file box as if chosen there; press Upload to send them. Each file is still checked on its own.

## One-click start on Windows (22 Dec 2026)

- `scripts/windows/start-a2ik.cmd` starts Docker and the database, updates from GitHub when safe, applies migrations, starts the app and opens the browser. `create-desktop-shortcut.cmd` adds a "Start A2IK" desktop shortcut.

## Upload several documents at once (22 Dec 2026)

- The Documents page accepts several files in one go. They are sent one at a time, so each keeps the 20 MB limit and every check; refused files are listed with the reason and don't stop the rest. With several files, each document is named after its file.

## Milestone 5 part 2: six-month roadmap and value slides (22 Dec 2026)

- Six-month roadmap: approved initiatives on Days 1 to 180, quick wins marked, dependencies on plan activities or other initiatives with loop refusal and conflict flags.
- Thesis coverage: each approved objective shows the plan activities and initiatives that address it.
- Deck v4: slides 19 (budget), 20 (opportunities), 21 (prioritised initiatives), 22 (six-month roadmap Gantt), 23 (scenarios and returns) and 24 (consolidated investment).
- Tests: 195 unit and integration, 7 end-to-end.

## Milestone 5 part 1: growth opportunities and economics (21 Dec 2026)

- Business case arithmetic: payback, three-year ROI, six-month benefit, run-rate EBITDA, sensitivity and the investment envelope, tested against hand-worked figures.
- Starter library of 8 opportunity types; synthetic Atlas growth workshop note with an answer key.
- Opportunities with downside, base and upside cases, each figure labelled with its basis; Portfolio Director approval.
- Priority scoring with pinned ranks, a value-against-effort chart, and overlap checks so nothing is counted twice.
- Investment envelope with contingency, approved by the Portfolio Director; new approval gate 6 (cost and resource).
- Value Creation page. Tests: 187 unit and integration, 7 end-to-end.

## Milestone 4 part 2: closing and sign-off (21 Dec 2026)

- Synthetic draft SPA extract; obligations proposed with code-checked quotes and validated by a person; validated ones become plan activities.
- Day 1 readiness checklist (14 starter items, 8 critical) with evidence rules.
- Deal milestones and completion date changes, proposed and accepted by a person.
- M&A handover built from approved records, acknowledged by the Integration Manager.
- Seven approval gates; Portfolio Director risk acceptance and plan approval.
- Deck v3: PRD slide numbering and integration slides 4, 11, 12, 14, 16 (editable Gantt) and 17.
- Tests: 166 unit and integration, 6 end-to-end.

## Milestone 4 part 1: integration plan (21 Dec 2026)

- Planning library: starter mandate items, operating model approaches, activity rules and plan phases.
- Mandate and target operating model, proposed by the team and approved by the Portfolio Director.
- 100-day plan generated by rules from approved risks, maturity targets, thesis objectives, mandate and operating model; no AI.
- Editable activities, dependencies with loop refusal and timing conflict warnings, a timeline (Gantt) and calendar dates from the completion date.
- Business Analysis shows which objectives are in the plan.
- Demo helper to add the fictional Portfolio Director to an acquisition.
- Tests: 147 unit and integration, 5 end-to-end.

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
