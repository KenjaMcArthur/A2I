import { Check } from "lucide-react";
import type { DealStage } from "@/generated/prisma/enums";
import { DEAL_STAGE_LABELS, LIFECYCLE_PATH } from "@/lib/labels";
import { cn } from "@/lib/utils";

/** Lifecycle progress from LOI to approved plan (design reference A timeline). */
export function StageTimeline({ stage }: { stage: DealStage }) {
  const currentIndex = LIFECYCLE_PATH.indexOf(stage);
  return (
    <ol className="flex items-start" aria-label="Deal lifecycle">
      {LIFECYCLE_PATH.map((s, i) => {
        const done = currentIndex > i;
        const current = currentIndex === i;
        return (
          <li key={s} className="relative flex flex-1 flex-col items-center text-center">
            {i > 0 && (
              <span
                aria-hidden
                className={cn("absolute top-3 right-1/2 h-0.5 w-full -translate-y-1/2", done || current ? "bg-teal-600" : "bg-line")}
              />
            )}
            <span
              className={cn(
                "relative z-10 flex size-6 items-center justify-center rounded-full border-2 bg-card",
                done && "border-good bg-good text-white",
                current && "border-teal-600 ring-4 ring-teal-50",
                !done && !current && "border-ink-subtle",
              )}
            >
              {done && <Check className="size-3.5" aria-hidden />}
              {current && <span className="size-2.5 rounded-full bg-teal-600" />}
            </span>
            <span className={cn("mt-2 px-1 text-xs", current ? "font-semibold text-ink" : "text-ink-muted")}>
              {DEAL_STAGE_LABELS[s]}
            </span>
            <span className={cn("text-[11px]", current ? "text-teal-700" : "text-ink-subtle")}>
              {done ? "Recorded" : current ? "Current" : "Upcoming"}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
