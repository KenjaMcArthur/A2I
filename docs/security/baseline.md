# Security baseline

Scope: a local proof of concept holding synthetic data only. Status per rule as of milestone 2.

| # | Rule | Status |
| --- | --- | --- |
| 1 | Secrets only in `.env` (git-ignored); `.env.example` has names and local-only defaults | Implemented |
| 2 | Every acquisition read goes through `requireAcquisitionAccess` / `listAcquisitionsForUser` | Verified (tests) |
| 3 | Missing and forbidden acquisitions return the same "not found" | Verified (tests) |
| 4 | Role checks on the server, not by hiding buttons | Verified (tests: read-only members and outsiders cannot upload, extract or review) |
| 5 | AI sees only what the user may see | Implemented: extraction sends only the pages of one document in an acquisition the user can edit. Ask A2IK (M3) builds its sources from approved records and permitted passages only, filtered by acquisition, role and document confidentiality before use; tested (`tests/integration/advisor.test.ts`) |
| 6 | Uploaded documents treated as untrusted; planted-instruction test | Implemented: the prompt marks document text as untrusted data; the AI cannot approve anything; the Atlas IM has a planted instruction on page 7. Verified with the recorded answer; to be measured live with `pnpm eval:atlas` |
| 7 | AI can only create proposed facts; humans approve; audit log | Verified (integration and e2e tests) |
| 8 | Synthetic data only; API spend limit; token and cost recorded per run | Recording implemented; spend limit is set by Kenja in the Anthropic console |
| 9 | Database port bound to 127.0.0.1 only (not reachable from the network) | Implemented |
| 10 | Uploads: PDF signature checked, 20 MB limit, stored outside the web folder under a hash name; duplicate files refused | Verified (tests) |

| 11 | Sign-in: scrypt password hashes; session tokens random (256-bit) and stored only as SHA-256 hashes; httpOnly, SameSite=Lax cookie (Secure in production); 8-hour sessions; lockout after 5 failures; one message for unknown email and wrong password; sign-in events audited | Verified (tests) |
| 12 | Every page, server action and download checks the session close to the data (`getCurrentUser`) | Implemented; covered by e2e for pages and the deck download |
| 13 | Deck export reads approved facts only and is audited | Verified (tests) |
| 14 | "Open in PowerPoint" writes only to one folder set in `.env`, under a name built by code, never over an existing file, and passes the path as a plain argument (no command line) | Verified (tests) |
| 15 | Returned decks are untrusted: read in memory with size limits, never run, never stored, and never written into records | Verified (tests) |
| 16 | The file for Canva needs an approved deck, an Integration Manager or Portfolio Director, and a recorded confirmation that the data is synthetic; A2IK sends nothing to Canva | Verified (tests) |
| 17 | Stored documents are encrypted (AES-256-GCM) with a key kept outside the project; altered files and wrong keys are refused; a missing key is never replaced while encrypted files exist | Verified (tests) |
| 18 | Reading a document's text and opening its original are logged; only Integration Managers and Portfolio Directors see the log | Verified (tests) |
| 19 | The example database password is replaced by a random one, saved only in `.env` | Verified (tests) |
| 20 | Backups are encrypted, never contain the key, and count only after a restore test; a damaged backup or wrong key is refused | Verified (tests) |
| 21 | A deletion block, checked inside the deletion itself, stops a deal and its documents from being deleted | Verified (tests) |
| 22 | The app listens on `localhost` only, so other devices on the network can't reach it | Implemented (checked by hand) |
| 23 | People records (key roles, retention, employment checks, messages, changes and staff check-in totals) open only to the HR lead, Integration Manager and Portfolio Director; hidden from cards, counts, the decision register, Ask A2IK and slide 15 for everyone else; acquired leadership reads only messages shared with them after release; no individual pay is stored | Verified (tests) |
| 24 | The investment case, its checks, review figures, decisions, slide 26 block and drift count open only to the Integration Manager, Portfolio Director and M&A team; hidden from cards and the decision register for everyone else, who read only targets they own; approval gate 8 gives no title, figure or count | Verified (tests) |
| 25 | Uploaded slide templates are untrusted: read as data with size limits, macros and XML definitions refused, stored encrypted, open only to that deal's members; the template's own slides are never shown or exported | Verified (tests) |
| 26 | What people write on slides can't change a record; words on slides 15 and 26 are shown, exported and logged only for roles that see all of those slides | Verified (tests) |

**Known gaps:** no password reset, no user management screen, no multi-factor sign-in; demo users share one
local password from `.env`. ExcelJS dependency advisories are accepted for local use (see decisions).

Not claimed: encryption of the database by A2IK (page text and facts rely on Windows device encryption), penetration testing,
production readiness.
