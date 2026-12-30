"use client";

import { useActionState, useEffect, useRef, useState, type CSSProperties } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import type { ActionState } from "@/modules/assessment/actions";
import { setSlideTitleAction } from "@/modules/presentation/actions";
import { DRAFT } from "@/modules/presentation/draft";
import type { Look } from "@/modules/presentation/look";
import type { StudioSlide, Warning } from "@/modules/presentation/studio";
import { SlideCanvas } from "./slide-canvas";
import { Feedback, IncludeButton } from "./studio-controls";

type Section = { key: string; label: string; from: number; to: number };
type Props = { acquisitionId: string; codeName: string; slides: StudioSlide[]; sources: Record<number, string>; sections: readonly Section[]; look: Look; pictures?: string; warnings: Warning[]; canEdit: boolean; first: number };

/** The slides themselves: a strip of small slides, the chosen one large, and what a reviewer should know about it. */
export function Workspace({ acquisitionId, codeName, slides, sources, sections, look, pictures, warnings, canEdit, first }: Props) {
  const [number, setNumber] = useState(first);
  const at = Math.max(0, slides.findIndex((s) => s.number === number));
  const slide = slides[at];
  const strip = useRef<HTMLOListElement>(null);
  // Keep the small copy of the open slide in sight, without moving the page itself.
  useEffect(() => {
    const list = strip.current;
    const small = list?.querySelector<HTMLElement>('[aria-current="true"]');
    if (!list || !small) return;
    const [inside, outside] = [small.getBoundingClientRect(), list.getBoundingClientRect()];
    if (inside.top < outside.top || inside.bottom > outside.bottom) list.scrollTop += inside.top - outside.top - 40;
  }, [number]);
  const show = (n: number) => {
    setNumber(n);
    window.history.replaceState(null, "", `?slide=${n}`); // so a reload or a copied link opens the same slide
  };
  const here = warnings.filter((w) => w.number === slide.number);

  return (
    <div className="grid gap-6 lg:grid-cols-[230px_minmax(0,1fr)]">
      <ol ref={strip} aria-label="Outline" className="flex max-h-[70vh] flex-col gap-6 overflow-y-auto pr-2 lg:max-h-[calc(100vh-9rem)]">
        {sections.map((sec) => {
          const inSection = slides.filter((s) => s.number >= sec.from && s.number <= sec.to);
          const numbers = inSection.map((s) => s.number);
          return (
            <li key={sec.key}>
              <div className="mb-2 text-sm font-semibold text-ink">{sec.label}</div>
              {canEdit && (
                <div className="mb-3 flex flex-wrap gap-2">
                  {inSection.some((s) => !s.included) && <IncludeButton acquisitionId={acquisitionId} slides={numbers} included label="Include all" name={`Include all of ${sec.label}`} />}
                  {inSection.some((s) => s.included) && <IncludeButton acquisitionId={acquisitionId} slides={numbers} included={false} label="Leave out all" name={`Leave out all of ${sec.label}`} />}
                </div>
              )}
              <ul className="flex flex-col gap-4">
                {inSection.map((s) => (
                  <li key={s.number} style={{ contentVisibility: "auto", containIntrinsicSize: "auto 190px" }}>
                    <button
                      type="button"
                      onClick={() => show(s.number)}
                      aria-current={s.number === slide.number ? "true" : undefined}
                      className={`block w-full rounded border-2 text-left focus-visible:outline-2 focus-visible:outline-link ${s.number === slide.number ? "border-link" : "border-line hover:border-ink-subtle"}`}
                    >
                      <span aria-hidden className={`pointer-events-none block ${s.included ? "" : "opacity-40"}`}>
                        <SlideCanvas slide={s} look={look} codeName={codeName} pictures={pictures} />
                      </span>
                      <span className={`block px-2 py-1.5 text-[13px] leading-snug ${s.included ? "text-ink" : "text-ink-subtle line-through"}`}>{s.number}. {s.title}</span>
                    </button>
                    <div className="mt-1 flex items-center justify-between gap-2">
                      {canEdit ? <IncludeButton acquisitionId={acquisitionId} slides={[s.number]} included={!s.included} label={s.included ? "Leave out" : "Include"} name={s.included ? `Leave out slide ${s.number}` : `Include slide ${s.number}`} /> : <span />}
                      {s.isDraft && <Badge tone="warning">Draft</Badge>}
                    </div>
                  </li>
                ))}
              </ul>
            </li>
          );
        })}
      </ol>

      <section aria-label={`Slide ${slide.number}`} data-testid={`slide-${slide.number}`} className="flex w-full flex-col gap-3 self-start" style={{ maxWidth: "max(480px, calc((100vh - 24rem) * 16 / 9))" }}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 text-sm text-ink">
            <span className="font-semibold">Slide {slide.number}</span>
            {slide.isDraft ? <Badge tone="warning">{DRAFT}</Badge> : <Badge tone="good">All approved</Badge>}
            {!slide.included && <Badge>Left out of exports</Badge>}
          </div>
          <div className="flex gap-2">
            <Step label="Previous slide" to={slides[at - 1]?.number} show={show}><ChevronLeft className="size-5" aria-hidden /></Step>
            <Step label="Next slide" to={slides[at + 1]?.number} show={show}><ChevronRight className="size-5" aria-hidden /></Step>
          </div>
        </div>
        <div className="border border-line shadow-sm">
          <SlideCanvas
            slide={slide}
            look={look}
            codeName={codeName}
            pictures={pictures}
            title={canEdit ? (style) => <TitleOnSlide key={`${slide.number} ${slide.title}`} acquisitionId={acquisitionId} slide={slide} style={style} /> : undefined}
          />
        </div>
        {canEdit && <TitleHelp key={slide.number} acquisitionId={acquisitionId} slide={slide} />}
        {here.length > 0 && (
          <ul aria-label="About this slide" className="flex flex-col gap-1 text-sm">
            {here.map((w) => <li key={w.message} className={w.tone === "warning" ? "text-warning" : "text-ink-muted"}>{w.message}</li>)}
          </ul>
        )}
        <details className="text-sm">
          <summary className="w-fit cursor-pointer font-medium text-link">Speaker notes and sources</summary>
          <p className="mt-2 max-h-72 overflow-y-auto whitespace-pre-line text-ink-muted">{sources[slide.number]}</p>
        </details>
      </section>
    </div>
  );
}

