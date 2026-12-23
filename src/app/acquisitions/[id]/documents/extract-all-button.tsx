"use client";

import { useState } from "react";
import { Sparkles } from "lucide-react";
import { extractOneOfManyAction } from "@/modules/documents/actions";
import { Button } from "@/components/ui/button";

type Pending = { versionId: string; title: string };
type Result = { title: string; error?: string; message?: string };

/**
 * Reads every document that hasn't been read yet, one at a time, staying on this page. A document that can't be
 * read shows its reason and doesn't stop the others.
 */
export function ExtractAllButton({ acquisitionId, documents }: { acquisitionId: string; documents: Pending[] }) {
  const [progress, setProgress] = useState<number | null>(null);
  const [results, setResults] = useState<Result[]>([]);

  async function run() {
    const out: Result[] = [];
    setResults([]);
    for (const [n, doc] of documents.entries()) {
      setProgress(n);
      try {
        out.push({ title: doc.title, ...(await extractOneOfManyAction(acquisitionId, doc.versionId)) });
      } catch {
        out.push({ title: doc.title, error: "Reading failed. Try this document again." });
      }
      setResults([...out]);
    }
    setProgress(null);
  }

  return (
    <div className="flex flex-col gap-2">
      <div>
        <Button type="button" variant="secondary" onClick={run} disabled={progress !== null}>
          <Sparkles className="size-4" aria-hidden />
          {progress !== null
            ? `Reading ${progress + 1} of ${documents.length}…`
            : `Read ${documents.length === 1 ? "this document" : `all ${documents.length} documents`}`}
        </Button>
      </div>
      {results.length > 0 && (
        <ul className="space-y-0.5" aria-label="Reading results">
          {results.map((r, i) => (
            <li key={i} className={`text-sm ${r.error ? "text-warning" : "text-good"}`}>
              {r.title}: {r.error ?? r.message}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
