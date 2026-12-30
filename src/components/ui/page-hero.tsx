import type { ReactNode } from "react";

/** The top of every page: whose deal it is, the page's name in large type, and one line about it. */
export function PageHero({ eyebrow, title, subtitle, children }: { eyebrow?: string; title: string; subtitle?: ReactNode; children?: ReactNode }) {
  return (
    <header className="mx-auto max-w-[1360px] px-8 pt-9">
      {eyebrow && <div className="text-[15px] font-semibold text-link">{eyebrow}</div>}
      <h1 className="text-[36px] leading-tight font-extrabold tracking-tight text-ink">{title}</h1>
      {subtitle && <div className="mt-1.5 max-w-[80ch] text-base text-ink-muted">{subtitle}</div>}
      {children}
    </header>
  );
}

/** The page's sections. A section right after a row of tabs drops its rule: the tabs already have one. */
export function PageBody({ children }: { children: ReactNode }) {
  return <div className="mx-auto flex max-w-[1360px] flex-col gap-10 px-8 py-8 [&>nav+section]:-mt-3 [&>nav+section]:border-t-0 [&>nav+section]:pt-0">{children}</div>;
}
