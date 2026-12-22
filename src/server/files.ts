/**
 * The files a site serves for machines: the sitemap, robots.txt, the web manifest and llms.txt.
 * Each is made from the site's configuration and its pages.
 */
import type { MetadataRoute } from 'next';

import { pageDates } from '../content/dates.ts';
import { getContent, HELP_PATH, listedPages, type MdxPage } from '../content/index.ts';
import { toPortableMarkdown } from '../content/markdown.ts';
import { isUnlisted, type Site } from '../site.ts';
import { languagesOf } from './metadata.ts';

const urlOf = (site: Site, path: string) =>
  path === '/' ? site.url : site.url + path.split('/').map(encodeURIComponent).join('/');

const contentFile = ({ extension, file }: { extension: string; file: string }) =>
  `content/${file}.${extension}`;

/**
 * For src/app/sitemap.ts. Lists every page that isn't unlisted, each with its localised versions.
 */
export const createSitemap = (site: Site) => (): MetadataRoute.Sitemap => {
  const pages = listedPages(site, getContent(site));
  const content = getContent(site);
  return pages.map((page) => {
    const { lastCommitted } = pageDates(contentFile(page));
    const languages = languagesOf(
      content.versionsOf(page).filter((version) => pages.includes(version)),
    );
    return {
      url: urlOf(site, page.path),
      ...(lastCommitted && { lastModified: lastCommitted }),
      ...(languages && {
        alternates: {
          languages: Object.fromEntries(
            Object.entries(languages).map(([locale, path]) => [locale, urlOf(site, path)]),
          ),
        },
      }),
    };
  });
};

/** For src/app/robots.ts. */
export const createRobots = (site: Site) => (): MetadataRoute.Robots => ({
  rules: { allow: '/', userAgent: '*' },
  sitemap: `${site.url}/sitemap.xml`,
});

/** For src/app/manifest.ts. `app-site icons` makes the icons. */
export const createManifest =
  (site: Site, overrides: MetadataRoute.Manifest = {}) =>
  (): MetadataRoute.Manifest => ({
    background_color: '#ffffff',
    display: 'browser',
    icons: [192, 512].map((size) => ({
      sizes: `${size}x${size}`,
      src: `/icon-${size}.png`,
      type: 'image/png',
    })),
    name: site.name,
    short_name: site.name,
    start_url: '/',
    ...overrides,
  });

// The help sections, in order, each with its pages. A section page usually sums up the pages below
// it, so it's only listed itself if it has none.
const helpSections = (site: Site) => {
  if (isUnlisted(site, HELP_PATH)) {
    return [];
  }
  const content = getContent(site);
  return content.helpSections.map((section) => {
    const pages = content.descendantsOf(section);
    return { pages: pages.length > 0 ? pages : [section], section };
  });
};

const platformNames = (site: Site) =>
  new Intl.ListFormat('en', { type: 'conjunction' }).format(site.app.platforms);

const introduction = (site: Site) => [`# ${site.name}`, '', `> ${site.description}`, ''];

const textResponse = (lines: string[]) =>
  new Response(`${lines.join('\n').trim()}\n`, {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });

/** For src/app/llms.txt/route.ts: an index of the help pages for AI tools (https://llmstxt.org). */
export const createLlmsIndex = (site: Site) => () => {
  const describe = (page: MdxPage) =>
    `- [${page.title}](${urlOf(site, page.path)})${page.description ? `: ${page.description}` : ''}`;
  const sections = helpSections(site);

  return textResponse([
    ...introduction(site),
    `${site.name} is an app for ${platformNames(site)} by Octopus Think.${sections.length > 0 ? ` These are its help pages. Their full text is at ${site.url}/llms-full.txt.` : ''}`,
    '',
    ...sections.flatMap(({ pages, section }) => [
      `## ${section.shortTitle}`,
      '',
      ...pages.map(describe),
      '',
    ]),
  ]);
};

/** For src/app/llms-full.txt/route.ts: the text of every help page, for AI tools. */
export const createLlmsFull = (site: Site) => () =>
  textResponse([
    ...introduction(site),
    ...helpSections(site).flatMap(({ pages, section }) =>
      pages.flatMap((page) => {
        const { lastCommitted } = pageDates(contentFile(page));
        return [
          `## ${page.title}`,
          '',
          `Source: ${urlOf(site, page.path)} (${section.shortTitle})`,
          ...(lastCommitted ? [`Last updated: ${lastCommitted.slice(0, 10)}`] : []),
          '',
          toPortableMarkdown(page.tree, site),
          '',
        ];
      }),
    ),
  ]);
