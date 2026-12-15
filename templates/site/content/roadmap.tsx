import {
  Container,
  RoadmapCard,
  RoadmapGrid,
} from "@octopusthink/app-site/components";
import type { Metadata } from "next";

import { PageShell } from "@/components/page-shell";
import { site } from "@/lib/site";

export const metadata: Metadata = {
  title: "Roadmap",
  description: `What’s coming next to ${site.name}, and what’s new.`,
};

export default function RoadmapPage() {
  return (
    <PageShell
      intro={
        <p>
          We decide what to build next from your feedback. If there’s anything
          you’d like to see,{" "}
          <a className="underline" href={`mailto:${site.email}`}>
            drop us a line
          </a>
          !
        </p>
      }
      title="Roadmap"
      width="site"
    >
      <Container>
        <RoadmapGrid>
          {/* TODO: replace these with the app's own plans. */}
          <RoadmapCard status="coming-soon" title="Something we’re working on">
            <p>What it’ll do for people.</p>
          </RoadmapCard>
          <RoadmapCard status="coming-later" title="Something further off">
            <p>What it’ll do for people.</p>
          </RoadmapCard>
        </RoadmapGrid>
      </Container>
    </PageShell>
  );
}
