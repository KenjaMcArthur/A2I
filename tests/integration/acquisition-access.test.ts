import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { AccessDeniedError, listAcquisitionsForUser, requireAcquisitionAccess } from "@/security/access";
import { readFileSync } from "node:fs";
import path from "node:path";
import { createAcquisition, deleteAcquisition, DeleteNotConfirmedError, DuplicateCodeNameError } from "@/modules/acquisitions/service";
import { uploadDocument } from "@/modules/documents/service";
import { readStoredFile } from "@/modules/documents/storage";
import { resetDatabase } from "../support/fixtures";

const atlas = { codeName: "Project Atlas", sector: "HR & Payroll Software", country: "GB", currency: "GBP" };

let users: Awaited<ReturnType<typeof resetDatabase>>;

beforeEach(async () => {
  users = await resetDatabase();
});

afterAll(async () => {
  await db.$disconnect();
});

describe("creating an acquisition", () => {
  it("makes the creator its Integration Manager and writes an audit event", async () => {
    const acq = await createAcquisition(users.im.id, atlas);

    const membership = await requireAcquisitionAccess(users.im.id, acq.id);
    expect(membership.role).toBe("INTEGRATION_MANAGER");
    expect(acq.stage).toBe("LOI");
    expect(acq.isSynthetic).toBe(true);

    const events = await db.auditEvent.findMany({ where: { acquisitionId: acq.id } });
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ action: "acquisition.created", actorId: users.im.id });
  });

  it("refuses a duplicate code name in the same organisation", async () => {
    await createAcquisition(users.im.id, atlas);
    await expect(createAcquisition(users.im.id, atlas)).rejects.toBeInstanceOf(DuplicateCodeNameError);
  });
});

describe("acquisition isolation", () => {
  it("denies access to a user who is not a member", async () => {
    const acq = await createAcquisition(users.im.id, atlas);
    await expect(requireAcquisitionAccess(users.outsider.id, acq.id)).rejects.toBeInstanceOf(AccessDeniedError);
  });

  it("gives the same answer for a missing acquisition as for a forbidden one", async () => {
    await expect(requireAcquisitionAccess(users.im.id, "does-not-exist")).rejects.toBeInstanceOf(AccessDeniedError);
  });

  it("lists only the acquisitions a user is a member of", async () => {
    await createAcquisition(users.im.id, atlas);
    await createAcquisition(users.pd.id, { ...atlas, codeName: "Project Borealis" });

    expect((await listAcquisitionsForUser(users.im.id)).map((a) => a.codeName)).toEqual(["Project Atlas"]);
    expect((await listAcquisitionsForUser(users.pd.id)).map((a) => a.codeName)).toEqual(["Project Borealis"]);
    expect(await listAcquisitionsForUser(users.outsider.id)).toEqual([]);
  });

  it("enforces role restrictions when roles are required", async () => {
    const acq = await createAcquisition(users.im.id, atlas);
    await db.acquisitionMember.create({ data: { acquisitionId: acq.id, userId: users.pd.id, role: "VIEWER" } });
    await expect(
      requireAcquisitionAccess(users.pd.id, acq.id, ["INTEGRATION_MANAGER", "PORTFOLIO_DIRECTOR"]),
    ).rejects.toBeInstanceOf(AccessDeniedError);
  });
});

describe("deleting an acquisition", () => {
  const im = () => readFileSync(path.join(process.cwd(), "test-data/project-atlas/synthetic-documents/02-information-memorandum.pdf"));

  it("needs the exact code name, and an Integration Manager or Portfolio Director of the deal", async () => {
    const acq = await createAcquisition(users.im.id, atlas);
    await expect(deleteAcquisition(users.im.id, acq.id, "project atlas")).rejects.toBeInstanceOf(DeleteNotConfirmedError);
    await expect(deleteAcquisition(users.outsider.id, acq.id, "Project Atlas")).rejects.toBeInstanceOf(AccessDeniedError);
    expect(await db.acquisition.count({ where: { id: acq.id } })).toBe(1);
  });

  it("removes the acquisition and its records, keeps the audit trail, and keeps files another deal still uses", async () => {
    const acq = await createAcquisition(users.im.id, atlas);
    const other = await createAcquisition(users.im.id, { ...atlas, codeName: "Project Other" });
    const { version } = await uploadDocument(users.im.id, acq.id, { title: "IM", fileName: "im.pdf", data: im() });
    await uploadDocument(users.im.id, other.id, { title: "IM", fileName: "im.pdf", data: im() });

    await deleteAcquisition(users.im.id, acq.id, " Project Atlas ");

    expect(await db.acquisition.count({ where: { id: acq.id } })).toBe(0);
    expect(await db.document.count({ where: { acquisitionId: acq.id } })).toBe(0);
    expect(await db.acquisitionMember.count({ where: { acquisitionId: acq.id } })).toBe(0);
    const deleted = await db.auditEvent.findFirst({ where: { action: "acquisition.deleted", entityId: acq.id } });
    expect(deleted).toMatchObject({ actorId: users.im.id, acquisitionId: null });
    expect(deleted?.before).toMatchObject({ codeName: "Project Atlas", documents: 1 });
    // The same file is still used by "Project Other", so it stays.
    await expect(readStoredFile(version.storagePath)).resolves.toBeInstanceOf(Buffer);

    await deleteAcquisition(users.im.id, other.id, "Project Other");
    await expect(readStoredFile(version.storagePath)).rejects.toThrow();
  });
});
