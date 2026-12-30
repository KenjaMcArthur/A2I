import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** A section of a page: open on the white page under a strong rule, instead of a box around everything. */
export function Card({ className, children }: { className?: string; children: ReactNode }) {
  return <section className={cn("border-t-2 border-ink pt-5", className)}>{children}</section>;
}

export function SectionTitle({ title, description }: { title: string; description?: string }) {
  return (
    <div className="mb-4">
      <h2 className="text-xl font-bold tracking-tight text-ink">{title}</h2>
      {description && <p className="mt-1 max-w-[70ch] text-sm text-ink-muted">{description}</p>}
    </div>
  );
}
