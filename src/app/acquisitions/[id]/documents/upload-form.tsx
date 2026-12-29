"use client";

import { useRef, useState, type DragEvent, type FormEvent } from "react";
import { Upload } from "lucide-react";
import { extractOneOfManyAction, uploadDocumentAction } from "@/modules/documents/actions";
import { Button } from "@/components/ui/button";

const inputClass =
  "mt-1.5 w-full rounded-lg border border-line bg-card px-3 py-2 text-sm outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-50";

/** One file's outcome: refused at upload (error), or uploaded and then read (readError if it couldn't be read). */
type Result = { file: string; error?: string; message?: string; readError?: string };

/**
 * Upload one or several documents. Several files are sent one at a time, so each keeps the 20 MB limit and goes
 * through every server check (type, size, duplicates) on its own; one refused file doesn't stop the others.
 * With one file the title box is used; with several, each document is named after its file.
 * Each uploaded document is then read straight away (AI extraction, or code for the Excel template), so its facts
 * are ready to review without pressing "Extract facts" on each one. A document that can't be read is still kept.
 * Files can also be dragged onto the drop area: they are put into the file box, exactly as if chosen with
 * "Choose files", and the person still presses Upload (so they can check the selection or add a title first).
 * `narrow` stacks the fields in one column, for the right-hand side of the page.
 */
export function UploadForm({ acquisitionId, narrow = false }: { acquisitionId: string; narrow?: boolean }) {
  const [count, setCount] = useState(0);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [results, setResults] = useState<Result[]>([]);
  const [dragging, setDragging] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const pending = progress !== null;

  function dragOver(e: DragEvent<HTMLDivElement>) {
    if (!e.dataTransfer.types.includes("Files")) return;
    e.preventDefault(); // allows the drop
    e.dataTransfer.dropEffect = "copy";
    setDragging(true);
  }

  function drop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault(); // stops the browser opening the file itself
    setDragging(false);
    const input = fileInput.current;
    if (!input || pending || e.dataTransfer.files.length === 0) return;
    input.files = e.dataTransfer.files;
    setCount(input.files.length);
    setResults([]);
  }

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const files = Array.from((form.elements.namedItem("file") as HTMLInputElement).files ?? []);
    const title = files.length === 1 ? String(new FormData(form).get("title") ?? "") : "";
    if (files.length === 0) {
      setResults([{ file: "", error: "Choose a PDF, Word or Excel file to upload." }]);
      return;
    }
    const out: Result[] = [];
    setResults([]);
    setProgress({ done: 0, total: files.length });
    for (const [n, file] of files.entries()) {
      const data = new FormData();
      data.set("file", file);
      data.set("title", title);
      try {
        const uploaded = await uploadDocumentAction(acquisitionId, {}, data);
        const result: Result = { file: file.name, error: uploaded.error, message: uploaded.message };
        if (uploaded.versionId) {
          const read = await extractOneOfManyAction(acquisitionId, uploaded.versionId);
          if (read.error) result.readError = read.error;
          else result.message = `${uploaded.message} ${read.message}`;
        }
        out.push(result);
      } catch {
        out.push({ file: file.name, error: "The upload failed. Try this file again." });
      }
      setProgress({ done: n + 1, total: files.length });
      setResults([...out]);
    }
    setProgress(null);
    if (out.every((r) => !r.error)) {
      form.reset();
      setCount(0);
    }
  }

  const uploaded = results.filter((r) => !r.error).length;
  const refused = results.length - uploaded;
  const unread = results.filter((r) => r.readError).length;
  return (
    <form onSubmit={submit} className={narrow ? "grid grid-cols-[minmax(0,1fr)] gap-4" : "grid gap-4 md:grid-cols-[1fr_1fr_auto] md:items-end"}>
      <div>
        <label htmlFor="title" className="block text-sm font-medium text-ink">
          Document title
        </label>
        <input
          id="title"
          name="title"
          placeholder={count > 1 ? "Each document is named after its file" : "Information Memorandum"}
          disabled={count > 1}
          className={inputClass}
        />
      </div>
      <div
        onDragOver={dragOver}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false);
        }}
        onDrop={drop}
        data-testid="drop-area"
        className={`rounded-lg border-2 border-dashed p-3 transition-colors ${dragging ? "border-teal-600 bg-teal-50" : "border-line"}`}
      >
        <label htmlFor="file" className="block text-sm font-medium text-ink">
          PDF, Word or Excel files (up to 20 MB each; choose several at once if you like)
        </label>
        <p className="mt-0.5 text-xs text-ink-muted">
          {dragging ? "Drop the files to add them" : count > 0 ? `${count} ${count === 1 ? "file" : "files"} ready: press Upload` : "Or drag and drop files here"}
        </p>
        <input
          ref={fileInput}
          id="file"
          name="file"
          type="file"
          multiple
          required
          onChange={(e) => setCount(e.currentTarget.files?.length ?? 0)}
          accept="application/pdf,.pdf,.docx,.xlsx,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          className={inputClass}
        />
      </div>
      <Button type="submit" disabled={pending}>
        <Upload className="size-4" aria-hidden />
        {pending ? `Uploading and reading ${Math.min(progress.done + 1, progress.total)} of ${progress.total}…` : count > 1 ? `Upload ${count} files` : "Upload"}
      </Button>
      <div className={narrow ? "min-w-0 break-words" : "md:col-span-3"} aria-live="polite">
        {results.length > 1 && !pending && (
          <p className={`mb-1 text-sm font-medium ${refused || unread ? "text-warning" : "text-good"}`}>
            {uploaded} of {results.length} files uploaded{refused ? `; ${refused} refused` : ""}
            {unread ? `; ${unread} not read` : ""}
            {refused || unread ? " (see below)" : ""}.
          </p>
        )}
        <ul className="space-y-0.5" aria-label="Upload results">
          {results.map((r, i) => (
            <li key={i} className={`text-sm ${r.error ? "text-critical" : r.readError ? "text-warning" : "text-good"}`}>
              {r.error ? (r.file ? `${r.file}: ${r.error}` : r.error) : r.readError ? `${r.message} Not read: ${r.readError}` : r.message}
            </li>
          ))}
        </ul>
      </div>
    </form>
  );
}
