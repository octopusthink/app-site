import { Container } from "@octopusthink/app-site/components";
import { HelpHome } from "@octopusthink/app-site/server";
import type { Metadata } from "next";

import { PageShell } from "@/components/page-shell";
import { site } from "@/lib/site";

export const metadata: Metadata = {
  title: "Help",
  description: `Answers to common questions about ${site.name}.`,
};

export default function HelpPage() {
  return (
    <PageShell title="How can we help?" width="site">
      <Container>
        <HelpHome site={site} />
      </Container>
    </PageShell>
  );
}
