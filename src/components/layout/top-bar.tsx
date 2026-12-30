"use client";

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

/** Global navigation. A second row with the deal's sections appears once you open an acquisition. */
export function TopBar() {
  const pathname = usePathname();
  if (pathname === "/sign-in") return null; // the sign-in page has its own full-screen layout
  const match = pathname.match(/^\/acquisitions\/([^/]+)(?:\/([^/]+))?/);
  const acquisitionId = match && match[1] !== "new" ? match[1] : null;
  const currentSection = match?.[2] ?? "";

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
          {ACQUISITION_SECTIONS.map((item) => (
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