function Step({ label, to, show, children }: { label: string; to: number | undefined; show: (n: number) => void; children: React.ReactNode }) {
  return (
    <button type="button" aria-label={label} disabled={to === undefined} onClick={() => to !== undefined && show(to)} className="rounded-md border border-line bg-card p-2 text-ink hover:bg-surface focus-visible:outline-2 focus-visible:outline-link disabled:opacity-40">
      {children}
    </button>
  );
}

/** The title, typed on the slide. Enter or clicking elsewhere saves it; Escape puts it back. */
function TitleOnSlide({ acquisitionId, slide, style }: { acquisitionId: string; slide: StudioSlide; style: CSSProperties }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(setSlideTitleAction.bind(null, acquisitionId, slide.number), {});
  const [text, setText] = useState(slide.title);
  const form = useRef<HTMLFormElement>(null);
  const cancelled = useRef(false);
  return (
    <form ref={form} action={action} style={style}>
      <textarea
        name="title"
        value={text}
        maxLength={160}
        rows={1}
        disabled={pending}
        aria-label={`Title for slide ${slide.number}`}
        onChange={(e) => setText(e.target.value.replace(/\n/g, " "))}
        onKeyDown={(e) => {
          if (e.key === "Escape") cancelled.current = true;
          if (e.key === "Escape" || e.key === "Enter") {
            e.preventDefault();
            e.currentTarget.blur();
          }
        }}
        onBlur={() => {
          if (cancelled.current) setText(slide.title);
          else if (text.trim() !== slide.title) form.current?.requestSubmit();
          cancelled.current = false;
        }}
        className="field-sizing-content max-h-full w-full resize-none overflow-hidden bg-transparent outline-1 outline-offset-2 outline-current/50 outline-dashed focus:outline-2 focus:outline-solid"
        style={{ font: "inherit", lineHeight: "inherit", color: "inherit", textAlign: "inherit", letterSpacing: "inherit" }}
      />
      {state.error && <span role="alert" className="absolute top-full left-0 z-10 rounded bg-critical px-2 py-1 text-sm text-white">{state.error}</span>}
    </form>
  );
}

/** Under the slide: how to edit the title, and the way back to the one built from the records. */
function TitleHelp({ acquisitionId, slide }: { acquisitionId: string; slide: StudioSlide }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(setSlideTitleAction.bind(null, acquisitionId, slide.number), {});
  return (
    <div className="flex flex-wrap items-center gap-3 text-sm text-ink-muted">
      <span>Click the title to reword it. Figures and tables come from approved records, so change those in their own pages.</span>
      {slide.titleEditedBy && (
        <form action={action}>
          <button type="submit" name="intent" value="reset" disabled={pending} className="font-medium text-link hover:underline disabled:opacity-60">Use the built title</button>
        </form>
      )}
      <Feedback state={state} />
    </div>
  );
}
