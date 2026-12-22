import { Suspense } from "react";
import { Download } from "lucide-react";
import { PageBody, PageHero } from "@/components/ui/page-hero";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { getCurrentUser } from "@/security/session";
import { DRAFT, type SlideContent } from "@/modules/presentation/deck-data";
import type { GanttContent } from "@/modules/presentation/integration-slides";
import { getDeckPreview } from "@/modules/presentation/service";
import { loadAcquisitionForPage } from "../data";

export default function PresentationPage({ params }: PageProps<"/acquisitions/[id]/presentation">) {
  return (
    <Suspense fallback={<PageHero title="Presentation Studio" subtitle="Loading…" />}>
      <Presentation params={params} />
    </Suspense>
  );
}

async function Presentation({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { acquisition } = await loadAcquisitionForPage(id);
  const user = await getCurrentUser();
  const slides = await getDeckPreview(user.id, id);
  const drafts = slides.filter((s) => s.isDraft).length;

  return (
    <>
      <PageHero
        eyebrow={acquisition.codeName}
        title="Presentation Studio"
        subtitle="The executive deck, built only from approved records. Anything not yet approved is marked as draft, never filled in."
      />
      <PageBody>
        <Card className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="text-lg font-semibold text-ink">Executive deck: {slides.length} slides so far</div>
            <div className="mt-1 text-sm text-ink-muted">
              {drafts === 0 ? "Every slide is built from approved data." : `${drafts} of ${slides.length} slides still contain draft placeholders.`}{" "}
              Slides {slides.map((s) => s.number).join(", ").replace(/, (\d+)$/, " and $1")} are built now; the rest of the deck arrives in later milestones.
            </div>
          </div>
          <a
            href={`/acquisitions/${id}/presentation/deck`}
            download
            className="inline-flex items-center gap-2 rounded-lg bg-teal-800 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-700"
          >
            <Download className="size-4" aria-hidden />
            Download PowerPoint
          </a>
        </Card>
        {slides.map((s) => (
          <SlidePreview key={s.key} slide={s} />
        ))}
      </PageBody>
    </>
  );
}

function SlidePreview({ slide }: { slide: SlideContent }) {
  return (
    <section className="overflow-hidden rounded-card border border-line bg-card" aria-label={`Slide ${slide.number}`} data-testid={`slide-${slide.number}`}>
      <div className="flex items-start justify-between gap-4 bg-navy-900 px-6 py-4 text-white">
        <div>
          <div className="text-xs font-semibold tracking-[0.14em] text-teal-50/80 uppercase">Slide {slide.number}</div>
          <h2 className="mt-1 text-xl font-semibold">{slide.title}</h2>
        </div>
        {slide.isDraft ? <Badge tone="warning">{DRAFT}</Badge> : <Badge tone="good">All approved</Badge>}
      </div>
      <div className="p-6">
        {slide.layout === "gantt" && slide.gantt ? (
          <GanttPreview gantt={slide.gantt} />
        ) : slide.layout === "table" && slide.table ? (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left">
                  {slide.table.columns.map((c) => (
                    <th key={c} className="px-3 py-2 font-semibold text-ink">{c}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {slide.table.rows.map((r, i) => (
                  <tr key={i} className="border-t border-line">
                    {r.cells.map((cell, j) => (
                      <td
                        key={j}
                        className={`px-3 py-2 ${!r.approved ? "text-warning italic" : j === 0 && r.tone === "critical" ? "font-semibold text-critical" : j === 0 && r.tone === "warning" ? "font-semibold text-warning" : j === 0 ? "font-semibold text-ink" : "text-ink-muted"}`}
                      >
                        {cell}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
            {slide.table.footnote && <p className="mt-3 text-xs text-ink-subtle">{slide.table.footnote}</p>}
          </div>
        ) : slide.layout === "periods" ? (
          <table className="w-full max-w-2xl text-sm">
            <thead>
              <tr>
                <th />
                {slide.periods.map((p) => (
                  <th key={p} className="px-3 py-2 text-right font-semibold text-ink">
                    {p}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {[...new Set(slide.values.map((v) => v.fieldKey))].map((k) => {
                const cells = slide.values.filter((v) => v.fieldKey === k);
                return (
                  <tr key={k} className="border-t border-line">
                    <td className="py-2 pr-3 text-ink-muted">{cells[0].label}</td>
                    {cells.map((v, i) => (
                      <td key={i} className={`px-3 py-2 text-right ${v.approved ? "font-medium text-ink" : "text-warning italic"}`}>
                        {v.display}
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : (
          <dl className="grid gap-x-8 gap-y-3 md:grid-cols-3">
            {slide.values.map((v) => (
              <div key={v.fieldKey}>
                <dt className="text-xs text-ink-muted">{v.label}</dt>
                <dd className={v.approved ? "font-medium text-ink" : "text-sm text-warning italic"}>{v.display}</dd>
              </div>
            ))}
          </dl>
        )}
      </div>
    </section>
  );
}

const BAR: Record<string, string> = { CRITICAL: "bg-critical", HIGH: "bg-warning", NORMAL: "bg-teal-700" };

/** A preview of the slide 16 Gantt. The PowerPoint version is drawn with native, editable shapes. */
function GanttPreview({ gantt }: { gantt: GanttContent }) {
  const span = gantt.toDay - gantt.fromDay + 1;
  const pct = (day: number) => ((Math.min(gantt.toDay + 1, Math.max(gantt.fromDay, day)) - gantt.fromDay) / span) * 100;
  return (
    <div className="text-sm">
      <div className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-x-3">
        <div />
        <div className="relative h-6">
          {gantt.phases.map((p) => (
            <span key={p.label} className="absolute top-0 truncate border-l border-line pl-1 text-xs text-ink-muted" style={{ left: `${pct(p.from)}%`, width: `${pct(p.to + 1) - pct(p.from)}%` }}>
              {p.from === 0 && p.to === 0 ? "" : p.label}
            </span>
          ))}
        </div>
        {gantt.rows.length === 0 && <p className="col-span-2 py-4 text-warning italic">{gantt.emptyLabel ?? "Activities"}: {DRAFT}</p>}
        {gantt.rows.map((r) => (
          <div key={r.ref} className="contents">
            <div className="truncate border-t border-line py-1.5 text-ink" title={r.title}>
              <span className="font-mono text-xs text-ink-subtle">{r.ref}</span> {r.title}
            </div>
            <div className="relative border-t border-line">
              <span className="absolute top-1/2 h-0 border-l-2 border-dashed border-navy-900/50" style={{ left: `${pct(0)}%`, height: "100%", transform: "translateY(-50%)" }} aria-hidden />
              <span className={`absolute top-1/2 h-3 -translate-y-1/2 rounded-sm ${BAR[r.priority] ?? "bg-teal-700"}`} style={{ left: `${pct(r.startDay)}%`, width: `${Math.max(0.8, pct(r.endDay + 1) - pct(r.startDay))}%` }} />
            </div>
          </div>
        ))}
      </div>
      <p className="mt-3 text-xs text-ink-subtle">
        {gantt.legend
          ? `${gantt.legend}${gantt.hidden ? ` ${gantt.hidden} more not drawn.` : ""}`
          : `Red = critical, amber = high, teal = normal priority. Dashed line = Day 1 (completion).${gantt.hidden ? ` ${gantt.hidden} lower-priority activities not drawn.` : ""}`}
      </p>
    </div>
  );
}
