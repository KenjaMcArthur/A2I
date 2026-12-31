"use client";

import { useActionState, useSyncExternalStore } from "react";
import { Upload } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button, ButtonLink } from "@/components/ui/button";
import { Card, SectionTitle } from "@/components/ui/card";
import type { ActionState } from "@/modules/assessment/actions";
import { chooseThemeAction, deleteTemplateAction, uploadTemplateAction } from "@/modules/presentation/actions";
import type { Cover } from "@/modules/presentation/draw-slide";
import type { LayoutUse, Look } from "@/modules/presentation/look";
import type { StudioSlide } from "@/modules/presentation/studio";
import type { TemplateChoice as Template } from "@/modules/presentation/theme-service";
import { SlideCanvas } from "./slide-canvas";
import { Feedback } from "./studio-controls";

type Props = { acquisitionId: string; codeName: string; samples: StudioSlide[]; cover: Cover; looks: Look[]; templates: Template[]; current: { themeKey: string; templateId: string | null } | null };

/** The first thing the Studio shows: use your own PowerPoint template, or pick a standard theme (decision D-37). */
export function ThemeChooser({ acquisitionId, codeName, samples, cover, looks, templates, current }: Props) {
  const [state, choose, pending] = useActionState<ActionState, FormData>(chooseThemeAction.bind(null, acquisitionId), {});
  return (
    <>
      {current && <ButtonLink href={`/acquisitions/${acquisitionId}/presentation`} variant="secondary" className="self-start">Back to the slides</ButtonLink>}
      <Card>
        <SectionTitle title="Use your own PowerPoint theme" description="A2IK takes the colours, fonts, layouts and logo. It doesn't read the words on any slides in the file." />
        <UploadTemplate acquisitionId={acquisitionId} />
        {templates.length > 0 && (
          <ul aria-label="Your templates" className="mt-6 flex flex-col gap-8">
            {templates.map((t) => (
              <TemplateChoice key={t.id} acquisitionId={acquisitionId} codeName={codeName} samples={samples} cover={cover} template={t} inUse={current?.templateId === t.id} choose={choose} pending={pending} />
            ))}
          </ul>
        )}
      </Card>
      <Card>
        <SectionTitle title="Or pick a standard theme" description="You can change it at any time. Your words and figures stay the same." />
        <Feedback state={state} />
        <form action={choose} className="grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
          {looks.map((look) => {
            const inUse = current !== null && !current.templateId && current.themeKey === look.key;
            return (
              <button key={look.key} name="theme" value={look.key} disabled={pending} aria-label={`Use ${look.name}`} className={`rounded-card border-2 bg-card p-2 text-left hover:border-link focus-visible:outline-2 focus-visible:outline-link disabled:opacity-60 ${inUse ? "border-link" : "border-line"}`}>
                <div aria-hidden className="pointer-events-none"><SlideCanvas slide={samples[0]} look={look} codeName={codeName} /></div>
                <span className="flex items-center justify-between gap-2 px-1 pt-3 pb-1">
                  <span>
                    <span className="block font-semibold text-ink">{look.name}</span>
                    <span className="block text-sm text-ink-muted">{look.fonts.body}</span>
                  </span>
                  {inUse && <Badge tone="accent">In use</Badge>}
                </span>
              </button>
            );
          })}
        </form>
      </Card>
    </>
  );
}

function UploadTemplate({ acquisitionId }: { acquisitionId: string }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(uploadTemplateAction.bind(null, acquisitionId), {});
  return (
    <form action={action} className="flex flex-col items-start gap-3 rounded-card border border-dashed border-ink-subtle bg-surface p-5">
      <label className="w-full text-sm font-medium text-ink">
        PowerPoint template (.pptx or .potx, up to 20 MB, no macros)
        <input type="file" name="file" accept=".pptx,.potx" required className="mt-2 block w-full max-w-xl rounded-lg border border-line bg-card px-3 py-2 text-sm outline-none focus:border-link focus:ring-2 focus:ring-tint" />
      </label>
      <label className="flex items-start gap-2 text-sm text-ink">
        <input type="checkbox" name="mayUse" value="yes" required className="mt-1" />
        I own this template or it is free to use. It isn&apos;t an employer&apos;s or a client&apos;s.
      </label>
      <Button type="submit" disabled={pending}>
        <Upload className="size-4" aria-hidden />
        {pending ? "Reading the template…" : "Upload and preview"}
      </Button>
      <Feedback state={state} />
    </form>
  );
}

