import Link from "next/link";

/** Shown on the delete pages in place of the delete button while deletion is blocked. The server refuses it too. */
export function DeletionBlocked({ acquisitionId, reason }: { acquisitionId: string; reason: string }) {
  return (
    <p role="alert" className="rounded-lg bg-warning/10 px-4 py-3 text-[15px] text-ink">
      <strong>Deletion is blocked for this deal:</strong> {reason}{" "}
      <Link href={`/acquisitions/${acquisitionId}/retention`} className="text-teal-700 underline">
        See the block
      </Link>
    </p>
  );
}
