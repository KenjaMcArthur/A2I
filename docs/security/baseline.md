# Security baseline

Scope: a local proof of concept holding synthetic data only. Status per rule as of milestone 0.

| # | Rule | Status |
| --- | --- | --- |
| 1 | Secrets only in `.env` (git-ignored); `.env.example` has names and local-only defaults | Implemented |
| 2 | Every acquisition read goes through `requireAcquisitionAccess` / `listAcquisitionsForUser` | Verified (tests) |
| 3 | Missing and forbidden acquisitions return the same "not found" | Verified (tests) |
| 4 | Role checks on the server, not by hiding buttons | Implemented (helper); used from M1 approvals |
| 5 | AI sees only what the user may see | M1 |
| 6 | Uploaded documents treated as untrusted; planted-instruction test | M1 |
| 7 | AI can only create proposed facts; humans approve; audit log | Audit log implemented; approvals in M1 |
| 8 | Synthetic data only; API spend limit; token and cost recorded per run | Policy; recording in M1 |
| 9 | Database port bound to 127.0.0.1 only (not reachable from the network) | Implemented |

**Known gap (accepted until M2):** the demo user switcher lets anyone using the local app act as any
demo user. It exists to demonstrate access control, not to provide it.

Not claimed: encryption at rest, penetration testing, production readiness.
