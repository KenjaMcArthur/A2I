import { db } from "@/lib/db";

/** Empty the test database and create a fictional organisation with three users. */
export async function resetDatabase() {
  await db.auditEvent.deleteMany();
  await db.acquisitionMember.deleteMany();
  await db.acquisition.deleteMany();
  await db.user.deleteMany();
  await db.organisation.deleteMany();

  const org = await db.organisation.create({ data: { name: "Test Holdings (fictional)" } });
  const [im, pd, outsider] = await Promise.all(
    ["im", "pd", "outsider"].map((k) =>
      db.user.create({ data: { organisationId: org.id, name: `Test ${k}`, email: `${k}@test.example` } }),
    ),
  );
  return { org, im, pd, outsider };
}
