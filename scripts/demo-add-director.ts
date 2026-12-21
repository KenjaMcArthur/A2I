/**
 * Demo helper (local use only): make the fictional Portfolio Director, Sam Patel, a member of an acquisition
 * so mandate and operating model approvals can be shown. There is no team management screen yet (it belongs
 * with Settings later), so this stands in for it.
 *
 *   pnpm demo:add-director "Project Atlas"
 *
 * Writes an AuditEvent like any other permission change. Safe to run repeatedly.
 */
import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";

const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }) });

async function main() {
  const codeName = process.argv[2];
  if (!codeName) throw new Error('Give the acquisition code name, for example: pnpm demo:add-director "Project Atlas"');
  const acquisition = await db.acquisition.findFirst({ where: { codeName } });
  if (!acquisition) throw new Error(`No acquisition called "${codeName}".`);
  const director = await db.user.findUnique({ where: { email: "portfolio.director@northbridge.example" } });
  const actor = await db.user.findUnique({ where: { email: "integration.manager@northbridge.example" } });
  if (!director || !actor) throw new Error("Demo users are missing. Run pnpm db:seed first.");
  await db.acquisitionMember.upsert({
    where: { acquisitionId_userId: { acquisitionId: acquisition.id, userId: director.id } },
    update: { role: "PORTFOLIO_DIRECTOR" },
    create: { acquisitionId: acquisition.id, userId: director.id, role: "PORTFOLIO_DIRECTOR" },
  });
  await db.auditEvent.create({
    data: { acquisitionId: acquisition.id, actorId: actor.id, action: "member.role_set", entityType: "AcquisitionMember", entityId: director.id, after: { role: "PORTFOLIO_DIRECTOR", via: "demo script" } },
  });
  console.log(`${director.name} is now Portfolio Director on ${codeName}. Sign in as ${director.email} to approve.`);
}

main().finally(() => db.$disconnect());
