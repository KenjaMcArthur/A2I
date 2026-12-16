# Architecture overview

A2IK is one Next.js web application (decision D-01) with a PostgreSQL database (D-02).

```
Browser ──> Next.js app (src/app pages, server actions)
               │
               ├── src/security    who may see what (every acquisition read goes through here)
               ├── src/modules     product logic, one folder per module
               ├── src/ai          (M1) provider interface + Anthropic adapter; output validated with Zod
               └── src/lib/db.ts   one shared Prisma client ──> PostgreSQL (Docker)
```

## Principles

1. **AI proposes, code checks, people approve.** The AI layer can only create *proposed* records.
2. **Every acquisition record carries an `acquisitionId`** and is read through `src/security/access.ts`.
3. **Numbers come from tested code**, never from model output (financial engine, M2).
4. **Request-time data streams inside `<Suspense>`**: Next.js 16 Cache Components prerender a static
   shell (navigation, headings) and stream database content per request.

## Data model (schema v1, milestone 0)

Organisation → User; Acquisition (stage, currency, synthetic flag) → AcquisitionMember (role) and
AuditEvent (append-only). Milestone 1 adds Document, DocumentVersion, DocumentChunk, ProfileField,
ExtractionRun, Fact, Evidence and ReviewDecision. See `prisma/schema.prisma`.
