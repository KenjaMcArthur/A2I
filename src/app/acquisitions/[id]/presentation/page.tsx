import { Suspense } from "react";
import { headers } from "next/headers";
import { ChevronDown, Download } from "lucide-react";
import { PageBody, PageHero } from "@/components/ui/page-hero";
import { ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { getCurrentUser } from "@/security/session";
import { coverWords, slideSources } from "@/modules/presentation/build-pptx";
import { getStudio } from "@/modules/presentation/service";
import { canOpenHere } from "@/modules/presentation/open-deck";
import { commentsOverFigures, tableTooLong } from "@/modules/presentation/draw-slide";
import { SECTIONS, type StudioSlide, type Warning } from "@/modules/presentation/studio";
import { getDeckLook, listTemplates } from "@/modules/presentation/theme-service";
import { STANDARD_LOOKS } from "@/modules/presentation/themes";
import { CheckReturnedDeck, OpenInPowerPoint } from "./deck-tools";
import { ApproveDeckForm } from "./studio-controls";
import { ThemeChooser } from "./theme-chooser";
import { Workspace } from "./workspace";
import { loadAcquisitionForPage } from "../data";

export default function PresentationPage({ params, searchParams }: PageProps<"/acquisitions/[id]/presentation">) {
  return (
    <Suspense fallback={<PageHero title="Presentation Studio" subtitle="Loading…" />}>
      <Presentation params={params} searchParams={searchParams} />
    </Suspense>
  );
}

const dateFmt = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const button = "inline-flex items-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold";
const item = "flex w-full items-center gap-2 rounded-md px-3 py-2.5 text-left text-sm font-semibold text-ink hover:bg-surface";

/** Opens on the theme choice until someone has made one, then on the slides (decision D-37). */
async function Presentation({ params, searchParams }: Pick<PageProps<"/acquisitions/[id]/presentation">, "params" | "searchParams">) {
  const { id } = await params;
  const { view, slide } = await searchParams;
  const { acquisition } = await loadAcquisitionForPage(id);
  const user = await getCurrentUser();
  const [studio, theme] = await Promise.all([getStudio(user.id, id), getDeckLook(user.id, id)]);
  const { slides, approval, canEdit, canApprove } = studio;

  if (canEdit && (!theme.chosen || view === "theme")) {
    return (
      <>
        <PageHero eyebrow={acquisition.codeName} title="Choose a theme" subtitle="Pick how the deck looks, then work on the slides here." />
        <PageBody>
          <ThemeChooser
            acquisitionId={id}
            codeName={acquisition.codeName}
            samples={[5, 9, 6].map((n) => slides.find((s) => s.number === n)!)}
            cover={coverWords({ codeName: acquisition.codeName })}
            looks={STANDARD_LOOKS}
            templates={await listTemplates(user.id, id)}
            current={theme.chosen ? { themeKey: theme.look.key, templateId: theme.templateId } : null}
          />
        </PageBody>
      </>
    );
  }

  const canOpen = canOpenHere((await headers()).get("host"));
  const included = slides.filter((s) => s.included);
  const drafts = included.filter((s) => s.isDraft).length;
  const covering = included.filter((s) => commentsOverFigures(s, theme.look).length > 0);
  const tooLong = included.filter((s) => tableTooLong(s, theme.look));
  const warnings: Warning[] = [
    ...tooLong.map((s) => ({ number: s.number, title: s.title, tone: "warning" as const, message: "The table is too long for this slide and may run into the small print. Choose the standard layout, remove the takeaway or use another theme." })),
    ...covering.map((s) => ({ number: s.number, title: s.title, tone: "warning" as const, message: "A commentary box lies over the figures. Move it, or choose a layout with room for it." })),
    ...studio.warnings,
  ];
  const blocking = included.filter((s) => s.problems.length > 0).length;
  const wanted = Number(slide);
  const links = [["deck", "Download PowerPoint"], ["workbook", "Download Excel tables"], ["pdf", "Download PDF tables"]];

  return (
    <>
      <PageHero eyebrow={acquisition.codeName} title="Presentation Studio">
        <div className="mt-3 flex flex-wrap items-center justify-between gap-4 border-b border-line pb-5">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-ink-muted">
            <span className="font-semibold text-ink">Executive deck: {slides.length} slides</span>
            {approval?.current ? (
              <Badge tone="good">Approved version {approval.version}</Badge>
            ) : approval ? (
              <Badge tone="warning">Changed since version {approval.version} was approved</Badge>
            ) : (
              <Badge tone="neutral">Not approved yet</Badge>
            )}
            <span className="basis-full">
              {included.length === slides.length ? "All slides go into exports. " : `${included.length} of ${slides.length} slides go into exports. `}
              {drafts === 0 ? "Every exported slide is built from approved data." : `${drafts} of ${included.length} exported slides still contain draft placeholders.`}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-sm text-ink-muted">Theme: <span className="font-semibold text-ink">{theme.look.name}</span></span>
            {canEdit && <ButtonLink href={`/acquisitions/${id}/presentation?view=theme`} variant="secondary">Change theme</ButtonLink>}
            <details className="relative">
              <summary className={`${button} cursor-pointer list-none bg-primary text-white hover:bg-primary-hover`}>
                Export
                <ChevronDown className="size-4" aria-hidden />
              </summary>
              <div className="absolute right-0 z-20 mt-2 w-80 max-w-[85vw] rounded-card border border-line bg-card p-2 shadow-lg">
                {canOpen && <OpenInPowerPoint acquisitionId={id} className={item} />}
                {links.map(([route, label]) => (
                  <a key={route} href={`/acquisitions/${id}/presentation/${route}`} download className={item}>
                    <Download className="size-4" aria-hidden />
                    {label}
                  </a>
                ))}
              </div>
            </details>
          </div>
        </div>
      </PageHero>
      <PageBody>
        <Workspace
          acquisitionId={id}
          codeName={acquisition.codeName}
          slides={slides}
          sources={Object.fromEntries(slides.map((s) => [s.number, slideSources(s)]))}
          sections={SECTIONS}
          look={theme.look}
          cover={theme.look.uses?.cover ? coverWords({ codeName: acquisition.codeName }) : null}
          pictures={theme.templateId ? `/acquisitions/${id}/presentation/theme-picture?template=${theme.templateId}` : undefined}
          warnings={warnings}
          canEdit={canEdit}
          reordered={studio.reordered}
          first={slides.some((s) => s.number === wanted) ? wanted : 1}
        />

        <div className="grid gap-10 lg:grid-cols-2">
            <Card>
              <h2 className="text-xl font-bold tracking-tight text-ink">Review warnings</h2>
              {warnings.length === 0 ? (
                <p className="mt-2 text-sm text-good">Nothing to review: every exported slide is approved and built from the records.</p>
              ) : (
                <ul aria-label="Review warnings" className="mt-3 flex max-h-80 flex-col gap-2 overflow-y-auto text-sm">
                  {warnings.map((w, i) => (
                    <li key={i} className={w.blocks ? "text-critical" : w.tone === "warning" ? "text-warning" : "text-ink-muted"}>
                      {w.number > 0 ? <a href={`?slide=${w.number}`} className="font-medium hover:underline">Slide {w.number}: </a> : null}
                      {w.message}
                    </li>
                  ))}
                </ul>
              )}
            </Card>
            <Card>
              <h2 className="text-xl font-bold tracking-tight text-ink">Approval</h2>
              <p className="mt-1 text-sm text-ink-muted">
                {approval
                  ? `Version ${approval.version} approved by ${approval.by} on ${dateFmt.format(approval.at)}${approval.note ? ` ("${approval.note}")` : ""}. ${approval.current ? "Exports match it." : "Records, words, order or layout have changed since, so exports are marked as not approved."}`
                  : "The Portfolio Director approves a version of the deck once every exported slide is approved. Exports then say whether they match it."}
              </p>
              {blocking > 0 && <p className="mt-2 text-sm font-medium text-critical">{blocking} {blocking === 1 ? "slide has" : "slides have"} a typed figure that isn&apos;t approved, so the deck can&apos;t be approved yet.</p>}
              <WrittenWords slides={included} />
              {canApprove && !approval?.current && (
                <div className="mt-4">
                  <ApproveDeckForm acquisitionId={id} />
                </div>
              )}
            </Card>
            {canEdit && (
              <Card>
                <h2 className="text-xl font-bold tracking-tight text-ink">Use the deck in Canva</h2>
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
                <h2 className="text-xl font-bold tracking-tight text-ink">Check a returned deck</h2>
                <p className="mt-1 mb-4 text-sm text-ink-muted">
                  Someone edited the PowerPoint? Choose their file to see which words, figures and slides differ from the copy A2IK sent. It doesn&apos;t
                  compare pictures, colours, positions, slide order or speaker notes. The file isn&apos;t kept.
                </p>
                <CheckReturnedDeck acquisitionId={id} />
              </Card>
            )}
        </div>
      </PageBody>
    </>
  );
}

/** Everything people wrote, in one place: the number check can't judge meaning, so a person reads it before approving. */
function WrittenWords({ slides }: { slides: StudioSlide[] }) {
  const words = slides.flatMap((s) =>
    [
      { kind: "title", text: s.titleEditedBy ? s.title : null },
      { kind: "takeaway", text: s.takeaway },
      ...(s.comments ?? []).map((c) => ({ kind: "commentary", text: c.text })),
      { kind: "speaker notes", text: s.ownNotes },
    ].filter((w) => w.text).map((w) => ({ ...w, slide: s.number, by: s.wordsBy })),
  );
  if (words.length === 0) return null;
  return (
    <details className="mt-3 text-sm">
      <summary className="w-fit cursor-pointer font-medium text-link">Read the words people wrote ({words.length})</summary>
      <ul aria-label="Words people wrote" className="mt-2 flex max-h-80 flex-col gap-2 overflow-y-auto text-ink">
        {words.map((w, i) => (
          <li key={i} className="whitespace-pre-line">
            <a href={`?slide=${w.slide}`} className="font-medium text-link hover:underline">Slide {w.slide}</a>, {w.kind} ({w.by}): {w.text}
          </li>
        ))}
      </ul>
    </details>
  );
}
