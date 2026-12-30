import { Suspense } from "react";
import { PageBody, PageHero } from "@/components/ui/page-hero";
import { Card, SectionTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/security/session";
import { signOutAction } from "@/security/auth-actions";
import { EDITOR_ROLES, listAcquisitionsForUser } from "@/security/access";
import { storageStatus } from "@/modules/documents/storage";
import { keyFile } from "@/modules/documents/vault";

export const metadata = { title: "Settings" };

export default function SettingsPage() {
  return (
    <>
      <PageHero eyebrow="Organisation" title="Settings" subtitle="Users, roles, playbooks and branding. Most settings arrive in later milestones." />
      <PageBody>
        <Suspense fallback={<Card>Loading…</Card>}>
          <Account />
        </Suspense>
        <Suspense fallback={<Card className="max-w-2xl">Loading…</Card>}>
          <DocumentStore />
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

/** Whether stored documents are locked, and where the key is. Shown to people who manage an acquisition. */
async function DocumentStore() {
  const user = await getCurrentUser();
  const acquisitions = await listAcquisitionsForUser(user.id);
  if (!acquisitions.some((a) => EDITOR_ROLES.includes(a.role))) return null;
  const { encrypted, readable, problem } = await storageStatus();
  return (
    <Card className="max-w-2xl">
      <SectionTitle title="Document storage" />
      {problem ? (
        <p role="alert" className="text-[15px] text-critical">{problem}</p>
      ) : (
        <p className="text-[15px] text-ink">
          {encrypted} {encrypted === 1 ? "document file is" : "document files are"} encrypted on this computer.
          {readable > 0 && ` ${readable} ${readable === 1 ? "is" : "are"} not encrypted yet: restart A2IK, and if this stays, the contents no longer match the original upload.`}
        </p>
      )}
      <p className="mt-3 text-sm text-ink-muted">
        The key is in <code className="break-all text-ink">{keyFile()}</code>. Copy that file&apos;s contents into a password manager.{" "}
        <strong className="text-ink">If the key and your copy are both lost, nobody can open the documents.</strong>
      </p>
    </Card>
  );
}
