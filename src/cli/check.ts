/** `app-site check`: finds mistakes in a site's pages and redirects, quickly and by line. */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

import { formatIssue, type Issue, type MdxPage, readContent } from '../content/index.ts';
import { hasComponents, imagesOf, linksOf } from '../content/markdown.ts';
import { escapeRegExp } from '../escape-regexp.ts';
import { checkRedirects, combineRedirects, matchesRedirect, parseRedirects } from '../redirects.ts';
import { type Site, siteRedirects } from '../site.ts';
import { findScheduleIssue } from './actions.ts';
import { readFragment, readWorkerPaths, safeDecode } from './links.ts';
import { failure, log, success, warn } from './output.ts';
import { loadSite } from './project.ts';

const REDIRECTS = 'public/_redirects';

// The routes in ./src/app that aren't pages in ./content, like /llms.txt, as patterns.
const appRoutes = (root: string): RegExp[] => {
  const app = join(root, 'src', 'app');
  if (!existsSync(app)) {
    return [];
  }
  return (
    readdirSync(app, { recursive: true, withFileTypes: true })
      .filter((entry) => /^(page|route)\.tsx?$/.test(entry.name))
      .map((entry) => relative(app, entry.parentPath).split(sep).filter(Boolean))
      // The route for ./content, which would match everything.
      .filter(([first]) => !first?.startsWith('[['))
      .map((segments) => {
        const pattern = segments
          .filter((segment) => !/^\(.*\)$/.test(segment))
          .map((segment) => {
            if (segment.startsWith('[[...')) {
              return '(/.+)?';
            }
            if (segment.startsWith('[...')) {
              return '/.+';
            }
            return segment.startsWith('[') ? '/[^/]+' : `/${escapeRegExp(segment)}`;
          });
        return new RegExp(`^${pattern.join('') || '/'}$`);
      })
  );
};

// The files Next.js makes from src/app/sitemap.ts and the like.
const GENERATED_FILES = new Set(['/manifest.webmanifest', '/robots.txt', '/sitemap.xml']);

// Every TODO in a site's TSX pages, and in the components next to them.
const findTodos = (root: string): Issue[] => {
  const contentDir = join(root, 'content');
  if (!existsSync(contentDir)) {
    return [];
  }
  return readdirSync(contentDir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith('.tsx'))
    .map((entry) => join(entry.parentPath, entry.name))
    .sort()
    .flatMap((path) =>
      readFileSync(path, 'utf8')
        .split('\n')
        .flatMap((text, index): Issue[] =>
          text.includes('TODO')
            ? [
                {
                  file: relative(root, path).split(sep).join('/'),
                  line: index + 1,
                  message: 'still has a TODO.',
                  severity: 'warning',
                },
              ]
            : [],
        ),
    );
};

