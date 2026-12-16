# Security baseline

Scope: a local proof of concept holding synthetic data only. Status per rule as of milestone 1.

| # | Rule | Status |
| --- | --- | --- |
| 1 | Secrets only in `.env` (git-ignored); `.env.example` has names and local-only defaults | Implemented |
| 2 | Every acquisition read goes through `requireAcquisitionAccess` / `listAcquisitionsForUser` | Verified (tests) |
| 3 | Missing and forbidden acquisitions return the same "not found" | Verified (tests) |
| 4 | Role checks on the server, not by hiding buttons | Verified (tests: read-only members and outsiders cannot upload, extract or review) |
| 5 | AI sees only what the user may see | Implemented: extraction sends only the pages of one document in an acquisition the user can edit. Role and confidentiality filtering for Ask A2IK arrives in M3 |
| 6 | Uploaded documents treated as untrusted; planted-instruction test | Implemented: the prompt marks document text as untrusted data; the AI cannot approve anything; the Atlas IM has a planted instruction on page 7. Verified with the recorded answer; to be measured live with `pnpm eval:atlas` |
| 7 | AI can only create proposed facts; humans approve; audit log | Verified (integration and e2e tests) |
| 8 | Synthetic data only; API spend limit; token and cost recorded per run | Recording implemented; spend limit is set by Kenja in the Anthropic console |
| 9 | Database port bound to 127.0.0.1 only (not reachable from the network) | Implemented |
| 10 | Uploads: PDF signature checked, 20 MB limit, stored outside the web folder under a hash name; duplicate files refused | Verified (tests) |

**Known gap (accepted until M2):** the demo user switcher lets anyone using the local app act as any
demo user. It exists to demonstrate access control, not to provide it.

Not claimed: encryption at rest, penetration testing, production readiness.
