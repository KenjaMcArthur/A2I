import { cn } from "@/lib/utils";

/** One headline figure: a large number over its label. */
export function Stat({ value, label, tone = "text-link" }: { value: string | number; label: string; tone?: string }) {
  return (
    <div className="border-t border-line pt-3">
      <div className={cn("tabular text-[34px] leading-tight font-extrabold tracking-tight", tone)}>{value}</div>
      <div className="text-sm text-ink-muted">{label}</div>
    </div>
  );
}
