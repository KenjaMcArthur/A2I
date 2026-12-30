"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Bell } from "lucide-react";
import { barLink } from "./bar-link";

/**
 * The bell in the top bar: unread mentions, review requests and finished reviews (inside A2IK only, D-17).
 * The top bar stays in place as you move between pages, so the bell asks for the count after each page change.
 */
export function NotificationBell() {
  const pathname = usePathname();
  const [state, setState] = useState<{ signedIn: boolean; unread: number } | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/notifications/count", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!cancelled && data) setState(data);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [pathname]);

  if (!state?.signedIn) return null;
  const active = pathname.startsWith("/notifications");
  return (
    <Link
      href="/notifications"
      aria-label={state.unread ? `Notifications, ${state.unread} unread` : "Notifications"}
      aria-current={active ? "page" : undefined}
      className={barLink(active)}
    >
      <Bell className="size-[18px] shrink-0" aria-hidden />
      <span>Notifications</span>
      {state.unread > 0 && <span className="rounded-full bg-critical px-1.5 text-xs font-semibold text-white">{state.unread}</span>}
    </Link>
  );
}
