/**
 * Seed data: a fictional acquirer organisation and seven demo users who sign in with A2IK_DEMO_PASSWORD.
 * Each is added to an acquisition, with a role, on that acquisition's Team page (decision D-18).
 * No acquisitions are seeded: creating Project Atlas is part of the milestone 1 walkthrough.
 * Safe to run repeatedly (it updates rather than duplicates).
 */
import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import { hashPassword } from "../src/security/password";

const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }) });

const ORG_ID = "org_northbridge";

async function main() {
  await db.organisation.upsert({
    where: { id: ORG_ID },
    update: {},
    create: { id: ORG_ID, name: "Northbridge Software Holdings (fictional)" },
  });

  const users = [
    { id: "user_im", name: "Alex Morgan", email: "integration.manager@northbridge.example", isOrgAdmin: true },
    { id: "user_pd", name: "Sam Patel", email: "portfolio.director@northbridge.example", isOrgAdmin: false },
    { id: "user_outsider", name: "Jordan Lee", email: "outsider@northbridge.example", isOrgAdmin: false },
    { id: "user_ma", name: "Priya Shah", email: "ma.team@northbridge.example", isOrgAdmin: false },
    { id: "user_lead", name: "Ben Okafor", email: "functional.lead@northbridge.example", isOrgAdmin: false },
    { id: "user_target", name: "Rachel Hughes", email: "acquired.leadership@northbridge.example", isOrgAdmin: false },
    { id: "user_hr", name: "Nadia Clarke", email: "hr.lead@northbridge.example", isOrgAdmin: false },
  ];
  // One shared password for the fictional demo users, from .env (local use only; never a real password).
  const password = process.env.A2IK_DEMO_PASSWORD || "atlas-demo-2026";
  const passwordHash = await hashPassword(password);
  for (const u of users) {
    await db.user.upsert({
      where: { id: u.id },
      // Re-seeding also clears any lockout from failed sign-in attempts, so it doubles as "reset the demo users".
      update: { name: u.name, passwordHash, failedSignIns: 0, lockedUntil: null },
      create: { ...u, organisationId: ORG_ID, passwordHash },
    });
  }
  console.log(`Seeded organisation and ${users.length} demo users.`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
