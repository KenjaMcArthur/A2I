"use client";

import { useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from "react";
import { Move, MoveDiagonal2, X } from "lucide-react";
import type { SlideComment } from "@/modules/presentation/deck-data";
import { commentBox } from "@/modules/presentation/draw-slide";
import { SLIDE_W, type Box } from "@/modules/presentation/look";
import { place } from "./slide-canvas";

/** Puts an approved figure where the cursor last was, in the text box the person was last in. */
export type Inserter = { insert: (name: string) => void };

type WordsProps = {
  /** What was typed, such as "Margin is {Reported EBITDA margin, FY2025}", and how it reads on the slide. */
  raw: string;
  shown: string;
  label: string;
  limit: number;
  save: (text: string) => void;
  onUse: (inserter: Inserter) => void; // the person is typing here now
  lines?: boolean; // Enter starts a new line instead of saving
  placeholder?: string;
  focus?: boolean;
  className: string;
  style?: CSSProperties;
};

/**
 * Words typed on the slide or in the notes. Clicking elsewhere saves them; Escape puts them back. Approved figures show
 * by name while typing and as the figure itself the rest of the time.
 */
export function Words({ raw, shown, label, limit, save, onUse, lines, placeholder, focus, className, style }: WordsProps) {
  const [text, setText] = useState(raw);
  const [saved, setSaved] = useState(raw);
  const [typing, setTyping] = useState(false);
  const cancelled = useRef(false);
  const latest = useRef({ text: raw, cursor: raw.length });
  if (raw !== saved) {
    // The saved words arrived (or someone else changed them): show those, unless the person is typing.
    setSaved(raw);
    if (!typing) setText(raw);
  }
  const insert = (name: string) => {
    const { text: now, cursor } = latest.current;
    const before = now.slice(0, cursor);
    const added = `${before && !/\s$/.test(before) ? " " : ""}{${name}}`;
    const next = before + added + now.slice(cursor);
    latest.current = { text: next, cursor: cursor + added.length };
    setText(next);
    save(next);
  };
  return (
    <textarea
      value={typing || text !== raw ? text : shown}
      maxLength={limit}
      rows={1}
      aria-label={label}
      placeholder={placeholder}
      autoFocus={focus}
      onChange={(e) => {
        const next = lines ? e.target.value : e.target.value.replace(/\n/g, " ");
        latest.current = { text: next, cursor: e.target.selectionStart };
        setText(next);
      }}
      onFocus={() => {
        setTyping(true);
        latest.current = { text, cursor: text.length };
        onUse({ insert });
      }}
      onSelect={(e) => {
        latest.current.cursor = e.currentTarget.selectionStart;
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") cancelled.current = true;
        if (e.key === "Escape" || (e.key === "Enter" && !lines)) {
          e.preventDefault();
          e.currentTarget.blur();
        }
      }}
      onBlur={() => {
        setTyping(false);
        if (cancelled.current) {
          setText(raw);
          latest.current = { text: raw, cursor: raw.length };
        }
        else if (text.trim() !== raw) save(text);
        cancelled.current = false;
      }}
      className={className}
      style={style}
    />
  );
}

/** For words on the slide: they take the slide's own font, size and colour. */
export const ON_SLIDE = "field-sizing-content max-h-full w-full resize-none overflow-hidden bg-transparent outline-1 outline-offset-2 outline-current/50 outline-dashed placeholder:text-current/60 focus:outline-2 focus:outline-solid";
export const INHERIT: CSSProperties = { font: "inherit", lineHeight: "inherit", color: "inherit", textAlign: "inherit", letterSpacing: "inherit" };

type Place = Pick<SlideComment, "x" | "y" | "w" | "h">;
const handle = "pointer-events-auto absolute flex size-6 touch-none items-center justify-center rounded border border-line bg-card text-ink shadow-sm hover:bg-surface focus-visible:outline-2 focus-visible:outline-link";
const KEYS: Record<string, [number, number]> = { ArrowLeft: [-0.02, 0], ArrowRight: [0.02, 0], ArrowUp: [0, -0.02], ArrowDown: [0, 0.02] };

/** The handles of one commentary box: drag them, or use the arrow keys, to move it or change its size. */
export function BoxHandles({ box, area, name, preview, done, remove }: { box: Place; area: Box; name: string; preview: (b: Place) => void; done: (b: Place) => void; remove: () => void }) {
  const within = (n: number, low: number, high: number) => Math.min(high, Math.max(low, n));
  const shared = { box, area, preview, done };
  return (
    <div className="pointer-events-none outline-1 outline-link/60 outline-dashed" style={place(commentBox(area, box))}>
      <button type="button" aria-label={`Delete ${name}`} onClick={remove} className={`${handle} right-14 bottom-0`}>
        <X className="size-3.5" aria-hidden />
      </button>
      <Drag {...shared} label={`Move ${name}`} className="right-7 bottom-0 cursor-move" change={(b, dx, dy) => ({ ...b, x: within(b.x + dx, 0, 1 - b.w), y: within(b.y + dy, 0, 1 - b.h) })}>
        <Move className="size-3.5" aria-hidden />
      </Drag>
      <Drag {...shared} label={`Resize ${name}`} className="right-0 bottom-0 cursor-nwse-resize" change={(b, dx, dy) => ({ ...b, w: within(b.w + dx, 0.12, 1 - b.x), h: within(b.h + dy, 0.08, 1 - b.y) })}>
        <MoveDiagonal2 className="size-3.5" aria-hidden />
      </Drag>
    </div>
  );
}

type DragProps = { box: Place; area: Box; label: string; className: string; children: ReactNode; change: (from: Place, dx: number, dy: number) => Place; preview: (b: Place) => void; done: (b: Place) => void };
function Drag({ box, area, label, className, children, change, preview, done }: DragProps) {
  const start = useRef<{ x: number; y: number; box: Place; inch: number } | null>(null); // where the drag began
  const moved = useRef<Place | null>(null);
  const move = (from: Place, dx: number, dy: number) => {
    moved.current = change(from, dx, dy);
    preview(moved.current);
  };
  const finish = () => {
    if (moved.current) done(moved.current);
    moved.current = null;
    start.current = null;
  };
  return (
    <button
      type="button"
      aria-label={label}
      title="Drag, or use the arrow keys"
      className={`${handle} ${className}`}
      onPointerDown={(e: PointerEvent<HTMLButtonElement>) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        const slide = e.currentTarget.closest("[data-slide]")!.getBoundingClientRect();
        start.current = { x: e.clientX, y: e.clientY, box, inch: slide.width / SLIDE_W };
      }}
      onPointerMove={(e) => {
        const s = start.current;
        if (s) move(s.box, (e.clientX - s.x) / s.inch / area.w, (e.clientY - s.y) / s.inch / area.h);
      }}
      onPointerUp={finish}
      onKeyDown={(e) => {
        const by = KEYS[e.key];
        if (!by) return;
        e.preventDefault();
        move(moved.current ?? box, ...by);
      }}
      onKeyUp={(e) => {
        if (KEYS[e.key]) finish();
      }}
    >
      {children}
    </button>
  );
}
