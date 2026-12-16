import {
  AppStoreButton,
  BetaSection,
  betaFaqs,
  Container,
  CtaButton,
  Faq,
} from "@octopusthink/app-site/components";

import { PageShell } from "@/components/page-shell";
import { site } from "@/lib/site";

// TODO: replace these with what the app does.
const features = [
  {
    title: "The first thing it does",
    text: "Say what it does for people, rather than how it works.",
  },
  {
    title: "The second thing",
    text: "Keep each of these to a sentence or two.",
  },
  {
    title: "The third thing",
    text: "Three is plenty for the top of the page.",
  },
];

export default function HomePage() {
  return (
    <PageShell>
      <Container className="py-16 sm:py-24">
        <div className="flex max-w-2xl flex-col items-start gap-6">
          <h1 className="font-display text-5xl font-bold tracking-tight text-balance sm:text-6xl">
            {site.tagline}
          </h1>
          <p className="text-xl text-ink-muted">{site.description}</p>
          {site.isBeta ? (
            <CtaButton site={site} size="large" />
          ) : (
            <AppStoreButton site={site} />
          )}
        </div>
      </Container>

      <Container>
        <h2 className="sr-only">Features</h2>
        <ul className="grid gap-6 md:grid-cols-3">
          {features.map(({ text, title }) => (
            <li className="rounded-card bg-surface p-8" key={title}>
              <h3 className="font-display text-xl font-bold">{title}</h3>
              <p className="mt-2 text-ink-muted">{text}</p>
            </li>
          ))}
        </ul>
      </Container>

      {/* These go when the beta is over: see `phase` in src/lib/site.ts. */}
      {site.isBeta && (
        <>
          <BetaSection
            perks={[
              // TODO: say what people get for joining, and what it costs.
              "Try new features before anyone else",
              "Have a say in what we build next",
            ]}
            site={site}
          />
          <Faq items={betaFaqs(site)} />
        </>
      )}
    </PageShell>
  );
}
