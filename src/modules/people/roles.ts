import { db } from "@/lib/db";
import { getProvider, type LlmProvider } from "@/ai";
import { estimateCostUsd } from "@/ai/pricing";
import { buildUserPrompt, keyRolesOutputSchema, PROMPT_VERSION, SYSTEM_PROMPT } from "@/ai/prompts/propose-key-roles.v1";
import { Prisma, type KeyRole } from "@/generated/prisma/client";
import type { RetentionStatus } from "@/generated/prisma/enums";
import { isWorkstream, WORKSTREAMS } from "@/modules/assessment/library";
import { isSpreadsheet } from "@/modules/documents/service";
import { textFingerprint } from "@/modules/documents/storage";
import { normaliseForMatch, quoteAppearsIn } from "@/modules/knowledge-base/quote";
import { citationsVisibleTo } from "@/security/access";
import { PeopleError, requirePeopleEditor } from "./access";

/**
 * Key roles (D-32). A document proposes them, or the HR lead adds one. Each carries a quote that code has found in the
 * document, or is marked as a management statement. What one role needs is often spread over several documents, so
 * reading another document adds to a role still waiting for review instead of proposing it twice.
 */
export const MAX_MONTHS = 60;
export const RETENTION_LABELS: Record<RetentionStatus, string> = { UNKNOWN: "Not known", NONE: "No agreement", AGREED: "Agreement in place" };

export type KeyRoleValues = {
  title: string;
  workstream: string;
  holderName: string | null;
  vacant: boolean;
  critical: boolean;
  why: string;
  noticeMonths: number | null;
  standIn: string | null;
  leavesAfterMonths: number | null;
  handoverMonths: number | null;
  retention: RetentionStatus;
};

const NUMBER_WORDS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"];

/** Is this number written in one of the quotes, as "6" or "six"? */
export function numberQuoted(n: number, quotes: string[]): boolean {
  const word = NUMBER_WORDS[n];
  const pattern = new RegExp(`\\b(${n}${word ? `|${word}` : ""})\\b`, "i");
  return quotes.some((q) => pattern.test(q));
}

/** People are named only where a quoted document already names them. */
export function nameQuoted(name: string | null, quotes: string[]): boolean {
  return !name || quotes.some((q) => normaliseForMatch(q).includes(normaliseForMatch(name)));
}

const key = (title: string) => title.trim().toLowerCase().replace(/\s+/g, " ");
const cut = (s: string | null, max: number) => s?.trim().slice(0, max) || null;

/** Tidy and check what a person typed. Throws a plain message for the first problem. */
function checkValues(v: KeyRoleValues, quotes: string[]): KeyRoleValues {
  const title = cut(v.title, 200);
  const why = cut(v.why, 2000);
  if (!title || !why) throw new PeopleError("Give the role a name and say why it matters.");
  if (!isWorkstream(v.workstream)) throw new PeopleError("Choose a function from the list.");
  if (!(v.retention in RETENTION_LABELS)) throw new PeopleError("Choose a retention status.");
  for (const n of [v.noticeMonths, v.leavesAfterMonths, v.handoverMonths]) {
    if (n !== null && (!Number.isInteger(n) || n < 0 || n > MAX_MONTHS)) throw new PeopleError(`Enter months as whole numbers from 0 to ${MAX_MONTHS}.`);
  }
  const holderName = v.vacant ? null : cut(v.holderName, 200);
  if (!nameQuoted(holderName, quotes)) throw new PeopleError("Use the job role only. A name can be added only if the quote from the document contains it.");
  return { ...v, title, why, holderName, standIn: cut(v.standIn, 200) };
}

const FIELDS = ["title", "workstream", "holderName", "vacant", "critical", "why", "noticeMonths", "standIn", "leavesAfterMonths", "handoverMonths", "retention"] as const;
function valuesOf(r: KeyRole): KeyRoleValues {
  return Object.fromEntries(FIELDS.map((f) => [f, r[f]])) as KeyRoleValues;
}

