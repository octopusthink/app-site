/** The help pages: the layout of each page, and the sections and search on /help. */
import Link from 'next/link';
import { Fragment, type ReactNode } from 'react';

import { HelpSearch } from '../components/help-search.tsx';
import { HelpSearchForm } from '../components/help-search-form.tsx';
import { ChevronDownIcon, ChevronRightIcon } from '../components/icons.tsx';
import { StructuredData } from '../components/structured-data.tsx';
import { pageDates } from '../content/dates.ts';
import { formatDate } from '../content/format.ts';
import { type Content, getContent, HELP_PATH, type MdxPage } from '../content/index.ts';
import type { Site } from '../site.ts';

// Help pages with at least this many sections get an “On this page” list.
const MIN_HEADINGS_FOR_CONTENTS = 3;

const quietLink = 'text-ink-muted hover:text-link';

const currentPage = (isCurrent: boolean) => (isCurrent ? 'page' : undefined);

/** Every help section, with the pages in it. `current` marks the page being viewed. */
export const HelpNavigation = ({ content, current }: { content: Content; current?: string }) => {
  const list = (pages: MdxPage[]) =>
    pages.length > 0 && (
      <ul className="flex flex-col">
        {pages.map((page) => (
          <li className="[&_ul]:ps-4" key={page.path}>
            <Link
              aria-current={currentPage(page.path === current)}
              className={`block py-1 leading-snug ${quietLink} aria-[current=page]:font-semibold aria-[current=page]:text-ink`}
              href={page.path}
            >
              {page.shortTitle}
            </Link>
            {list(content.childrenOf(page))}
          </li>
        ))}
      </ul>
    );

  return (
    <ul className="flex flex-col gap-6">
      {content.helpSections.map((section) => (
        <li key={section.path}>
          <Link
            aria-current={currentPage(section.path === current)}
            className="mb-1 block border-b-2 py-2 font-display text-lg font-semibold hover:text-link aria-[current=page]:font-bold"
            href={section.path}
          >
            {section.shortTitle}
          </Link>
          {list(content.childrenOf(section))}
        </li>
      ))}
    </ul>
  );
};

/** Where a help page sits: “Help › Getting started › …”. */
export const Breadcrumbs = ({ content, page }: { content: Content; page: MdxPage }) => (
  <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-1 text-sm">
    <Link className={quietLink} href={HELP_PATH}>
      Help
    </Link>
    {[...content.ancestorsOf(page), page].map(({ path, shortTitle }) => (
      <Fragment key={path}>
        <ChevronRightIcon className="size-3 text-ink-muted" />
        <Link aria-current={currentPage(path === page.path)} className={quietLink} href={path}>
          {shortTitle}
        </Link>
      </Fragment>
    ))}
  </nav>
);

