"use client";

import { createContext, useContext, useState, useTransition, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { MessageSquareText, Sparkles, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { askAction } from "@/modules/advisor/actions";
import { SUGGESTED_QUESTIONS, type AskResult } from "@/modules/advisor/suggested";

/**
 * Ask A2IK: the contextual AI assistant (PRD FR-13).
 * Milestone 3: read-only answers with sources (decisions D-09 and D-15). Suggested questions replay recorded
 * answers whose every source is checked by code; other questions get evidence search. Nothing is written.
 */
const AskContext = createContext<{ open: boolean; setOpen: (v: boolean) => void } | null>(null);

export function AskA2ikProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return <AskContext.Provider value={{ open, setOpen }}>{children}</AskContext.Provider>;
}

function useAsk() {
  const ctx = useContext(AskContext);
  if (!ctx) throw new Error("AskA2ikProvider is missing");
  return ctx;
}

export function AskA2ikButton() {
  const { open, setOpen } = useAsk();
  return (
    <button
      type="button"
      onClick={() => setOpen(!open)}
      aria-expanded={open}
      aria-controls="ask-a2ik-panel"
      className="ml-3 flex items-center gap-2 rounded-md bg-highlight px-3.5 py-2 text-[15px] font-bold whitespace-nowrap text-highlight-ink hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-highlight"
    >
      <MessageSquareText className="size-[18px]" aria-hidden />
      Ask A2IK
    </button>
  );
}

type Entry = { question: string; result?: AskResult; error?: string };

/** The acquisition in the current URL, if any: Ask A2IK's scope follows the page you are on. */
function useAcquisitionId(): string | null {
  const pathname = usePathname();
  const match = pathname.match(/^\/acquisitions\/([^/]+)/);
  return match && match[1] !== "new" ? match[1] : null;
}

export function AskA2ikPanel() {
  const { open, setOpen } = useAsk();
  const acquisitionId = useAcquisitionId();
  // History is kept per acquisition, in this browser tab only (nothing is saved).
  const [history, setHistory] = useState<Record<string, Entry[]>>({});
  const [question, setQuestion] = useState("");
  const [pending, startTransition] = useTransition();
  if (!open) return null;
  const entries = acquisitionId ? (history[acquisitionId] ?? []) : [];

  function submit(q: string) {
    if (!acquisitionId || !q.trim()) return;
    setQuestion("");
    startTransition(async () => {
      const answer = await askAction(acquisitionId, q);
      setHistory((h) => ({ ...h, [acquisitionId]: [...(h[acquisitionId] ?? []), { question: q, ...answer }] }));
    });
  }

  return (
    <aside
      id="ask-a2ik-panel"
      aria-label="Ask A2IK"
      className={cn(
        "sticky flex w-100 shrink-0 flex-col border-l border-line bg-card",
        // Below the top bar, which has a second row inside an acquisition.
        acquisitionId ? "top-25 h-[calc(100vh-6.25rem)]" : "top-14 h-[calc(100vh-3.5rem)]",
      )}
    >
      <div className="flex items-center justify-between bg-bar px-5 py-4 text-white">
        <div className="flex items-center gap-3">
          <Sparkles className="size-5 text-highlight" aria-hidden />
          <div>
            <div className="font-semibold">Ask A2IK</div>
            <div className="text-xs text-white/80">Read-only · answers from approved records you can see</div>
          </div>
        </div>
        <button type="button" onClick={() => setOpen(false)} aria-label="Close Ask A2IK" className="rounded p-1 hover:bg-white/10">
          <X className="size-5" aria-hidden />
        </button>
      </div>

      {!acquisitionId ? (
        <div className="flex-1 p-5 text-sm text-ink-muted">Open an acquisition to ask about it. Ask A2IK only answers within one acquisition at a time.</div>
      ) : (
        <>
          <div className="flex-1 space-y-5 overflow-y-auto p-5 text-sm" aria-live="polite">
            {entries.length === 0 && (
              <div>
                <p className="text-ink-muted">Scope: this acquisition. Ask A2IK uses approved facts and assessment records, and the document passages your role may see. It can&apos;t change anything.</p>
                <p className="mt-4 text-xs font-semibold tracking-wider text-ink-subtle uppercase">Suggested questions</p>
                <div className="mt-2 flex flex-col gap-2">
                  {SUGGESTED_QUESTIONS.map((s) => (
                    <button key={s.key} type="button" onClick={() => submit(s.text)} disabled={pending} className="rounded-lg border border-line px-3 py-2 text-left text-ink hover:bg-surface">
                      {s.text}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {entries.map((e, i) => (
              <AnswerView key={i} entry={e} />
            ))}
            {pending && <p className="text-ink-muted">Searching approved records…</p>}
          </div>
          <form
            className="border-t border-line p-4"
            onSubmit={(ev) => {
              ev.preventDefault();
              submit(question);
            }}
          >
            <label htmlFor="ask-question" className="sr-only">Your question</label>
            <div className="flex gap-2">
              <input
                id="ask-question"
                value={question}
                onChange={(ev) => setQuestion(ev.target.value)}
                maxLength={500}
                placeholder="Ask about this acquisition"
                className="flex-1 rounded-lg border border-line px-3 py-2 text-sm outline-none focus:border-link"
              />
              <button type="submit" disabled={pending || !question.trim()} className="rounded-lg bg-primary px-3 py-2 text-sm font-semibold text-white disabled:opacity-60">
                Ask
              </button>
            </div>
            {entries.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1">
                {SUGGESTED_QUESTIONS.map((s) => (
                  <button key={s.key} type="button" onClick={() => submit(s.text)} disabled={pending} className="rounded-full bg-surface px-2 py-1 text-xs text-ink-muted hover:text-ink">
                    {s.text}
                  </button>
                ))}
              </div>
            )}
          </form>
        </>
      )}
    </aside>
  );
}

function AnswerView({ entry }: { entry: Entry }) {
  const r = entry.result;
  return (
    <div data-testid="ask-answer">
      <p className="font-semibold text-ink">{entry.question}</p>
      {entry.error && <p role="alert" className="mt-1 text-critical">{entry.error}</p>}
      {r && (
        <div className="mt-2 space-y-3">
          {r.paragraphs.map((p, i) => (
            <div key={i}>
              <p className="text-ink">{p.text}</p>
              <ul className="mt-1 space-y-0.5">
                {p.sources.map((s) => (
                  <li key={s.key} className="text-xs text-ink-muted">
                    Source:{" "}
                    <Link href={s.href} className="text-link underline">{s.title}</Link>
                    {s.source && ` (${s.source})`}
                  </li>
                ))}
              </ul>
            </div>
          ))}
          {r.uncertainty && <p className="rounded-lg bg-warning/10 p-2 text-xs text-warning">Not shown by the records: {r.uncertainty}</p>}
          {r.note && <p className="text-xs text-ink-subtle">{r.note}</p>}
          {r.mode === "search" && (
            <div>
              <p className="text-xs font-semibold tracking-wider text-ink-subtle uppercase">
                {r.hits.length ? "Evidence search: matching records and passages" : "Evidence search found nothing that matches"}
              </p>
              <ul className="mt-2 space-y-2">
                {r.hits.map((h) => (
                  <li key={h.key} className="rounded-lg border border-line p-2">
                    <Link href={h.href} className="text-sm font-medium text-link underline">{h.title}</Link>
                    <p className="mt-1 text-xs text-ink-muted">{h.excerpt}</p>
                    <p className="mt-1 text-xs text-ink-subtle">{h.kind === "passage" ? "Document passage (not reviewed)" : "Approved record"} · {h.source}</p>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