const LABELS: Partial<Record<(typeof FIELDS)[number], string>> = { noticeMonths: "notice (months)", standIn: "stand-in", leavesAfterMonths: "leaving (months)", handoverMonths: "handover (months)", holderName: "holder" };

/** Fill what the earlier document left out. A value that differs is kept as it was and noted for the reviewer. */
export function mergeRole(existing: KeyRoleValues & { reviewNote: string | null }, found: KeyRoleValues, documentTitle: string) {
  const data: Partial<KeyRoleValues> & { reviewNote?: string } = { critical: existing.critical || found.critical, vacant: existing.vacant || found.vacant };
  const notes = existing.reviewNote ? [existing.reviewNote] : [];
  for (const f of ["holderName", "noticeMonths", "standIn", "leavesAfterMonths", "handoverMonths"] as const) {
    if (found[f] === null) continue;
    if (existing[f] === null) Object.assign(data, { [f]: found[f] });
    else if (existing[f] !== found[f]) {
      const note = `${documentTitle} gives a different ${LABELS[f]}: ${found[f]}.`;
      if (!existing.reviewNote?.includes(note)) notes.push(note);
    }
  }
  if (existing.retention === "UNKNOWN") data.retention = found.retention;
  if (notes.length) data.reviewNote = notes.join(" ").slice(0, 1000);
  return data;
}

export async function proposeKeyRoles(actorId: string, acquisitionId: string, versionId: string, provider?: LlmProvider) {
  const { levels } = await requirePeopleEditor(actorId, acquisitionId);
  const version = await db.documentVersion.findFirst({
    where: { id: versionId, acquisitionId, parseStatus: "PARSED", document: { confidentiality: { in: levels } } },
    include: { document: { select: { title: true } }, chunks: { orderBy: { index: "asc" } } },
  });
  if (!version || isSpreadsheet(version)) throw new PeopleError("Choose a Word or PDF document.");

  const ai = provider ?? getProvider();
  const run = await db.extractionRun.create({
    data: { acquisitionId, versionId, provider: ai.name, model: ai.model, promptVersion: PROMPT_VERSION, catalogueVersion: PROMPT_VERSION, startedById: actorId },
  });
  try {
    const result = await ai.generateStructured({
      system: SYSTEM_PROMPT,
      user: buildUserPrompt(version.chunks.map((c) => ({ section: c.index, locator: c.locator, text: c.text })), WORKSTREAMS),
      schema: keyRolesOutputSchema,
      fixtureKey: `key-roles/${textFingerprint(version.chunks.map((c) => c.text))}`,
      maxTokens: 8000,
    });
    const chunks = new Map(version.chunks.map((c) => [c.index, c]));
    const counts = { added: 0, extended: 0, alreadyApproved: 0, dropped: 0, unverified: 0 };

    await db.$transaction(async (tx) => {
      const current = await tx.keyRole.findMany({ where: { acquisitionId, status: { in: ["PROPOSED", "APPROVED"] } }, include: { citations: true } });
      for (const { evidence, ...r } of result.data.roles) {
        const cited = evidence.map((e) => ({ chunk: chunks.get(e.section), quote: e.quote.slice(0, 1000) }));
        if (!r.title.trim() || !isWorkstream(r.workstream) || cited.some((c) => !c.chunk || !c.quote.trim())) {
          counts.dropped++;
          continue;
        }
        const quotes = cited.map((c) => c.quote);
        const supported = [r.noticeMonths, r.leavesAfterMonths, r.handoverMonths].every((n) => n === null || numberQuoted(n, quotes)) && nameQuoted(r.holderName, quotes);
        const citations = cited.map((c) => ({ chunkId: c.chunk!.id, quote: c.quote, quoteVerified: supported && quoteAppearsIn(c.quote, c.chunk!.text) }));
        const values: KeyRoleValues = { ...r, title: r.title.trim().slice(0, 200), why: r.why.slice(0, 2000), holderName: cut(r.holderName, 200), standIn: cut(r.standIn, 200) };
        const existing = current.find((x) => key(x.title) === key(values.title));
        if (existing?.status === "APPROVED") {
          counts.alreadyApproved++;
          continue;
        }
        if (!citations.every((c) => c.quoteVerified)) counts.unverified++;
        if (existing) {
          const fresh = citations.filter((c) => !existing.citations.some((e) => e.chunkId === c.chunkId && e.quote === c.quote));
          await tx.keyRole.update({ where: { id: existing.id }, data: { ...mergeRole(existing, values, version.document.title), citations: { create: fresh } } });
          counts.extended++;
        } else {
          await tx.keyRole.create({ data: { acquisitionId, ...values, citations: { create: citations } } });
          counts.added++;
        }
      }
      const cost = result.inputTokens ? estimateCostUsd(result.model, result.inputTokens, result.outputTokens) : null;
      await tx.extractionRun.update({
        where: { id: run.id },
        data: { status: "SUCCEEDED", model: result.model, inputTokens: result.inputTokens, outputTokens: result.outputTokens, estimatedCostUsd: cost === null ? null : new Prisma.Decimal(cost.toFixed(4)), finishedAt: new Date() },
      });
      await tx.auditEvent.create({ data: { acquisitionId, actorId, action: "key_roles.proposed", entityType: "DocumentVersion", entityId: versionId, after: { runId: run.id, ...counts } } });
    });
    return counts;
  } catch (e) {
    await db.extractionRun.update({ where: { id: run.id }, data: { status: "FAILED", error: e instanceof Error ? e.message.slice(0, 500) : "Unknown error", finishedAt: new Date() } });
    throw e;
  }
}

