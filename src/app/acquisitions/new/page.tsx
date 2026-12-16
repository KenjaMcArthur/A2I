import { PageBody, PageHero } from "@/components/ui/page-hero";
import { Card } from "@/components/ui/card";
import { NewAcquisitionForm } from "./new-acquisition-form";

export const metadata = { title: "New acquisition" };

export default function NewAcquisitionPage() {
  return (
    <>
      <PageHero eyebrow="Portfolio" title="New acquisition" subtitle="Create a workspace for a deal at letter of intent. Use synthetic or authorised public information only." />
      <PageBody>
        <Card className="max-w-2xl">
          <NewAcquisitionForm />
        </Card>
      </PageBody>
    </>
  );
}
