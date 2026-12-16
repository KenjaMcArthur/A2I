import { Suspense } from "react";
import Link from "next/link";
import { FileText } from "lucide-react";
import { PageBody, PageHero } from "@/components/ui/page-hero";
import { Card, SectionTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { RUN_STATUS_LABELS } from "@/lib/labels";
import { EDITOR_ROLES } from "@/security/access";
import { getCurrentUser } from "@/security/session";
import { chunkNoun, isSpreadsheet, listDocuments } from "@/modules/documents/service";
import { loadAcquisitionForPage } from "../data";
import { UploadForm } from "./upload-form";
import { ExtractButton } from "./extract-button";

export default function DocumentsPage({ params }: PageProps<"/acquisitions/[id]/documents">) {
  return (
    <Suspense fallback={<PageHero title="Documents" subtitle="Loading…" />}>
      <Documents params={params} />
    </Suspense>
  );
}

const dateFormat = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

async function Documents({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { acquisition, role } = await loadAcquisitionForPage(id);
  const user = await getCurrentUser();
  const documents = await listDocuments(user.id, id);
  const canEdit = EDITOR_ROLES.includes(role);

  return (
    <>
      <PageHero
        eyebrow={acquisition.codeName}
        title="Documents"
        subtitle="Upload acquisition documents, extract facts with AI, and review every fact against its source."
      />
      <PageBody>
        {canEdit && (
          <Card>
            <SectionTitle
              title="Upload a document"
              description="PDF and Word documents, or Excel in the A2IK financial data template. Use synthetic or authorised public documents only, never real deal material."
            />
            <UploadForm acquisitionId={id} />
          </Card>
        )}

        <Card>
          <SectionTitle title="Document library" description={`${documents.length} document${documents.length === 1 ? "" : "s"}`} />
          {documents.length === 0 ? (
            <p className="text-[15px] text-ink-muted">No documents yet. Start with the Information Memorandum.</p>
          ) : (
            <ul className="divide-y divide-line">
              {documents.map((doc) => {
                const version = doc.versions[0];
                const run = version?.runs[0];
                return (
                  <li key={doc.id} className="flex flex-wrap items-center justify-between gap-4 py-4">
                    <div className="flex min-w-0 items-start gap-3">
                      <FileText className="mt-0.5 size-5 shrink-0 text-teal-700" aria-hidden />
                      <div className="min-w-0">
                        <div className="font-semibold text-ink">{doc.title}</div>
                        <div className="mt-0.5 text-sm text-ink-muted">
                          {version.fileName} · {version.pageCount} {chunkNoun(version)} · uploaded {dateFormat.format(version.createdAt)}
                        </div>
                        <div className="mt-2 flex flex-wrap gap-2">
                          <Badge tone="good">Parsed</Badge>
                          {run ? (
                            <Badge tone={run.status === "SUCCEEDED" ? "teal" : run.status === "FAILED" ? "critical" : "warning"}>
                              Extraction: {RUN_STATUS_LABELS[run.status]}
                            </Badge>
                          ) : (
                            <Badge>Not extracted yet</Badge>
                          )}
                        </div>
                        {run?.status === "FAILED" && run.error && (
                          <p className="mt-1 text-xs text-critical">Last run failed: {run.error}</p>
                        )}
                      </div>
                    </div>
                    <div className="flex items-start gap-3">
                      {run?.status === "SUCCEEDED" && (
                        <ButtonLink href={`/acquisitions/${id}/documents/${version.id}`}>Review facts</ButtonLink>
                      )}
                      {canEdit && (
                        <ExtractButton acquisitionId={id} versionId={version.id} again={run?.status === "SUCCEEDED"} spreadsheet={isSpreadsheet(version)} />
                      )}
                      {!run && !canEdit && (
                        <Link className="text-sm text-teal-700 underline" href={`/acquisitions/${id}/documents/${version.id}`}>
                          View document
                        </Link>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      </PageBody>
    </>
  );
}
