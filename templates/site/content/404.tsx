import { ButtonLink, NotFoundHelp } from "@octopusthink/app-site/components";
import type { Metadata } from "next";

import { PageShell } from "@/components/page-shell";

export const metadata: Metadata = { title: "Page not found" };

export default function NotFoundPage() {
  return (
    <PageShell
      centered
      eyebrow="404"
      intro={
        <>
          <p>The page you’re looking for isn’t here.</p>
          <NotFoundHelp />
          <ButtonLink href="/">Back to the home page</ButtonLink>
        </>
      }
      title="We took a wrong turn"
    />
  );
}
