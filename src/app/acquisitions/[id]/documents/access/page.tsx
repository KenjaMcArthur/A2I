import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageBody, PageHero } from "@/components/ui/page-hero";
import { Card, SectionTitle } from "@/components/ui/card";
import { AccessDeniedError } from "@/security/access";
import { getCurrentUser } from "@/security/session";
import { ACCESS_LOG_LIMIT, getAccessLog } from "@/modules/documents/originals";
import { loadAcquisitionForPage } from "../../data";

export default function AccessLogPage({ params }: PageProps<"/acquisitions/[id]/documents/access">) {
  return (
    <Suspense fallback={<PageHero title="Document access log" subtitle="Loading…" />}>
      <AccessLog params={params} />
    </Suspense>
  );
}

const dateTime = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

async function AccessLog({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { acquisition } = await loadAcquisitionForPage(id);
  const user = await getCurrentUser();
  let entries;
  try {
    entries = await getAccessLog(user.id, id);
  } catch (e) {
    if (e instanceof AccessDeniedError) notFound();
    throw e;
  }

  return (
    <>
      <PageHero eyebrow={acquisition.codeName} title="Document access log" subtitle="Who opened which document, and when." />
      <PageBody>
        <Card>
          <SectionTitle
            title={`${entries.length === ACCESS_LOG_LIMIT ? `Latest ${ACCESS_LOG_LIMIT}` : entries.length} ${entries.length === 1 ? "entry" : "entries"}`}
            description="Someone reading the same document's text several times within an hour is listed once. Every opening of an original file is listed."
          />
          {entries.length === 0 ? (
            <p className="text-[15px] text-ink-muted">Nobody has opened a document yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table aria-label="Document access log" className="w-full text-left text-sm">
                <thead className="text-ink">
                  <tr>
                    {["When", "Who", "Document", "What"].map((h) => (
                      <th key={h} className="px-3 py-2 font-semibold">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {entries.map((e) => (
                    <tr key={e.id} className="border-t border-line text-ink-muted">
                      <td className="px-3 py-2 whitespace-nowrap">{dateTime.format(e.at)}</td>
                      <td className="px-3 py-2">{e.who}</td>
                      <td className="px-3 py-2 text-ink">{e.title}</td>
                      <td className="px-3 py-2">{e.what}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <Link href={`/acquisitions/${id}/documents`} className="mt-4 inline-block text-sm text-teal-700 underline">
            Back to Documents
          </Link>
        </Card>
      </PageBody>
    </>
  );
}
