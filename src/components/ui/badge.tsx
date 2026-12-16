import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

const tones = {
  neutral: "bg-slate-100 text-ink-muted",
  teal: "bg-teal-50 text-teal-800",
  good: "bg-good/10 text-good",
  warning: "bg-warning/10 text-warning",
  critical: "bg-critical/10 text-critical",
} as const;

export function Badge({ tone = "neutral", children }: { tone?: keyof typeof tones; children: ReactNode }) {
  return <span className={cn("inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium", tones[tone])}>{children}</span>;
}