/** Where a role added by hand comes from: words in a document, or something management said. */
export type RoleSource = { kind: "document"; versionId: string; quote: string } | { kind: "statement"; statedBy: string; statedOn: Date | null };

export async function addKeyRole(actorId: string, acquisitionId: string, input: KeyRoleValues, source: RoleSource) {
  const { levels } = await requirePeopleEditor(actorId, acquisitionId);
  const quote = source.kind === "document" ? source.quote.trim() : "";
  const values = checkValues(input, quote ? [quote] : []);
  let origin;
  if (source.kind === "document") {
    if (!quote) throw new PeopleError("Copy the words from the document that support this role.");
    if (quote.length > 1000) throw new PeopleError("Shorten the quote to 1,000 characters or fewer.");
    const version = await db.documentVersion.findFirst({ where: { id: source.versionId, acquisitionId, parseStatus: "PARSED", document: { confidentiality: { in: levels } } }, include: { chunks: { orderBy: { index: "asc" } } } });
    if (!version) throw new PeopleError("Choose the document the quote comes from.");
    const chunk = version.chunks.find((c) => quoteAppearsIn(quote, c.text));
    if (!chunk) throw new PeopleError("Those words weren't found in that document. Copy them exactly as they appear.");
    origin = { citations: { create: [{ chunkId: chunk.id, quote, quoteVerified: true }] } };
  } else {
    const statedBy = cut(source.statedBy, 200);
    if (!statedBy || !source.statedOn) throw new PeopleError("Say which job role told you this, and when.");
    origin = { statedBy, statedOn: source.statedOn };
  }
  const clash = await db.keyRole.findFirst({ where: { acquisitionId, status: { in: ["PROPOSED", "APPROVED"] }, title: { equals: values.title, mode: "insensitive" } } });
  if (clash) throw new PeopleError("That role is already on the list.");
  return db.$transaction(async (tx) => {
    const role = await tx.keyRole.create({ data: { acquisitionId, ...values, ...origin } });
    await tx.auditEvent.create({ data: { acquisitionId, actorId, action: "key_role.added", entityType: "KeyRole", entityId: role.id, after: values } });
    return role;
  });
}

/**
 * Approve a proposed role, with corrections if needed, or change one that is already approved (for example when a
 * stand-in is named). Any change needs a reason and keeps the old values in the audit trail.
 */
