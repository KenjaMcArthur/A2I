import { PageBody, PageHero } from "@/components/ui/page-hero";
import { Card } from "@/components/ui/card";
import { ButtonLink } from "@/components/ui/button";

export default function NotFound() {
  return (
    <>
      <PageHero title="Not found" />
      <PageBody>
        <Card>
          <p className="text-[15px] text-ink-muted">This page doesn&apos;t exist, or you don&apos;t have access to it.</p>
          <ButtonLink href="/" className="mt-4">
            Back to portfolio
          </ButtonLink>
        </Card>
      </PageBody>
    </>
  );
}
