import { cn } from "@/lib/utils";

/** The pink line marks the page you are on. */
export const barLink = (active: boolean) =>
  cn(
    "flex h-full shrink-0 items-center gap-2 border-b-4 px-3 text-[15px] whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-highlight",
    active ? "border-highlight font-bold text-white" : "border-transparent text-white/80 hover:text-white",
  );
