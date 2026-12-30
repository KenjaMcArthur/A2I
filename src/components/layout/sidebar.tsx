"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { ACQUISITION_SECTIONS, PORTFOLIO_ITEM, SETTINGS_ITEM, type NavItem } from "./nav-items";
import { NotificationBell } from "./notification-bell";

function Brand() {
  return (
    <div className="px-6 pt-6 pb-8">
      <div className="text-[28px] font-bold tracking-tight text-white">
        A2<span className="text-teal-600">IK</span>
      </div>
      <div className="mt-1 text-xs leading-snug text-teal-50/70">Acquisition &amp; Integration Intelligence</div>
    </div>
  );
}

function NavLink({ item, href, active }: { item: NavItem; href: string; active: boolean }) {
  const Icon = item.icon;
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-slate-200 transition-colors hover:bg-white/5 hover:text-white",
        active && "bg-navy-700 font-medium text-white hover:bg-navy-700",
      )}
    >
      <Icon className="size-[18px] shrink-0" aria-hidden />
      <span className="truncate">{item.label}</span>
    </Link>
  );
}

const shell = "sticky top-0 flex h-screen w-62 shrink-0 flex-col bg-navy-950";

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

/** Global navigation. Acquisition sections appear once you open an acquisition. */
export function Sidebar() {
  const pathname = usePathname();
  const match = pathname.match(/^\/acquisitions\/([^/]+)(?:\/([^/]+))?/);
  const acquisitionId = match && match[1] !== "new" ? match[1] : null;
  const currentSection = match?.[2] ?? "";
  const mayOpenPeople = useMayOpenPeople(acquisitionId);
  if (pathname === "/sign-in") return null; // the sign-in page has its own full-screen layout

  return (
    <nav aria-label="Main" className={shell}>
      <Brand />
      <div className="flex flex-1 flex-col gap-1 px-3">
        <NavLink item={PORTFOLIO_ITEM} href="/" active={pathname === "/"} />
        {acquisitionId && (
          <div className="mt-6">
            <div className="px-3 pb-2 text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
              This acquisition
            </div>
            <div className="flex flex-col gap-1">
              {ACQUISITION_SECTIONS.filter((item) => !item.peopleOnly || mayOpenPeople).map((item) => (
                <NavLink
                  key={item.segment}
                  item={item}
                  href={`/acquisitions/${acquisitionId}${item.segment ? `/${item.segment}` : ""}`}
                  active={currentSection === item.segment}
                />
              ))}
            </div>
          </div>
        )}
      </div>
      <div className="flex flex-col gap-1 border-t border-white/10 px-3 py-4">
        <NotificationBell />
        <NavLink item={SETTINGS_ITEM} href="/settings" active={pathname.startsWith("/settings")} />
      </div>
    </nav>
  );
}

/** Shown for a moment while the sidebar reads the current address. */
export function SidebarFallback() {
  return (
    <nav aria-label="Main" className={shell}>
      <Brand />
    </nav>
  );
}
