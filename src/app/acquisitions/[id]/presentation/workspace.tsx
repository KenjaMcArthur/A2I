"use client";

import { useEffect, useRef, useState, useTransition, type CSSProperties } from "react";
import Link from "next/link";
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import type { ActionState } from "@/modules/assessment/actions";
import { editSlideAction, type SlideEdit } from "@/modules/presentation/actions";
import type { SlideComment } from "@/modules/presentation/deck-data";
import { DRAFT } from "@/modules/presentation/draft";
import { ARRANGEMENTS, wordsArea, type Cover, type TextShape } from "@/modules/presentation/draw-slide";
import type { Look } from "@/modules/presentation/look";
import type { StudioSlide, Warning } from "@/modules/presentation/studio";
import { slideFigures } from "@/modules/presentation/typed-figures";
import { Present } from "./present";
import { SlideCanvas } from "./slide-canvas";
import { Feedback, IncludeButton } from "./studio-controls";
import { BoxHandles, INHERIT, ON_SLIDE, Words, type Inserter } from "./words";

type Section = { key: string; label: string; from: number; to: number };
type Props = {
  acquisitionId: string;
  codeName: string;
  slides: StudioSlide[]; // in deck order
  sources: Record<number, string>;
  sections: readonly Section[];
  look: Look;
  cover: Cover | null; // null when the theme has no title page
  pictures?: string;
  warnings: Warning[];
  canEdit: boolean;
  reordered: boolean;
  first: number;
};

const tool = "inline-flex items-center gap-1.5 rounded-lg border border-line bg-card px-3 py-2 text-sm font-semibold text-ink hover:bg-surface disabled:opacity-50";
const small = "rounded border border-line bg-card p-1 text-ink hover:bg-surface focus-visible:outline-2 focus-visible:outline-link disabled:opacity-40";

/** The slides themselves: a strip of small slides, the chosen one large to work on, and what a reviewer should know. */
export function Workspace({ acquisitionId, codeName, slides, sources, sections, look, cover, pictures, warnings, canEdit, reordered, first }: Props) {
  const [number, setNumber] = useState(first);
  const [state, setState] = useState<ActionState & { slide?: number }>({});
  const [pending, start] = useTransition();
  const at = Math.max(0, slides.findIndex((s) => s.number === number));
  const slide = slides[at];
  const show = (n: number) => {
    setNumber(n);
    window.history.replaceState(null, "", `?slide=${n}`); // so a reload or a copied link opens the same slide
  };
  const send = (n: number, edit: SlideEdit) => start(async () => setState({ ...(await editSlideAction(acquisitionId, n, edit)), slide: n }));

  return (
    <div className="grid gap-6 lg:grid-cols-[230px_minmax(0,1fr)]">
      <Strip {...{ acquisitionId, codeName, slides, sections, look, cover, pictures, canEdit, reordered, pending }} current={slide.number} show={show} send={send} />
      <section aria-label={`Slide ${slide.number}`} data-testid={`slide-${slide.number}`} className="flex w-full flex-col gap-3 self-start" style={{ maxWidth: "max(480px, calc((100vh - 24rem) * 16 / 9))" }}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 text-sm text-ink">
            <span className="font-semibold">Slide {slide.number}</span>
            {slide.isDraft ? <Badge tone="warning">{DRAFT}</Badge> : <Badge tone="good">All approved</Badge>}
            {!slide.included && <Badge>Left out of exports</Badge>}
          </div>
          <div className="flex gap-2">
            <Present slides={slides} cover={cover} current={slide.number} look={look} codeName={codeName} pictures={pictures} />
            <Step label="Previous slide" to={slides[at - 1]?.number} show={show}><ChevronLeft className="size-5" aria-hidden /></Step>
            <Step label="Next slide" to={slides[at + 1]?.number} show={show}><ChevronRight className="size-5" aria-hidden /></Step>
          </div>
        </div>
        <SlideEditor
          key={slide.number}
          {...{ acquisitionId, codeName, slide, look, pictures, canEdit, pending }}
          sources={sources[slide.number]}
          warnings={warnings.filter((w) => w.number === slide.number)}
          state={state.slide === slide.number ? state : {}}
          send={(edit) => send(slide.number, edit)}
        />
      </section>
    </div>
  );
}