export async function saveKeyRole(actorId: string, acquisitionId: string, id: string, edit?: { values: KeyRoleValues; reason: string }) {
  const { levels } = await requirePeopleEditor(actorId, acquisitionId);
  const role = await db.keyRole.findFirst({ where: { id, acquisitionId, ...citationsVisibleTo(levels) }, include: { citations: true } });
  if (!role) throw new PeopleError("Role not found.");
  if (role.status !== "PROPOSED" && role.status !== "APPROVED") throw new PeopleError("This role has already been rejected.");
  if (!role.citations.every((c) => c.quoteVerified)) {
    throw new PeopleError("A quote, or a number or name in it, could not be found in the source, so this can't be approved. Reject it, then add it by hand.");
  }
  if (role.citations.length === 0 && !role.statedBy) throw new PeopleError("This role has no source, so it can't be approved.");
  const before = valuesOf(role);
  const values = edit ? checkValues(edit.values, role.citations.map((c) => c.quote)) : before;
  const changed = FIELDS.filter((f) => values[f] !== before[f]);
  const reason = edit?.reason.trim().slice(0, 1000) ?? "";
  if (changed.length > 0 && !reason) throw new PeopleError("Say why you changed it.");
  if (changed.length === 0 && role.status === "APPROVED") return;
  if (changed.includes("title")) {
    const clash = await db.keyRole.findFirst({ where: { acquisitionId, id: { not: id }, status: { in: ["PROPOSED", "APPROVED"] }, title: { equals: values.title, mode: "insensitive" } } });
    if (clash) throw new PeopleError("Another role on the list already has that name.");
  }
  const pick = (v: KeyRoleValues) => Object.fromEntries(changed.map((f) => [f, v[f]]));
  await db.$transaction(async (tx) => {
    // The status in the filter means two people can't both decide the same role.
    const { count } = await tx.keyRole.updateMany({ where: { id, status: role.status }, data: { ...values, status: "APPROVED", reviewNote: reason || role.reviewNote, reviewedById: actorId, reviewedAt: new Date() } });
    if (count === 0) throw new PeopleError("Someone else has just changed this role. Reload the page.");
    await tx.auditEvent.create({
      data: {
        acquisitionId,
        actorId,
        action: role.status === "APPROVED" ? "key_role.updated" : changed.length ? "key_role.edited_and_approved" : "key_role.approved",
        entityType: "KeyRole",
        entityId: id,
        before: changed.length ? { ...pick(before), title: before.title } : undefined,
        after: { ...pick(values), title: values.title, ...(reason ? { reason } : {}) },
      },
    });
  });
}

/** Reject a proposal, or take an approved role off the list. */
export async function rejectKeyRole(actorId: string, acquisitionId: string, id: string, reason: string) {
  const { levels } = await requirePeopleEditor(actorId, acquisitionId);
  const why = reason.trim().slice(0, 1000);
  if (!why) throw new PeopleError("Give a reason.");
  const role = await db.keyRole.findFirst({ where: { id, acquisitionId, ...citationsVisibleTo(levels) }, include: { packages: { where: { status: { in: ["PROPOSED", "APPROVED"] } } } } });
  if (!role) throw new PeopleError("Role not found.");
  if (role.packages.length) throw new PeopleError("This role is part of a retention offer. The Portfolio Director rejects the offer first.");
  await db.$transaction(async (tx) => {
    const { count } = await tx.keyRole.updateMany({ where: { id, status: { in: ["PROPOSED", "APPROVED"] } }, data: { status: "REJECTED", reviewNote: why, reviewedById: actorId, reviewedAt: new Date() } });
    if (count === 0) throw new PeopleError("This role has already been rejected.");
    await tx.auditEvent.create({ data: { acquisitionId, actorId, action: "key_role.rejected", entityType: "KeyRole", entityId: id, before: { status: role.status }, after: { title: role.title, status: "REJECTED", reason: why } } });
  });
}
