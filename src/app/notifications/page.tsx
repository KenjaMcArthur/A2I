import { Suspense } from "react";
import Link from "next/link";
import { PageBody, PageHero } from "@/components/ui/page-hero";
import { Card } from "@/components/ui/card";
import { getCurrentUser } from "@/security/session";
import { listNotifications } from "@/modules/collaboration/service";
import { markAllReadAction } from "@/modules/collaboration/actions";

export const metadata = { title: "Notifications" };

export default function NotificationsPage() {
  return (
    <>
      <PageHero eyebrow="You" title="Notifications" subtitle="Mentions, review requests and finished reviews. They stay inside A2IK: nothing is emailed." />
      <PageBody>
        <Suspense fallback={<Card>Loading…</Card>}>
          <NotificationList />
        </Suspense>
      </PageBody>
    </>
  );
}

const dateTime = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

async function NotificationList() {
  const user = await getCurrentUser();
  const items = await listNotifications(user.id);
  const unread = items.filter((n) => !n.readAt).length;
  return (
    <Card>
      <div className="mb-3 flex items-center justify-between gap-3">
        <p className="text-sm text-ink-muted">{unread} unread</p>
        {unread > 0 && (
          <form action={markAllReadAction}>
            <button type="submit" className="text-sm text-teal-700 underline">Mark all as read</button>
          </form>
        )}
      </div>
      {items.length === 0 ? (
        <p className="text-[15px] text-ink-muted">Nothing yet. You&apos;ll see mentions and review requests here.</p>
      ) : (
        <ul className="divide-y divide-line" aria-label="Notifications">
          {items.map((n) => (
            <li key={n.id} className="py-3">
              {/* Opening goes through a small route that marks it read, then on to the record. */}
              <Link href={`/notifications/${n.id}`} className={`block text-[15px] hover:underline ${n.readAt ? "text-ink-muted" : "font-semibold text-ink"}`}>
                {n.text}
              </Link>
              <div className="text-xs text-ink-muted">{n.acquisition.codeName} · {dateTime.format(n.createdAt)}</div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
