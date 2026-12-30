import { Suspense } from "react";
import { headers } from "next/headers";
import { Download } from "lucide-react";
import { PageBody, PageHero } from "@/components/ui/page-hero";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { getCurrentUser } from "@/security/session";
import { DRAFT } from "@/modules/presentation/deck-data";
import type { GanttContent } from "@/modules/presentation/integration-slides";
import { getStudio } from "@/modules/presentation/service";
import { canOpenHere } from "@/modules/presentation/open-deck";
import { SECTIONS, type StudioSlide } from "@/modules/presentation/studio";
import { CheckReturnedDeck, OpenInPowerPoint } from "./deck-tools";
import { ApproveDeckForm, IncludeButton, TitleEditor } from "./studio-controls";
import { loadAcquisitionForPage } from "../data";

export default function PresentationPage({ params }: PageProps<"/acquisitions/[id]/presentation">) {
  return (
    <Suspense fallback={<PageHero title="Presentation Studio" subtitle="Loading…" />}>
      <Presentation params={params} />
    </Suspense>
  );
}

const dateFmt = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const button = "inline-flex items-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold";

async function Presentation({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { acquisition } = await loadAcquisitionForPage(id);
  const user = await getCurrentUser();
  const studio = await getStudio(user.id, id);
  const { slides, warnings, approval, canEdit, canApprove } = studio;
  const canOpen = canOpenHere((await headers()).get("host"));
  const included = slides.filter((s) => s.included);
  const drafts = included.filter((s) => s.isDraft).length;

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
            <div className="text-lg font-semibold text-ink">Executive deck: {slides.length} slides</div>
            <div className="mt-1 text-sm text-ink-muted">
              {included.length === slides.length ? "All slides go into exports. " : `${included.length} of ${slides.length} slides go into exports. `}
              {drafts === 0 ? "Every exported slide is built from approved data." : `${drafts} of ${included.length} exported slides still contain draft placeholders.`}
            </div>
            <div className="mt-2">
              {approval?.current ? (
                <Badge tone="good">Approved version {approval.version}</Badge>
              ) : approval ? (
                <Badge tone="warning">Changed since version {approval.version} was approved</Badge>
              ) : (
                <Badge tone="neutral">Not approved yet</Badge>
              )}
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {canOpen && <OpenInPowerPoint acquisitionId={id} className={`${button} bg-teal-800 text-white hover:bg-teal-700`} />}
            <a
              href={`/acquisitions/${id}/presentation/deck`}
              download
              className={`${button} ${canOpen ? "border border-line bg-card text-ink hover:bg-surface" : "bg-teal-800 text-white hover:bg-teal-700"}`}
            >
              <Download className="size-4" aria-hidden />
              Download PowerPoint
            </a>
            <a href={`/acquisitions/${id}/presentation/workbook`} download className={`${button} border border-line bg-card text-ink hover:bg-surface`}>
              <Download className="size-4" aria-hidden />
              Download Excel tables
            </a>
            <a href={`/acquisitions/${id}/presentation/pdf`} download className={`${button} border border-line bg-card text-ink hover:bg-surface`}>
              <Download className="size-4" aria-hidden />
              Download PDF tables
            </a>
          </div>
        </Card>

        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <h2 className="text-base font-semibold text-ink">Outline</h2>
            <p className="mt-1 text-sm text-ink-muted">{canEdit ? "Choose which sections and slides go into exports." : "The slides in each section."}</p>
            <ol aria-label="Outline" className="mt-4 flex flex-col gap-4">
              {SECTIONS.map((sec) => {
                const inSection = slides.filter((s) => s.number >= sec.from && s.number <= sec.to);
                const numbers = inSection.map((s) => s.number);
                return (
                  <li key={sec.key}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-ink">{sec.label}</span>
                      {canEdit && (
                        <span className="flex gap-2">
                          {inSection.some((s) => !s.included) && <IncludeButton acquisitionId={id} slides={numbers} included label={`Include all of ${sec.label}`} />}
                          {inSection.some((s) => s.included) && <IncludeButton acquisitionId={id} slides={numbers} included={false} label={`Leave out all of ${sec.label}`} />}
                        </span>
                      )}
                    </div>
                    <ul className="mt-1 flex flex-col gap-1">
                      {inSection.map((s) => (
                        <li key={s.number} className={`flex items-center justify-between gap-3 text-sm ${s.included ? "text-ink" : "text-ink-subtle line-through"}`}>
                          <a href={`#slide-${s.number}`} className="truncate hover:underline">
                            {s.number}. {s.title}
                          </a>
                          <span className="flex shrink-0 items-center gap-2">
                            {s.isDraft && <Badge tone="warning">Draft</Badge>}
                            {canEdit && (
                              <IncludeButton acquisitionId={id} slides={[s.number]} included={!s.included} label={s.included ? `Leave out slide ${s.number}` : `Include slide ${s.number}`} />
                            )}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </li>
                );
              })}
            </ol>
          </Card>

          <div className="flex flex-col gap-6">
            <Card>
              <h2 className="text-base font-semibold text-ink">Review warnings</h2>
              {warnings.length === 0 ? (
                <p className="mt-2 text-sm text-good">Nothing to review: every exported slide is approved and built from the records.</p>
              ) : (
                <ul aria-label="Review warnings" className="mt-3 flex flex-col gap-2 text-sm">
                  {warnings.map((w, i) => (
                    <li key={i} className={w.tone === "warning" ? "text-warning" : "text-ink-muted"}>
                      {w.number > 0 ? <a href={`#slide-${w.number}`} className="font-medium hover:underline">Slide {w.number}: </a> : null}
                      {w.message}
                    </li>
                  ))}
                </ul>
              )}
            </Card>
            <Card>
              <h2 className="text-base font-semibold text-ink">Approval</h2>
              <p className="mt-1 text-sm text-ink-muted">
                {approval
                  ? `Version ${approval.version} approved by ${approval.by} on ${dateFmt.format(approval.at)}${approval.note ? ` ("${approval.note}")` : ""}. ${approval.current ? "Exports match it." : "Records, titles or choices have changed since, so exports are marked as not approved."}`
                  : "The Portfolio Director approves a version of the deck once every exported slide is approved. Exports then say whether they match it."}
              </p>
              {canApprove && !approval?.current && (
                <div className="mt-4">
                  <ApproveDeckForm acquisitionId={id} />
                </div>
              )}
            </Card>
            {canEdit && (
              <Card>
                <h2 className="text-base font-semibold text-ink">Use the deck in Canva</h2>
                {approval?.current ? (
                  <>
                    <p className="mt-1 text-sm text-ink-muted">
                      This version draws the chart with shapes and adds visible sources slides, because Canva can&apos;t import PowerPoint charts and may drop
                      speaker notes.
                    </p>
                    <form action={`/acquisitions/${id}/presentation/canva`} method="post" className="mt-4 flex flex-col items-start gap-3">
                      <label className="flex items-start gap-2 text-sm text-ink">
                        <input type="checkbox" name="synthetic" value="yes" required className="mt-1" />
                        This deal holds synthetic data only. I know Canva will store the deck on its own servers.
                      </label>
                      <button type="submit" className={`${button} border border-line bg-card text-ink hover:bg-surface`}>
                        <Download className="size-4" aria-hidden />
                        Download for Canva
                      </button>
                    </form>
                    <ol className="mt-4 list-decimal pl-5 text-sm text-ink-muted">
                      <li>Open canva.com, sign in and choose Upload.</li>
                      <li>Pick the downloaded file, then open it from your projects.</li>
                      <li>Compare the figures with the Studio before you share it.</li>
                    </ol>
                  </>
                ) : (
                  <p className="mt-1 text-sm text-ink-muted">
                    Available once the Portfolio Director has approved this version of the deck. Drafts stay out of Canva, because Canva stores files on its own servers.
                  </p>
                )}
              </Card>
            )}
            {canEdit && (
              <Card>
                <h2 className="text-base font-semibold text-ink">Check a returned deck</h2>
                <p className="mt-1 mb-4 text-sm text-ink-muted">
                  Someone edited the PowerPoint? Choose their file to see which words, figures and slides differ from the copy A2IK sent. It doesn&apos;t
                  compare pictures, colours, positions or speaker notes. The file isn&apos;t kept.
                </p>
                <CheckReturnedDeck acquisitionId={id} />
              </Card>
            )}
          </div>
        </div>

        {slides.map((s) => (
          <SlidePreview key={s.key} slide={s} acquisitionId={id} canEdit={canEdit} />
        ))}
      </PageBody>
    </>
  );
}

function SlidePreview({ slide, acquisitionId, canEdit }: { slide: StudioSlide; acquisitionId: string; canEdit: boolean }) {
  return (
    <section
      id={`slide-${slide.number}`}
      className={`scroll-mt-6 overflow-hidden rounded-card border border-line bg-card ${slide.included ? "" : "opacity-60"}`}
      aria-label={`Slide ${slide.number}`}
      data-testid={`slide-${slide.number}`}
    >
      <div className="flex items-start justify-between gap-4 bg-navy-900 px-6 py-4 text-white">
        <div>
          <div className="text-xs font-semibold tracking-[0.14em] text-teal-50/80 uppercase">Slide {slide.number}</div>
          <h2 className="mt-1 text-xl font-semibold">{slide.title}</h2>
          {slide.titleEditedBy && <div className="mt-1 text-xs text-teal-50/80">Title written by {slide.titleEditedBy}</div>}
          {!slide.included && <div className="mt-1 text-xs text-teal-50/80">Left out of exports</div>}
          {canEdit && (
            <div className="mt-2">
              <TitleEditor acquisitionId={acquisitionId} slideNumber={slide.number} title={slide.title} edited={Boolean(slide.titleEditedBy)} />
            </div>
          )}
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