/** Everything that's wrong with a site. */
export const findIssues = (site: Site, root: string): Issue[] => {
  const { content, issues } = readContent(site, { root });
  // Links from a page that isn't published yet aren't checked, but links to one are.
  const routes = appRoutes(root);
  const hasPage = (path: string) =>
    Boolean(content.get(path)) || routes.some((route) => route.test(path));

  // Markdown in MDX pages is only drawn by the shared components if this file is there.
  if (
    content.pages.some(({ extension }) => extension === 'mdx') &&
    !['src/mdx-components.tsx', 'mdx-components.tsx'].some((file) => existsSync(join(root, file)))
  ) {
    issues.push({
      file: 'src/mdx-components.tsx',
      message: 'is missing, so images, links and tables in MDX pages are plain HTML.',
      severity: 'error',
    });
  }
  if (
    !existsSync(join(root, 'public', site.shareImage.url)) &&
    site.shareImage.url.startsWith('/')
  ) {
    issues.push({
      file: 'src/lib/site.ts',
      message: `uses ${site.shareImage.url} as its share image, but it isn't in ./public. Make it with \`npx @octopusthink/app-site icons\`, or set \`shareImage\`.`,
      severity: 'error',
    });
  }

  const ownRedirects = existsSync(join(root, REDIRECTS))
    ? readFileSync(join(root, REDIRECTS), 'utf8')
    : '';
  const paths = content.pages.map(({ path }) => path);
  for (const problem of checkRedirects(ownRedirects, hasPage, paths)) {
    issues.push({ ...problem, file: REDIRECTS, severity: 'error' });
  }
  // The build's own short links hide a page too. One the site defines itself is checked above.
  const ownSources = new Set(parseRedirects(ownRedirects).map(({ source }) => source));
  for (const { destination, source } of siteRedirects(site)) {
    const page = content.get(source);
    if (page && !ownSources.has(source)) {
      issues.push({
        file: `content/${page.file}.${page.extension}`,
        message: `can't be reached, because the build redirects ${source} to ${destination}. Give the page another URL.`,
        severity: 'error',
      });
    }
  }
  const redirects = parseRedirects(combineRedirects(ownRedirects, siteRedirects(site)));

  const workerPaths = readWorkerPaths(root);

  const leadsSomewhere = (encoded: string) => {
    const path = safeDecode(encoded);
    return (
      hasPage(path) ||
      GENERATED_FILES.has(path) ||
      workerPaths.some((source) => matchesRedirect(source, path)) ||
      redirects.some(({ source }) => matchesRedirect(safeDecode(source), path)) ||
      existsSync(join(root, 'public', path))
    );
  };

  for (const { destination, line, source } of parseRedirects(ownRedirects)) {
    const path = destination.replace(/[?#].*$/, '').replace(/(.)\/$/, '$1');
    // One with `:splat` in it depends on what was asked for.
    if (path.startsWith('/') && !path.includes(':') && !leadsSomewhere(path)) {
      issues.push({
        file: REDIRECTS,
        line,
        message: `sends ${source} to ${path}, but there's nothing there.`,
        severity: 'error',
      });
    }
  }

  const checkLink = (url: string, from?: MdxPage): string | null => {
    if (/^([a-z][\w+.-]*:|\/\/)/i.test(url)) {
      return null;
    }
    if (!/^[/#]/.test(url)) {
      return `links to ${url}. Start it with a "/", so that it leads to the same place from everywhere.`;
    }
    const [, path = '', hash = ''] = /^([^?#]*)(?:\?[^#]*)?(?:#(.*))?$/.exec(url) ?? [];
    const target = path === '' ? from?.path : path.replace(/(.)\/$/, '$1');
    if (!target) {
      return null;
    }
    if (!leadsSomewhere(target)) {
      return `links to ${target}, but there's nothing there.`;
    }
    const page = content.get(safeDecode(target));
    const id = readFragment(hash);
    // A component can draw a section with an id of its own, which only a build can tell.
    if (
      id &&
      page?.extension === 'mdx' &&
      !page.headings.some((heading) => heading.id === id) &&
      !hasComponents(page.source.tree)
    ) {
      return `links to ${target}#${hash}, but that page has no section with that name.`;
    }
    return null;
  };

  for (const page of content.pages) {
    if (page.extension !== 'mdx') {
      continue;
    }
    const file = `content/${page.file}.mdx`;
    const lineOf = (line: number | null) => (line ? line + page.source.line : undefined);

    for (const { line, url } of linksOf(page.source.tree)) {
      const message = checkLink(url, page);
      if (message) {
        issues.push({ file, line: lineOf(line), message, severity: 'error' });
      }
    }
    for (const { line, url } of imagesOf(page.source.tree)) {
      if (url.startsWith('/') && !existsSync(join(root, 'public', safeDecode(url)))) {
        issues.push({
          file,
          line: lineOf(line),
          message: `shows ${url}, but there's no such file in ./public.`,
          severity: 'error',
        });
      }
    }
    if (JSON.stringify([page.title, page.description, page.tree.children]).includes('TODO')) {
      issues.push({ file, message: 'still has a TODO in it.', severity: 'warning' });
    }
  }

  issues.push(...findTodos(root));

  for (const { href, label } of [...site.nav, ...site.footerLinks]) {
    const message = checkLink(href);
    if (message) {
      issues.push({
        file: 'src/lib/site.ts',
        message: `(“${label}”) ${message}`,
        severity: 'error',
      });
    }
  }
  if ([site.name, site.tagline, site.description].some((text) => text.includes('TODO'))) {
    issues.push({
      file: 'src/lib/site.ts',
      message: 'still has a TODO in it.',
      severity: 'warning',
    });
  }

  return issues;
};

/** Returns whether there's nothing wrong. Warnings are only shown. */
export const check = async (root: string): Promise<boolean> => {
  const site = await loadSite(root);
  const issues = findIssues(site, root);
  // What's wrong in a later phase would otherwise stop the deploy on the day it starts.
  const found = new Set(issues.map(formatIssue));
  for (const phase of site.upcomingPhases) {
    for (const issue of findIssues(await loadSite(root, phase), root)) {
      const text = formatIssue(issue);
      if (!found.has(text)) {
        found.add(text);
        issues.push({ ...issue, message: `${issue.message} (From the ${phase} phase.)` });
      }
    }
  }
  const scheduleIssue = findScheduleIssue(site, root);
  if (scheduleIssue) {
    issues.push(scheduleIssue);
  }
  const errors = issues.filter(({ severity }) => severity === 'error');

  for (const issue of issues) {
    (issue.severity === 'error' ? failure : warn)(formatIssue(issue));
  }
  if (errors.length > 0) {
    log(`\n${errors.length} ${errors.length === 1 ? 'problem' : 'problems'} to fix.`);
    return false;
  }
  success('The site’s MDX pages, navigation and redirects are fine. A build checks every link.');
  return true;
};
