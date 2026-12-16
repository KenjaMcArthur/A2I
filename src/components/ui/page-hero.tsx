import type { ReactNode } from "react";
import { AskA2ikButton } from "@/components/layout/ask-a2ik";

/** Navy page banner: identity on the left, Ask A2IK on the right (design reference A). */
export function PageHero({ eyebrow, title, subtitle, children }: { eyebrow?: string; title: string; subtitle?: ReactNode; children?: ReactNode }) {
  return (
    <header className="bg-gradient-to-br from-navy-900 via-navy-800 to-navy-700 px-10 py-9 text-white">
      <div className="mx-auto flex max-w-[1200px] items-start justify-between gap-8">
        <div className="min-w-0">
          {eyebrow && <div className="text-xs font-semibold tracking-[0.14em] text-teal-50/80 uppercase">{eyebrow}</div>}
          <h1 className="mt-1 text-[32px] leading-tight font-semibold">{title}</h1>
          {subtitle && <div className="mt-2 text-[15px] text-slate-200">{subtitle}</div>}
          {children}
        </div>
        <AskA2ikButton />
      </div>
    </header>
  );
}

export function PageBody({ children }: { children: ReactNode }) {
  return <div className="mx-auto flex max-w-[1200px] flex-col gap-8 px-10 py-9">{children}</div>;
}
