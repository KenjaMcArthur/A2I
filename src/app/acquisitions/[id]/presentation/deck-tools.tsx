"use client";

import { useActionState } from "react";
import { MonitorUp } from "lucide-react";
import type { ActionState } from "@/modules/assessment/actions";
import { checkDeckAction, openDeckAction, type CheckState } from "@/modules/presentation/actions";
import { Button } from "@/components/ui/button";

/** Saves a new copy of the deck on this PC and opens it in PowerPoint. The message appears under the buttons. */
export function OpenInPowerPoint({ acquisitionId, className }: { acquisitionId: string; className: string }) {
  const [state, action, pending] = useActionState<ActionState>(openDeckAction.bind(null, acquisitionId), {});
  return (
    <form action={action} className="contents">
      <button type="submit" disabled={pending} className={`${className} disabled:opacity-60`}>
        <MonitorUp className="size-4" aria-hidden />
        {pending ? "Preparing the deck…" : "Open in PowerPoint"}
      </button>
      {state.error && <p role="alert" className="order-last w-full text-sm text-critical">{state.error}</p>}
      {state.message && <p role="status" className="order-last w-full text-sm break-words text-good">{state.message}</p>}
    </form>
  );
}

const dateTime = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short" });
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const SHOWN = 200;

/** Upload a deck someone edited and see what differs from the copy A2IK sent. */
export function CheckReturnedDeck({ acquisitionId }: { acquisitionId: string }) {
  const [state, action, pending] = useActionState<CheckState, FormData>(checkDeckAction.bind(null, acquisitionId), {});
  return (
    <div>
      <form action={action} className="flex flex-wrap items-center gap-3">
        <input
          type="file"
          name="file"
          accept=".pptx"
          aria-label="Returned PowerPoint file"
          className="min-w-0 flex-1 rounded-lg border border-line bg-card px-3 py-2 text-sm outline-none focus:border-link focus:ring-2 focus:ring-tint"
        />
        <Button type="submit" disabled={pending}>{pending ? "Checking…" : "Check this deck"}</Button>
      </form>
      {state.error && <p role="alert" className="mt-3 text-sm text-critical">{state.error}</p>}
      {state.result && <Result result={state.result} />}
    </div>
  );
}

function Result({ result }: { result: NonNullable<CheckState["result"]> }) {
  const { changes, missingSlides, addedSlides } = result;
  const figures = changes.filter((c) => c.figure).length;
  const nothing = changes.length === 0 && missingSlides.length === 0 && addedSlides === 0;
  return (
    <div role="status" className="mt-4 text-sm">
      <p className="text-ink-muted">
        Compared with the copy {result.sentBy} sent on {dateTime.format(new Date(result.sentAt))} ({result.versionLabel}, {result.ref}).
      </p>
      {nothing ? (
        <p className="mt-2 font-medium text-good">No words or figures were changed.</p>
      ) : (
        <>
          <ul className="mt-2 flex flex-col gap-1 font-medium text-ink">
            {changes.length > 0 && (
              <li>
                {plural(changes.length, "text differs", "texts differ")}
                {figures > 0 && <span className="text-critical">, {figures} with a figure</span>}
              </li>
            )}
            {missingSlides.length > 0 && <li className="text-critical">Missing: {missingSlides.map((n) => (n === 0 ? "the cover" : `slide ${n}`)).join(", ")}</li>}
            {addedSlides > 0 && <li>{plural(addedSlides, "slide was", "slides were")} added</li>}
          </ul>
          <p className="mt-1 text-ink-muted">A2IK has not taken in any of this. To keep a change, make it in the records or in the slide title here.</p>
        </>
      )}
      {changes.length > 0 && (
        <div className="mt-3 max-h-96 overflow-auto rounded-lg border border-line">
          <table aria-label="Changes in the returned deck" className="w-full text-left text-sm">
            <thead className="bg-surface text-ink">
              <tr>
                {["Slide", "Where", "Sent", "Now"].map((h) => (
                  <th key={h} className="px-3 py-2 font-semibold">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {changes.slice(0, SHOWN).map((c, i) => (
                <tr key={i} className="border-t border-line align-top">
                  <td className="px-3 py-2">{c.slide || "Cover"}</td>
                  <td className="px-3 py-2 text-ink-muted">{c.where ?? "Text"}</td>
                  <td className="px-3 py-2 text-ink-muted">{c.sent ?? "Not there"}</td>
                  <td className={`px-3 py-2 ${c.figure ? "font-semibold text-critical" : "text-ink"}`}>{c.now ?? "Removed"}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {changes.length > SHOWN && <p className="border-t border-line px-3 py-2 text-ink-muted">The first {SHOWN} of {changes.length} are shown.</p>}
        </div>
      )}
    </div>
  );
}
