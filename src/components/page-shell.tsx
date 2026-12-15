import Link from 'next/link';
import type { ReactNode } from 'react';

import { otherApps } from '../apps.ts';
import type { Site } from '../site.ts';
import { CtaButton, SmartLink } from './button.tsx';
import { Container, type ContainerProps } from './container.tsx';
import { HeartIcon, OctopusIcon } from './icons.tsx';
import { NewsletterSignup } from './newsletter-signup.tsx';

/** The logo, the links in `site.nav`, and the main button. */
export const Header = ({ logo, site }: { logo?: ReactNode; site: Site }) => (
  <header className="border-b">
    <Container className="flex flex-wrap items-center gap-x-6 gap-y-3 py-4">
      <Link className="me-auto font-display text-xl font-bold tracking-tight" href="/">
        {logo ?? site.name}
      </Link>
      {site.nav.length > 0 && (
        // On its own row on phones, below the logo and the button.
        <nav aria-label="Main" className="order-last w-full sm:order-none sm:w-auto">
          <ul className="flex flex-wrap items-center gap-x-6 gap-y-2 font-medium">
            {site.nav.map(({ href, label }) => (
              <li key={href}>
                <SmartLink className="hover:text-link" href={href}>
                  {label}
                </SmartLink>
              </li>
            ))}
          </ul>
        </nav>
      )}
      <CtaButton site={site} />
    </Container>
  </header>
);

/** “Made with love and an octopus by Sarah and Matt”. */
export const Credit = () => (
  <p>
    Made with <HeartIcon className="align-[-0.125em]" label="love" /> and{' '}
    <OctopusIcon className="align-[-0.125em]" label="an octopus" /> by{' '}
    <a className="underline underline-offset-3 hover:text-ink" href="https://octopusthink.com/">
      Sarah and Matt
    </a>
  </p>
);

/** The newsletter, the links in `site.footerLinks`, our other apps, and the credit. */
export const Footer = ({ site }: { site: Site }) => (
  <footer className="mt-20 border-t bg-surface text-sm text-ink-muted">
    <Container className="flex flex-col gap-10 py-12">
      {site.newsletter && (
        <NewsletterSignup appName={site.name} {...site.newsletter} className="max-w-xl" />
      )}
      <div className="flex flex-col gap-8 sm:flex-row sm:flex-wrap sm:justify-between">
        <nav aria-label="Footer">
          <ul className="flex flex-wrap gap-x-6 gap-y-2">
            {site.footerLinks.map(({ href, label }) => (
              <li key={href}>
                <SmartLink className="hover:text-ink hover:underline" href={href}>
                  {label}
                </SmartLink>
              </li>
            ))}
            <li>
              <a className="hover:text-ink hover:underline" href={`mailto:${site.email}`}>
                Contact
              </a>
            </li>
          </ul>
        </nav>
        <OtherApps site={site} />
      </div>
      <Credit />
    </Container>
  </footer>
);

/** Links to Octopus Think's other apps. */
export const OtherApps = ({ site }: { site: Pick<Site, 'url'> }) => (
  <nav aria-label="Our other apps">
    <ul className="flex flex-wrap gap-x-6 gap-y-2">
      {otherApps(site).map(({ description, name, url }) => (
        <li key={url}>
          <a className="hover:text-ink hover:underline" href={url} title={description}>
            {name}
          </a>
        </li>
      ))}
    </ul>
  </nav>
);

export type PageTitleProps = {
  /** Centres the title, for short pages such as the 404. */
  centered?: boolean;
  /** A small label above the title. */
  eyebrow?: ReactNode;
  /** A line or two under the title, and perhaps a button. */
  intro?: ReactNode;
  title: ReactNode;
};

export const PageTitle = ({ centered = false, eyebrow, intro, title }: PageTitleProps) => (
  <div className={`flex flex-col gap-4 ${centered ? 'items-center text-center' : 'items-start'}`}>
    {eyebrow && (
      <p className="text-sm font-semibold tracking-wider text-ink-muted uppercase">{eyebrow}</p>
    )}
    <h1 className="font-display text-4xl font-bold tracking-tight text-balance sm:text-5xl">
      {title}
    </h1>
    {intro && (
      <div
        className={`flex flex-col gap-4 text-lg text-ink-muted ${centered ? 'items-center' : 'items-start'}`}
      >
        {intro}
      </div>
    )}
  </div>
);

/**
 * What every page is wrapped in. A site has its own `PageShell` with these props, which the
 * library uses for the pages it draws itself: MDX pages and help pages. That's the place to give a
 * site its own header and footer.
 */
export type PageShellProps = Partial<PageTitleProps> & {
  children?: ReactNode;
  /** The width of the column the title sits in: the same as the content's, so they line up. */
  width?: ContainerProps['width'];
};

/** The standard header and footer around a page, and its title if it has one. */
export const PageShell = ({
  children,
  logo,
  site,
  title,
  width = 'article',
  ...titleProps
}: PageShellProps & { logo?: ReactNode; site: Site }) => (
  <>
    <a
      className="sr-only focus:not-sr-only focus:absolute focus:z-10 focus:bg-page focus:p-4"
      href="#main:content"
    >
      Skip to content
    </a>
    <Header logo={logo} site={site} />
    {/* A heading's id never has a colon in it, so a “Content” section can't clash with this. */}
    <main className="flex-1" id="main:content">
      {title && (
        <Container className="pt-12 pb-10 sm:pt-16" width={width}>
          <PageTitle {...titleProps} title={title} />
        </Container>
      )}
      {children}
    </main>
    <Footer site={site} />
  </>
);