const USES: Record<LayoutUse, string> = { cover: "Cover", content: "Tables", two: "Figures with a chart", plain: "Tiles and roadmaps" };

function TemplateChoice({ acquisitionId, codeName, samples, cover, template, inUse, choose, pending }: { acquisitionId: string; codeName: string; samples: StudioSlide[]; cover: Cover; template: Template; inUse: boolean; choose: (form: FormData) => void; pending: boolean }) {
  const { name, look, matches, whyNotFull } = template;
  const [removal, remove, removing] = useActionState<ActionState>(deleteTemplateAction.bind(null, acquisitionId, template.id), {});
  const fonts = [...new Set([look.fonts.heading, look.fonts.body])];
  const notShown = matches.some((m) => m.notShown > 0);
  return (
    <li className="grid gap-6 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]" aria-label={name}>
      <div aria-hidden className="grid grid-cols-2 gap-3 self-start">
        {[...(look.uses?.cover ? [cover] : []), ...samples].map((s, i) => (
          <div key={i} className="border border-line"><SlideCanvas slide={s} look={look} codeName={codeName} pictures={`/acquisitions/${acquisitionId}/presentation/theme-picture?template=${template.id}`} /></div>
        ))}
      </div>
      <div className="flex flex-col items-start gap-3 text-sm text-ink">
        <h3 className="flex flex-wrap items-center gap-2 text-lg font-semibold break-words">{name} {inUse && <Badge tone="accent">In use</Badge>}</h3>
        <p className="text-ink-muted">{fonts.length === 1 ? `Font: ${fonts[0]}` : `Fonts: ${fonts[0]} for titles, ${fonts[1]} for text`}</p>
        {fonts.map((f) => <MissingFont key={f} font={f} />)}
        {whyNotFull && <p>A2IK can use this template&apos;s colours and fonts, but not its layouts, because {whyNotFull}.</p>}
        {matches.length > 0 && (
          <div>
            <p className="font-medium">Layouts A2IK will use</p>
            <dl aria-label="Layouts A2IK will use" className="mt-1 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
              {matches.map((m) => (
                <div key={m.use} className="contents"><dt className="text-ink-muted">{USES[m.use]}</dt><dd>{m.layout}</dd></div>
              ))}
            </dl>
            {!look.uses?.cover && <p className="mt-2 text-ink-muted">This template has no title page, so the deck has no cover.</p>}
          </div>
        )}
        {notShown && <p className="text-ink-muted">Some parts of the design can&apos;t be shown exactly on screen. They are kept in the PowerPoint file.</p>}
        <form action={choose}>
          <input type="hidden" name="templateId" value={template.id} />
          <Button type="submit" disabled={pending}>Use this template</Button>
        </form>
        <form action={remove}>
          <button type="submit" disabled={removing} className="text-sm font-medium text-link hover:underline disabled:opacity-60">Delete this template</button>
        </form>
        <Feedback state={removal} />
      </div>
    </li>
  );
}

/** Says so when this computer doesn't have the template's font, because the slides then show a substitute. */
function MissingFont({ font }: { font: string }) {
  const here = useSyncExternalStore(() => () => {}, () => hasFont(font), () => true);
  return here ? null : <p>This computer doesn&apos;t have {font}, so the screen shows a similar font. The PowerPoint file still asks for {font}.</p>;
}

/** A font that is missing gives exactly the fallback's width, whichever fallback is named. */
function hasFont(font: string): boolean {
  const pen = document.createElement("canvas").getContext("2d");
  if (!pen) return true;
  const width = (family: string) => {
    pen.font = `72px ${family}`;
    return pen.measureText("mmmmmwwwwwlli0123").width;
  };
  return ["monospace", "serif", "sans-serif"].some((fallback) => width(`"${font}", ${fallback}`) !== width(fallback));
}
