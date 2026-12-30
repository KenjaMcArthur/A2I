import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** A section of a page: open on the white page under a strong rule, instead of a box around everything. */
export function Card({ className, children }: { className?: string; children: ReactNode }) {
  return <section className={cn("border-t-2 border-ink pt-5", className)}>{children}</section>;
}

/** `description` is what a person needs before they act. Anything longer goes in `help`, one click away. */
export function SectionTitle({ title, description, help }: { title: string; description?: string; help?: string }) {
  return (
    <div className="mb-4">
      <h2 className="text-xl font-bold tracking-tight text-ink">{title}</h2>
      {description && <p className="mt-1 max-w-[70ch] text-sm text-ink-muted">{description}</p>}
      {help && (
        <details className="mt-1 text-sm">
          <summary className="w-fit cursor-pointer font-medium text-link" aria-label={`How this works: ${title}`}>How this works</summary>
          <p className="mt-1 max-w-[70ch] text-ink-muted">{help}</p>
        </details>
      )}
    </div>
  );
}
