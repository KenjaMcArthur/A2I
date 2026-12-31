"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Play } from "lucide-react";
import type { Look } from "@/modules/presentation/look";
import type { Cover } from "@/modules/presentation/draw-slide";
import type { StudioSlide } from "@/modules/presentation/studio";
import { SlideCanvas } from "./slide-canvas";

/** Shows the slides full screen, in deck order and without the ones left out, after the cover if the theme has one. */
export function Present({ slides, cover, current, look, codeName, pictures }: { slides: StudioSlide[]; cover: Cover | null; current: number; look: Look; codeName: string; pictures?: string }) {
  const [at, setAt] = useState<number | null>(null);
  const stage = useRef<HTMLDivElement>(null);
  const included = slides.filter((s) => s.included);
  const shown: (StudioSlide | Cover)[] = cover && included.length ? [cover, ...included] : included;
  const isAt = (s: StudioSlide | Cover) => "number" in s && s.number === current;
  const open = at !== null;
  const last = shown.length - 1;
  const step = useCallback((by: number) => setAt((n) => (n === null ? n : Math.min(last, Math.max(0, n + by)))), [last]);

  useEffect(() => {
    if (!open) return;
    const before = document.activeElement as HTMLElement | null;
    stage.current?.focus();
    // Some browsers refuse full screen; the slides then fill the window instead.
    stage.current?.requestFullscreen?.().catch(() => {});
    const left = () => !document.fullscreenElement && setAt(null);
    document.addEventListener("fullscreenchange", left);
    return () => {
      document.removeEventListener("fullscreenchange", left);
      if (document.fullscreenElement) void document.exitFullscreen();
      before?.focus();
    };
  }, [open]);

  return (
    <>
      <button
        type="button"
        disabled={shown.length === 0}
        onClick={() => setAt(Math.max(0, shown.findIndex(isAt)))}
        className="inline-flex items-center gap-2 rounded-lg border border-line bg-card px-3 py-2 text-sm font-semibold text-ink hover:bg-surface disabled:opacity-50"
      >
        <Play className="size-4" aria-hidden />
        Present
      </button>
      {at !== null && shown[at] && (
        <div
          ref={stage}
          role="dialog"
          aria-modal="true"
          aria-label={`Presenting ${"number" in shown[at] ? `slide ${shown[at].number}` : "the cover"}, ${at + 1} of ${shown.length}`}
          tabIndex={-1}
          onClick={() => step(1)}
          onKeyDown={(e) => {
            if (["ArrowRight", "ArrowDown", "PageDown", " ", "Enter"].includes(e.key)) step(1);
            else if (["ArrowLeft", "ArrowUp", "PageUp"].includes(e.key)) step(-1);
            else if (e.key === "Home") setAt(0);
            else if (e.key === "End") setAt(last);
            else if (e.key === "Escape") setAt(null);
            else return;
            e.preventDefault();
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink outline-none"
        >
          <div style={{ width: "min(100vw, calc(100vh * 16 / 9))" }}>
            <SlideCanvas slide={shown[at]} look={look} codeName={codeName} pictures={pictures} />
          </div>
        </div>
      )}
    </>
  );
}
