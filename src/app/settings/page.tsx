import { Suspense } from "react";
import { PageBody, PageHero } from "@/components/ui/page-hero";
import { Card, SectionTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/security/session";
import { switchDemoUser } from "@/security/demo-user-actions";

export const metadata = { title: "Settings" };

export default function SettingsPage() {
  return (
    <>
      <PageHero eyebrow="Organisation" title="Settings" subtitle="Users, roles, playbooks and branding. Most settings arrive in later milestones." />
      <PageBody>
        <Suspense fallback={<Card>Loading…</Card>}>
          <DemoUserSwitcher />
        </Suspense>
      </PageBody>
    </>
  );
}

async function DemoUserSwitcher() {
  const [current, users] = await Promise.all([getCurrentUser(), db.user.findMany({ orderBy: { name: "asc" } })]);
  return (
    <Card className="max-w-2xl">
      <SectionTitle
        title="Demo user"
        description="There is no sign-in yet. Switch between the fictional demo users to see how access works. Real sign-in replaces this in milestone 2."
      />
      <form action={switchDemoUser} className="flex items-end gap-3">
        <div className="flex-1">
          <label htmlFor="userId" className="block text-sm font-medium text-ink">
            Act as
          </label>
          <select
            id="userId"
            name="userId"
            defaultValue={current.id}
            className="mt-1.5 w-full rounded-lg border border-line bg-card px-3 py-2 text-sm"
          >
            {users.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name} ({u.email})
              </option>
            ))}
          </select>
        </div>
        <Button type="submit">Switch user</Button>
      </form>
    </Card>
  );
}