/** Links to the sections of a long page, above its text. */
export const OnThisPage = ({ page }: { page: MdxPage }) => {
  const headings = page.headings.filter(({ depth }) => depth === 2);
  if (headings.length < MIN_HEADINGS_FOR_CONTENTS) {
    return null;
  }

  return (
    <nav aria-labelledby="on-this-page:title" className="rounded-card bg-surface px-6 py-5">
      <p
        className="text-sm font-semibold tracking-wider text-ink-muted uppercase"
        id="on-this-page:title"
      >
        On this page
      </p>
      <ul className="mt-2 flex flex-col">
        {headings.map(({ id, text }) => (
          <li key={id}>
            <a className={`block py-1 leading-snug ${quietLink}`} href={`#${id}`}>
              {text}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
};

/** Invites people who haven't found their answer to email. `topic` goes in the email's subject. */
export const FeedbackCallout = ({ site, topic }: { site: Site; topic?: string }) => (
  <p className="border-t-2 pt-6 text-lg font-medium">
    Still have questions? We’re here to help!{' '}
    <a
      className="text-link underline underline-offset-3"
      href={`mailto:${site.email}${topic ? `?subject=${encodeURIComponent(`Help with ${topic}`)}` : ''}`}
    >
      Contact us
    </a>
  </p>
);

// Schema.org data for a help page: where it sits in the help pages, matching its breadcrumbs, and
// the page as an article, unless it's a section page that just leads to others.
const structuredData = (site: Site, content: Content, page: MdxPage) => {
  const trail = [{ path: HELP_PATH, shortTitle: 'Help' }, ...content.ancestorsOf(page), page];
  const breadcrumbs = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: trail.map(({ path, shortTitle }, index) => ({
      '@type': 'ListItem',
      item: `${site.url}${path}`,
      name: shortTitle,
      position: index + 1,
    })),
  };

  if (content.childrenOf(page).length > 0) {
    return [breadcrumbs];
  }

  const { firstCommitted, lastCommitted } = pageDates(`content/${page.file}.mdx`);
  const article = {
    '@context': 'https://schema.org',
    '@type': 'TechArticle',
    about: {
      '@type': 'SoftwareApplication',
      name: site.name,
      operatingSystem: site.app.platforms.join(', '),
    },
    headline: page.title,
    url: `${site.url}${page.path}`,
    ...(page.description && { description: page.description }),
    ...(firstCommitted && { datePublished: firstCommitted }),
    ...(lastCommitted && { dateModified: lastCommitted }),
    publisher: {
      '@type': 'Organization',
      name: 'Octopus Think',
      url: 'https://octopusthink.com/',
    },
  };
  return [article, breadcrumbs];
};

/** The Schema.org data for a help page. The route adds it to every one, whatever its layout. */
export const HelpStructuredData = ({ page, site }: { page: MdxPage; site: Site }) => (
  <StructuredData data={structuredData(site, getContent(site), page)} />
);

/**
 * The text of a help page, marked up for search. The route puts every help page's text in this.
 *
 * Search (Pagefind, run by `app-site build`) indexes only what's in an element with
 * `data-pagefind-body`. It also finds the page by its title, short title and keywords, and shows
 * its title and description in the results. Those come from attributes, so that a layout can draw
 * the title wherever it likes.
 */
export const HelpText = ({
  children,
  page,
  site,
}: {
  children: ReactNode;
  page: MdxPage;
  site: Site;
}) => (
  <div {...(getContent(site).isSearchable(page) && { 'data-pagefind-body': '' })}>
    <span
      data-description={page.description ?? ''}
      data-pagefind-index-attrs="data-search-terms"
      data-pagefind-meta="title[data-title], description[data-description]"
      data-pagefind-weight="7"
      data-search-terms={[page.title, page.shortTitle, ...page.keywords].join(', ')}
      data-title={page.title}
    />
    <div className="app-prose">{children}</div>
  </div>
);

/** “Last updated 15 December 2026”: from the page's front matter, or when it was last committed. */
export const LastUpdated = ({ page }: { page: MdxPage }) => {
  const { lastCommitted } = pageDates(`content/${page.file}.mdx`);
  const updated = page.updated ?? (lastCommitted && formatDate(new Date(lastCommitted)));
  return updated && <p className="text-sm text-ink-muted">Last updated {updated}</p>;
};

/** What a layout for MDX pages is given. `children` is the page's text. */
export type PageLayoutProps = { children: ReactNode; page: MdxPage; site: Site };

/** The layout of a help page: its title and text, with the help navigation beside it. */
export const HelpArticle = ({ children, page, site }: PageLayoutProps) => {
  const content = getContent(site);
  // A page that leads to others is mostly links already.
  const isArticle = content.childrenOf(page).length === 0;
  const navigation = <HelpNavigation content={content} current={page.path} />;

  return (
    <div className="mx-auto grid w-full max-w-site grid-cols-1 gap-16 px-5 pt-10 sm:px-8 sm:pt-14 lg:grid-cols-[minmax(0,1fr)_17rem]">
      <article className="flex min-w-0 max-w-article flex-col gap-8">
        <div className="flex flex-col gap-3">
          <Breadcrumbs content={content} page={page} />
          {page.eyebrow && (
            <p className="text-sm font-semibold tracking-wider text-ink-muted uppercase">
              {page.eyebrow}
            </p>
          )}
          <h1 className="font-display text-4xl font-bold tracking-tight text-balance">
            {page.title}
          </h1>
        </div>

        {/* The sidebar is hidden on small screens, so search and the help topics are here. */}
        <HelpSearchForm className="lg:hidden" />
        <details className="group lg:hidden">
          <summary className="flex cursor-pointer list-none items-center justify-between border-b-2 py-2 font-display text-lg font-semibold [&::-webkit-details-marker]:hidden">
            Browse help topics
            <ChevronDownIcon className="size-5 transition-transform group-open:rotate-180" />
          </summary>
          <nav aria-label="Help topics" className="pt-4">
            {navigation}
          </nav>
        </details>

        {isArticle && <OnThisPage page={page} />}
        {children}
        <RelatedPages content={content} page={page} />
        {isArticle && <LastUpdated page={page} />}
        <FeedbackCallout site={site} topic={page.title} />
      </article>

      <div className="hidden flex-col gap-8 lg:flex">
        <HelpSearchForm />
        <nav aria-label="Help topics">{navigation}</nav>
      </div>
    </div>
  );
};

/** Links to the pages in a page's `related` front matter. */
export const RelatedPages = ({ content, page }: { content: Content; page: MdxPage }) =>
  page.related.length > 0 && (
    <ul className="flex flex-col gap-2">
      {page.related.map((path) => (
        <li key={path}>
          <Link className="font-medium text-link hover:underline" href={path}>
            More about {content.mdx(path).shortTitle} <span aria-hidden="true">→</span>
          </Link>
        </li>
      ))}
    </ul>
  );

/**
 * The content of /help: search, common questions, and every help section with its pages.
 */
export const HelpHome = ({
  commonQuestions = [],
  icons = {},
  site,
}: {
  /**
   * The pages to list first, because people visit or ask about them most. Each shows its title,
   * unless `label` puts it better.
   */
  commonQuestions?: readonly { label?: string; path: string }[];
  /** An icon for each section, by its path, eg. `{ "/help/getting-started": <RocketIcon /> }`. */
  icons?: Readonly<Record<string, ReactNode>>;
  site: Site;
}) => {
  const content = getContent(site);

  return (
    <div className="flex flex-col gap-12">
      <HelpSearch className="max-w-2xl" email={site.email} />

      {commonQuestions.length > 0 && (
        <section
          aria-labelledby="common-questions:title"
          className="rounded-card bg-surface p-6 sm:p-8"
        >
          <h2
            className="font-display text-2xl font-bold tracking-tight"
            id="common-questions:title"
          >
            Common questions
          </h2>
          <ul className="mt-4 grid grid-cols-1 gap-x-12 gap-y-3 lg:grid-cols-2">
            {commonQuestions.map(({ label, path }) => (
              <li key={path}>
                <Link className="text-link underline underline-offset-3" href={path}>
                  {label ?? content.mdx(path).title}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Columns rather than a grid, so a short section doesn't leave a gap beside a long one. */}
      <div className="gap-16 *:mb-10 *:break-inside-avoid sm:columns-2">
        {content.helpSections.map((section) => (
          <section key={section.path}>
            <h2 className="mb-2 font-display text-2xl font-bold tracking-tight">
              <Link className="flex items-center gap-2 hover:text-link" href={section.path}>
                {icons[section.path]}
                {section.shortTitle}
              </Link>
            </h2>
            <ul>
              {content.childrenOf(section).map((page) => (
                <li key={page.path}>
                  <Link className={`block py-1 leading-snug ${quietLink}`} href={page.path}>
                    {page.shortTitle}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>

      <FeedbackCallout site={site} />
    </div>
  );
};
