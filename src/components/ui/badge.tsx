import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** Solid blocks are statuses, readable at a glance. The two pale ones are labels, such as a role or a type. */
const tones = {
  neutral: "border border-line bg-surface text-ink-muted",
  accent: "bg-tint text-link",
  good: "bg-good text-white",
  warning: "bg-warning-solid text-warning-ink",
  critical: "bg-critical text-white",
} as const;

export function Badge({ tone = "neutral", children }: { tone?: keyof typeof tones; children: ReactNode }) {
  return <span className={cn("inline-flex items-center rounded px-2.5 py-0.5 text-[13px] font-semibold", tones[tone])}>{children}</span>;
}
