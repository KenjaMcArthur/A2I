"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import { MessageSquareText, Sparkles, X } from "lucide-react";

/**
 * Ask A2IK: the contextual AI assistant (PRD FR-13).
 * Milestone 0 provides only the shell: an entry button and a collapsible side panel.
 * Answers with cited evidence arrive in milestone 3 (decision D-09).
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
      className="flex items-center gap-3 rounded-xl border border-white/25 bg-white/5 px-4 py-3 text-left text-white backdrop-blur transition hover:bg-white/10"
    >
      <MessageSquareText className="size-6 text-teal-50" aria-hidden />
      <span>
        <span className="block text-base font-semibold">Ask A2IK</span>
        <span className="block text-xs text-slate-300">Analyse, explore, challenge</span>
      </span>
    </button>
  );
}

export function AskA2ikPanel() {
  const { open, setOpen } = useAsk();
  if (!open) return null;
  return (
    <aside
      id="ask-a2ik-panel"
      aria-label="Ask A2IK"
      className="sticky top-0 flex h-screen w-100 shrink-0 flex-col border-l border-line bg-card"
    >
      <div className="flex items-center justify-between bg-navy-900 px-5 py-4 text-white">
        <div className="flex items-center gap-3">
          <Sparkles className="size-5 text-teal-600" aria-hidden />
          <div>
            <div className="font-semibold">Ask A2IK</div>
            <div className="text-xs text-slate-300">Your acquisition and integration assistant</div>
          </div>
        </div>
        <button type="button" onClick={() => setOpen(false)} aria-label="Close Ask A2IK" className="rounded p-1 hover:bg-white/10">
          <X className="size-5" aria-hidden />
        </button>
      </div>
      <div className="flex-1 p-5 text-sm text-ink-muted">
        <p className="font-medium text-ink">Not available yet</p>
        <p className="mt-2">
          Ask A2IK will answer questions using approved acquisition evidence, with a source for every claim. It
          arrives in milestone 3, once there are approved facts to draw on.
        </p>
      </div>
    </aside>
  );
}
