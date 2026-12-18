import { db } from "@/lib/db";
import { requireAcquisitionAccess } from "@/security/access";
import { getProfile } from "@/modules/knowledge-base/profile";
import { buildDeckContent, DECK_VERSION } from "./deck-data";
import { buildPptx } from "./build-pptx";

/** Slide content for the Presentation Studio preview (approved facts only). */
export async function getDeckPreview(actorId: string, acquisitionId: string) {
  const profile = await getProfile(actorId, acquisitionId);
  return buildDeckContent(profile);
}

/** Build the PowerPoint file. Any member may export; every export is recorded in the audit log. */
export async function exportDeck(actorId: string, acquisitionId: string) {
  const { acquisition, user } = await requireAcquisitionAccess(actorId, acquisitionId).then(async (m) => ({
    acquisition: m.acquisition,
    user: await db.user.findUniqueOrThrow({ where: { id: actorId } }),
  }));
  const slides = buildDeckContent(await getProfile(actorId, acquisitionId));
  const file = await buildPptx(slides, { codeName: acquisition.codeName, generatedAt: new Date(), generatedBy: user.name });
  await db.auditEvent.create({
    data: {
      acquisitionId,
      actorId,
      action: "deck.exported",
      entityType: "Acquisition",
      entityId: acquisitionId,
      after: { deckVersion: DECK_VERSION, slides: slides.map((s) => ({ number: s.number, draft: s.isDraft })) },
    },
  });
  const safeName = acquisition.codeName.replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return { file, fileName: `${safeName}-executive-deck.pptx` };
}
