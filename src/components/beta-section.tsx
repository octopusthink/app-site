import type { ReactNode } from 'react';

import { BETA_SECTION_ID, type Site } from '../site.ts';
import { ButtonLink } from './button.tsx';
import { Container } from './container.tsx';
import type { FaqItem } from './faq.tsx';
import { CheckIcon } from './icons.tsx';

const TESTFLIGHT_APP_URL = 'https://apps.apple.com/app/testflight/id899247664';

const betaOf = (site: Site) => {
  if (!site.beta) {
    throw new Error('This needs `beta.joinUrl` in the site’s configuration.');
  }
  return site.beta;
};

const Email = ({ children, site }: { children: ReactNode; site: Site }) => (
  <a className="underline underline-offset-3" href={`mailto:${site.email}`}>
    {children}
  </a>
);

/**
 * Where the main button leads during a beta: what people get for joining, and the button to join.
 * Put it on the home page, inside `{site.isBeta && …}`.
 */
export const BetaSection = ({
  children,
  eyebrow = 'Help us test',
  perks,
  site,
  title = 'Join our beta',
}: {
  /** Anything else to say, between the perks and the button. */
  children?: ReactNode;
  eyebrow?: ReactNode;
  perks: readonly ReactNode[];
  site: Site;
  title?: ReactNode;
}) => {
  const { isTestFlight, shortLink } = betaOf(site);

  return (
    <section className="scroll-mt-8 py-16 sm:py-24" id={BETA_SECTION_ID}>
      <Container>
        <div className="flex flex-col items-start gap-6 rounded-card bg-surface p-8 sm:p-12">
          <hgroup className="flex flex-col gap-2">
            <p className="text-sm font-semibold tracking-wider text-ink-muted uppercase">
              {eyebrow}
            </p>
            <h2 className="font-display text-3xl font-bold tracking-tight">{title}</h2>
          </hgroup>
          <ul className="flex flex-col gap-2 text-lg">
            {perks.map((perk, index) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: The list never changes.
              <li className="flex items-start gap-2" key={index}>
                <CheckIcon className="mt-1 size-5 text-link" />
                <span>{perk}</span>
              </li>
            ))}
          </ul>
          {children}
          <ButtonLink href={shortLink} size="large">
            {isTestFlight ? 'Join on TestFlight' : 'Join the beta'}
          </ButtonLink>
          <div className="flex max-w-prose flex-col gap-2 text-sm text-ink-muted">
            {isTestFlight && (
              <p>
                TestFlight is available for free on the App Store and will guide you through
                installation. You can leave the beta at any time.
              </p>
            )}
            <p>
              If you have any questions or issues, <Email site={site}>send us an email</Email>.
            </p>
          </div>
        </div>
      </Container>
    </section>
  );
};

/**
 * Questions people have about joining any beta, to show with `<Faq>`. Add the ones only the site can
 * answer, like what it costs.
 */
export const betaFaqs = (site: Site): FaqItem[] => {
  const { isTestFlight, label, shortLink } = betaOf(site);

  return [
    ...(isTestFlight
      ? [
          {
            answer: (
              <ol className="list-decimal ps-5">
                <li>
                  Install{' '}
                  <a className="underline underline-offset-3" href={TESTFLIGHT_APP_URL}>
                    TestFlight
                  </a>
                  , Apple’s free beta app.
                </li>
                <li>
                  Tap “
                  <a className="underline underline-offset-3" href={shortLink}>
                    {label}
                  </a>
                  ”.
                </li>
                <li>Open {site.name}!</li>
              </ol>
            ),
            question: 'How do I join?',
          },
        ]
      : []),
    {
      answer: (
        <>
          <Email site={site}>Send us an email</Email>. We read every one ourselves
          {isTestFlight && ', and you can also send screenshots from the app through TestFlight'}.
        </>
      ),
      question: 'How do I share feedback?',
    },
  ];
};