type StripProps = Pick<Props, "acquisitionId" | "codeName" | "slides" | "sections" | "look" | "cover" | "pictures" | "canEdit" | "reordered"> & { pending: boolean; current: number; show: (n: number) => void; send: (n: number, edit: SlideEdit) => void };

/** The strip on the left. Slides can be dragged, or moved with the arrow buttons. */
function Strip({ acquisitionId, codeName, slides, sections, look, cover, pictures, canEdit, reordered, pending, current, show, send }: StripProps) {
  const list = useRef<HTMLOListElement>(null);
  const dragged = useRef<number | null>(null);
  // Keep the small copy of the open slide in sight, without moving the page itself.
  useEffect(() => {
    const strip = list.current;
    const open = strip?.querySelector<HTMLElement>('[aria-current="true"]');
    if (!strip || !open) return;
    const [inside, outside] = [open.getBoundingClientRect(), strip.getBoundingClientRect()];
    if (inside.top < outside.top || inside.bottom > outside.bottom) strip.scrollTop += inside.top - outside.top - 40;
  }, [current]);

  // A heading each time the section changes. In the standard order that is once per section.
  const runs: { section: Section; from: number; slides: StudioSlide[] }[] = [];
  slides.forEach((s, i) => {
    const section = sections.find((x) => s.number >= x.from && s.number <= x.to)!;
    if (runs.at(-1)?.section !== section) runs.push({ section, from: i, slides: [] });
    runs.at(-1)!.slides.push(s);
  });

  return (
    <ol ref={list} aria-label="Outline" className="flex max-h-[70vh] flex-col gap-6 overflow-y-auto pr-2 lg:max-h-[calc(100vh-9rem)]">
      {cover && (
        <li aria-label="Cover">
          <div aria-hidden className="pointer-events-none rounded border-2 border-line"><SlideCanvas slide={cover} look={look} codeName={codeName} pictures={pictures} /></div>
          <p className="px-2 py-1.5 text-[13px] leading-snug text-ink-muted">Cover, from your template. A2IK adds the version and date when you export.</p>
        </li>
      )}
      {runs.map((run, r) => {
        const all = slides.filter((s) => s.number >= run.section.from && s.number <= run.section.to);
        const firstRun = runs.findIndex((x) => x.section === run.section) === r;
        return (
          <li key={`${run.section.key}-${run.slides[0].number}`}>
            <div className="mb-2 text-sm font-semibold text-ink">{run.section.label}</div>
            {canEdit && r === 0 && reordered && (
              <button type="button" disabled={pending} onClick={() => send(current, { kind: "standard-order" })} className="mb-3 text-sm font-medium text-link hover:underline disabled:opacity-60">Use the standard order</button>
            )}
            {canEdit && firstRun && (
              <div className="mb-3 flex flex-wrap gap-2">
                {all.some((s) => !s.included) && <IncludeButton acquisitionId={acquisitionId} slides={all.map((s) => s.number)} included label="Include all" name={`Include all of ${run.section.label}`} />}
                {all.some((s) => s.included) && <IncludeButton acquisitionId={acquisitionId} slides={all.map((s) => s.number)} included={false} label="Leave out all" name={`Leave out all of ${run.section.label}`} />}
              </div>
            )}
            <ul className="flex flex-col gap-4">
              {run.slides.map((s, j) => {
                const i = run.from + j;
                return (
                  <li
                    key={s.number}
                    draggable={canEdit}
                    onDragStart={(e) => {
                      dragged.current = s.number;
                      e.dataTransfer.effectAllowed = "move";
                      e.dataTransfer.setData("text/plain", `Slide ${s.number}`);
                    }}
                    onDragEnd={() => (dragged.current = null)}
                    onDragOver={(e) => dragged.current !== null && e.preventDefault()}
                    onDrop={(e) => {
                      const moving = dragged.current;
                      if (moving === null) return;
                      e.preventDefault();
                      const { top, height } = e.currentTarget.getBoundingClientRect();
                      const before = e.clientY < top + height / 2 ? s.number : (slides[i + 1]?.number ?? null);
                      if (moving !== s.number && before !== moving) send(moving, { kind: "move", before });
                    }}
                    style={{ contentVisibility: "auto", containIntrinsicSize: "auto 190px" }}
                  >
                    <button
                      type="button"
                      onClick={() => show(s.number)}
                      aria-current={s.number === current ? "true" : undefined}
                      className={`block w-full rounded border-2 text-left focus-visible:outline-2 focus-visible:outline-link ${s.number === current ? "border-link" : "border-line hover:border-ink-subtle"}`}
                    >
                      <span aria-hidden className={`pointer-events-none block ${s.included ? "" : "opacity-40"}`}>
                        <SlideCanvas slide={s} look={look} codeName={codeName} pictures={pictures} />
                      </span>
                      <span className={`block px-2 py-1.5 text-[13px] leading-snug ${s.included ? "text-ink" : "text-ink-subtle line-through"}`}>{s.number}. {s.title}</span>
                    </button>
                    <div className="mt-1 flex items-center gap-1">
                      {canEdit && (
                        <>
                          <IncludeButton acquisitionId={acquisitionId} slides={[s.number]} included={!s.included} label={s.included ? "Leave out" : "Include"} name={s.included ? `Leave out slide ${s.number}` : `Include slide ${s.number}`} />
                          <button type="button" aria-label={`Move slide ${s.number} up`} disabled={pending || i === 0} onClick={() => send(s.number, { kind: "move", before: slides[i - 1].number })} className={small}>
                            <ChevronUp className="size-4" aria-hidden />
                          </button>
                          <button type="button" aria-label={`Move slide ${s.number} down`} disabled={pending || i === slides.length - 1} onClick={() => send(s.number, { kind: "move", before: slides[i + 2]?.number ?? null })} className={small}>
                            <ChevronDown className="size-4" aria-hidden />
                          </button>
                        </>
                      )}
                      {s.isDraft && <span className="ml-auto"><Badge tone="warning">Draft</Badge></span>}
                    </div>
                  </li>
                );
              })}
            </ul>
          </li>
        );
      })}
    </ol>
  );
}

