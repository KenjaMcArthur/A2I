import { Suspense } from "react";
import { PageBody, PageHero } from "@/components/ui/page-hero";
import { Card, SectionTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/security/session";
import { signOutAction } from "@/security/auth-actions";
import { BackupForm } from "./backup-form";
import { backupStatus, canBackUp } from "@/modules/backup/service";
import { listBackups } from "@/modules/backup/backup";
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
        <Suspense fallback={<Card className="max-w-2xl">Loading…</Card>}>
          <Backups />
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
  if (!(await canBackUp(user.id))) return null; // the same people: anyone who manages at least one acquisition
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

const dateTime = new Intl.DateTimeFormat("en-GB", { dateStyle: "long", timeStyle: "short" });

/** One-click encrypted backup of every deal, tested as soon as it is made. */
async function Backups() {
  const user = await getCurrentUser();
  if (!(await canBackUp(user.id))) return null;
  const status = await backupStatus();
  const found = status.problem ? [] : await listBackups();
  return (
    <Card className="max-w-2xl">
      <SectionTitle title="Backups" />
      {status.problem ? (
        <p role="alert" className="text-[15px] text-critical">{status.problem}</p>
      ) : (
        <>
          <p className="text-[15px] text-ink">
            {status.last ? `Last backup: ${dateTime.format(status.last)}.` : "No backup has been made yet."} {found.length} in the backup folder now.
          </p>
          <p className="mt-2 text-sm text-ink-muted">
            Backups go to <code className="break-all text-ink">{status.folder}</code>, encrypted with your document key. Ones older than {status.keepDays}{" "}
            days are removed after each new backup; the newest always stays.
          </p>
          {!status.chosen && (
            <p className="mt-2 text-sm text-warning">
              This folder is on the same computer as A2IK, so a broken disk would lose both. To use a USB drive, set A2IK_BACKUP_FOLDER in the .env
              file, for example to E:\A2IK backups, and restart A2IK.
            </p>
          )}
          <p className="mt-2 text-sm text-ink-muted">The key is not in the backup. Without your copy of it, a backup can&apos;t be opened.</p>
          <BackupForm canTest={found.length > 0} />
        </>
      )}
    </Card>
  );
}
