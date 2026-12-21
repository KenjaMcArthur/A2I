import { Suspense } from "react";
import { PageBody, PageHero } from "@/components/ui/page-hero";
import { Card, SectionTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/security/session";
import { signOutAction } from "@/security/auth-actions";

export const metadata = { title: "Settings" };

export default function SettingsPage() {
  return (
    <>
      <PageHero eyebrow="Organisation" title="Settings" subtitle="Users, roles, playbooks and branding. Most settings arrive in later milestones." />
      <PageBody>
        <Suspense fallback={<Card>Loading…</Card>}>
          <Account />
        </Suspense>
      </PageBody>
    </>
  );
}

async function Account() {
  const user = await getCurrentUser();
  return (
    <Card className="max-w-2xl">
      <SectionTitle title="Your account" />
      <p className="text-[15px] text-ink">
        Signed in as <span className="font-semibold">{user.name}</span> ({user.email})
      </p>
      <form action={signOutAction} className="mt-4">
        <Button type="submit" variant="secondary">
          Sign out
        </Button>
      </form>
    </Card>
  );
}