/** Where the records behind each slide are changed. */
const RECORDS: [number[], string][] = [
  [[3, 7, 8, 9, 10], "/analysis"],
  [[4, 11, 12, 13, 14, 16, 17, 25, 26, 27], "/integration"],
  [[15], "/people"],
  [[18, 19, 20, 21, 22, 23, 24], "/value-creation"],
];

type EditorProps = Pick<Props, "acquisitionId" | "codeName" | "look" | "pictures" | "warnings" | "canEdit"> & { slide: StudioSlide; sources: string; pending: boolean; state: ActionState; send: (edit: SlideEdit) => void };

/** The open slide. Words are typed on it; figures are locked, and clicking one says where it comes from. */
function SlideEditor({ acquisitionId, codeName, slide, sources, look, pictures, warnings, canEdit, pending, state, send }: EditorProps) {
  const [newTakeaway, setNewTakeaway] = useState(false);
  const [moving, setMoving] = useState<SlideComment | null>(null); // a box being dragged, before it is saved
  const [picked, setPicked] = useState<string | null>(null);
  const [inUse, setInUse] = useState<Inserter | null>(null); // the words the person was last in
  const { typed } = slide;
  const figures = slideFigures(slide);
  const pickedFigure = figures.find((f) => f.display === picked);

  // While editing, every box shows, also an empty one; exports leave empty ones out.
  const boxes = typed.comments.map((c) => (moving?.id === c.id ? { ...moving, text: c.text } : c));
  const drawn = canEdit
    ? { ...slide, takeaway: slide.takeaway ?? (newTakeaway ? "" : undefined), comments: boxes.map((c) => ({ ...c, text: slide.comments?.find((x) => x.id === c.id)?.text ?? "" })) }
    : slide;
  const area = wordsArea(drawn, look);
  const tall = Boolean(slide.gantt) || (slide.table?.rows.length ?? 0) > 8; // no room left below the figures

  const edit = (shape: TextShape, style: CSSProperties) => {
    const box = boxes.findIndex((c) => c.id === shape.words);
    const shared = { onUse: setInUse, className: ON_SLIDE, style: INHERIT };
    if (shape.title) {
      return <div key="title" style={style}><Words {...shared} raw={typed.title ?? slide.codeTitle} shown={slide.title} label={`Title for slide ${slide.number}`} limit={160} save={(text) => send({ kind: "title", text })} /></div>;
    }
    if (shape.words === "takeaway") {
      return <div key="takeaway" style={style}><Words {...shared} raw={typed.takeaway ?? ""} shown={slide.takeaway ?? ""} label={`Takeaway for slide ${slide.number}`} placeholder="Write the takeaway" limit={200} focus={newTakeaway} save={(text) => send({ kind: "takeaway", text })} /></div>;
    }
    return <div key={shape.words} style={style}><Words {...shared} raw={boxes[box].text} shown={shape.text} label={`Commentary ${box + 1} on slide ${slide.number}`} placeholder="Write your commentary" limit={600} lines save={(text) => send({ kind: "comment", id: boxes[box].id, text })} /></div>;
  };

  return (
    <>
      <div data-slide className="border border-line shadow-sm">
        <SlideCanvas slide={drawn} look={look} codeName={codeName} pictures={pictures} edit={canEdit ? edit : undefined} onCell={canEdit ? setPicked : undefined}>
          {canEdit &&
            boxes.map((c, i) => (
              <BoxHandles
                key={c.id}
                box={c}
                area={area}
                name={`commentary ${i + 1}`}
                preview={(b) => setMoving({ ...c, ...b })}
                done={(b) => send({ kind: "place-comment", id: c.id, x: b.x, y: b.y, w: b.w, h: b.h })}
                remove={() => send({ kind: "delete-comment", id: c.id })}
              />
            ))}
        </SlideCanvas>
      </div>

      {canEdit && (
        <div className="flex flex-wrap items-center gap-2">
          {!typed.takeaway && !newTakeaway && <button type="button" onClick={() => setNewTakeaway(true)} className={tool}>Add a takeaway</button>}
          <button type="button" disabled={pending || typed.comments.length >= 4} onClick={() => send({ kind: "add-comment", room: tall ? "side" : "below" })} className={tool}>Add commentary</button>
          <label className="flex items-center gap-2 text-sm text-ink">
            Layout
            <select value={slide.arrangement ?? "standard"} disabled={pending} onChange={(e) => send({ kind: "layout", key: e.target.value })} className="rounded-lg border border-line bg-card px-3 py-2 text-sm">
              {ARRANGEMENTS.filter((a) => !a.chartOnly || slide.chart).map((a) => <option key={a.key} value={a.key}>{a.label}</option>)}
            </select>
          </label>
          {typed.title && <button type="button" disabled={pending} onClick={() => send({ kind: "title", text: "" })} className="text-sm font-medium text-link hover:underline disabled:opacity-60">Use the built title</button>}
          <Feedback state={state} />
        </div>
      )}
      {canEdit && <p className="text-sm text-ink-muted">Click any dashed words to change them. {slide.number === 15 ? "Only people who may open the People page can read what you write on this slide." : slide.number === 26 ? "Only the deal team can read what you write on this slide." : "Everyone on the deal can read what you write."}</p>}

      {warnings.length > 0 && (
        <ul aria-label="About this slide" className="flex flex-col gap-1 text-sm">
          {warnings.map((w) => <li key={w.message} className={w.blocks ? "font-medium text-critical" : w.tone === "warning" ? "text-warning" : "text-ink-muted"}>{w.message}</li>)}
        </ul>
      )}
      {canEdit && slide.changedFigures.length > 0 && <button type="button" disabled={pending} onClick={() => send({ kind: "wording-ok" })} className={`${tool} self-start`}>My wording is still right</button>}

      {picked && (
        <p role="status" className="rounded-lg bg-surface px-3 py-2 text-sm text-ink">
          <span className="font-semibold">Locked: {pickedFigure ? `${pickedFigure.name}, ${pickedFigure.display}. ` : `"${picked}". `}</span>
          {pickedFigure ? `${pickedFigure.source}. ` : "It comes from the records, listed under Sources below. "}
          <Link href={`/acquisitions/${acquisitionId}${RECORDS.find(([n]) => n.includes(slide.number))?.[1] ?? ""}`} className="font-medium text-link hover:underline">Open the records behind this slide</Link>
        </p>
      )}

      {canEdit && (
        <label className="mt-2 block text-sm font-semibold text-ink">
          Your speaker notes
          <Words
            raw={typed.notes ?? ""}
            shown={slide.ownNotes ?? ""}
            label={`Speaker notes for slide ${slide.number}`}
            placeholder="What you want to say on this slide"
            limit={3000}
            lines
            onUse={setInUse}
            save={(text) => send({ kind: "notes", text })}
            className="field-sizing-content mt-1 block max-h-72 min-h-20 w-full rounded-lg border border-line bg-card px-3 py-2 text-sm font-normal outline-none focus:border-link focus:ring-2 focus:ring-tint"
          />
        </label>
      )}
      {!canEdit && slide.ownNotes && <p className="text-sm whitespace-pre-line text-ink"><span className="font-semibold">Speaker notes: </span>{slide.ownNotes}</p>}

      {canEdit && figures.length > 0 && (
        <details className="text-sm">
          <summary className="w-fit cursor-pointer font-medium text-link">Insert an approved figure ({figures.length})</summary>
          <p className="mt-2 text-ink-muted">Click in your words first, then insert. The figure follows its record: when the record changes, so does your slide.</p>
          <ul aria-label="Approved figures on this slide" className="mt-2 max-h-72 divide-y divide-line overflow-y-auto">
            {figures.map((f) => (
              <li key={f.name} className="flex items-center justify-between gap-3 py-1.5">
                <span className="text-ink">{f.name}: <span className="font-semibold">{f.display}</span></span>
                <button type="button" aria-label={`Insert ${f.name}`} onMouseDown={(e) => e.preventDefault()} disabled={!inUse} onClick={() => inUse?.insert(f.name)} className={small}>Insert</button>
              </li>
            ))}
          </ul>
        </details>
      )}
      <details className="text-sm">
        <summary className="w-fit cursor-pointer font-medium text-link">Sources</summary>
        <p className="mt-2 max-h-72 overflow-y-auto whitespace-pre-line text-ink-muted">{sources}</p>
      </details>
    </>
  );
}

function Step({ label, to, show, children }: { label: string; to: number | undefined; show: (n: number) => void; children: React.ReactNode }) {
  return (
    <button type="button" aria-label={label} disabled={to === undefined} onClick={() => to !== undefined && show(to)} className="rounded-md border border-line bg-card p-2 text-ink hover:bg-surface focus-visible:outline-2 focus-visible:outline-link disabled:opacity-40">
      {children}
    </button>
  );
}
