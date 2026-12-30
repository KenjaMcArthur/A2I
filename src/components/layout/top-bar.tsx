"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { AskA2ikButton } from "./ask-a2ik";
import { barLink } from "./bar-link";
import { ACQUISITION_SECTIONS, PORTFOLIO_ITEM, SETTINGS_ITEM, type NavItem } from "./nav-items";
import { NotificationBell } from "./notification-bell";

function Brand() {
  return <span className="mr-4 text-2xl font-extrabold tracking-tight text-white">A2IK</span>;
}

function NavLink({ item, href, active }: { item: NavItem; href: string; active: boolean }) {
  return (
    <Link href={href} aria-current={active ? "page" : undefined} className={barLink(active)}>
      {item.label}
    </Link>
  );
}

const shell = "sticky top-0 z-40 bg-bar px-5";

/** Asks the server whether this person may open the deal's People page. False until it says yes. */
function useMayOpenPeople(acquisitionId: string | null) {
  const [allowedFor, setAllowedFor] = useState<string | null>(null);
  useEffect(() => {
    if (!acquisitionId) return;
    let cancelled = false;
    fetch(`/acquisitions/${acquisitionId}/people/access`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!cancelled) setAllowedFor(data?.allowed ? acquisitionId : null);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [acquisitionId]);
  return acquisitionId !== null && allowedFor === acquisitionId;
}

/** Global navigation. A second row with the deal's sections appears once you open an acquisition. */
export function TopBar() {
  const pathname = usePathname();
  const match = pathname.match(/^\/acquisitions\/([^/]+)(?:\/([^/]+))?/);
  const acquisitionId = match && match[1] !== "new" ? match[1] : null;
  const currentSection = match?.[2] ?? "";
  const mayOpenPeople = useMayOpenPeople(acquisitionId);
  if (pathname === "/sign-in") return null; // the sign-in page has its own full-screen layout

  return (
    <nav aria-label="Main" className={shell}>
      <div className="flex h-14 items-center">
        <Brand />
        <NavLink item={PORTFOLIO_ITEM} href="/" active={pathname === "/"} />
        <div className="ml-auto flex h-full items-center">
          <NotificationBell />
          <NavLink item={SETTINGS_ITEM} href="/settings" active={pathname.startsWith("/settings")} />
          <AskA2ikButton />
        </div>
      </div>
      {acquisitionId && (
        <div className="-mx-3 flex h-11 overflow-x-auto" role="group" aria-label="This acquisition">
          {ACQUISITION_SECTIONS.filter((item) => !item.peopleOnly || mayOpenPeople).map((item) => (
            <NavLink
              key={item.segment}
              item={item}
              href={`/acquisitions/${acquisitionId}${item.segment ? `/${item.segment}` : ""}`}
              active={currentSection === item.segment}
            />
          ))}
        </div>
      )}
    </nav>
  );
}

/** Shown for a moment while the bar reads the current address. */
export function TopBarFallback() {
  return (
    <nav aria-label="Main" className={shell}>
      <div className="flex h-14 items-center">
        <Brand />
      </div>
    </nav>
  );
}
