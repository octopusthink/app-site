/**
 * Pages live in ./content, and a file's path is its URL:
 *
 *   content/index.tsx                ->  /
 *   content/press.tsx                ->  /press
 *   content/privacy.mdx              ->  /privacy
 *   content/help/index.tsx           ->  /help
 *   content/help/getting-started.mdx ->  /help/getting-started
 *   content/404.tsx                  ->  the "not found" page for every unknown URL
 *
 * A page can have localised versions, in a folder named after its file with `__localized` on the
 * end. Each is named after its locale, which comes first in its URL:
 *
 *   content/press__localized/en-GB.mdx       ->  /en-GB/press
 *   content/index__localized/fr.tsx          ->  /fr
 *   content/help/index__localized/fr.tsx     ->  /fr/help
 *
 * Files and folders starting with `_` aren't pages: use that for components shared between pages.
 *
 * MDX pages describe themselves in front matter. Every MDX page below /help is a help page: it
 * gets the help layout, and is part of the help navigation, search and llms.txt.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import matter from 'gray-matter';
import type { Root } from 'mdast';

import { isSitePhase, SITE_PHASES } from '../phase.ts';
import { isUnlisted, type Site } from '../site.ts';
import { formatDate } from './format.ts';
import {
  excerptOf,
  headingsOf,
  type PageHeading,
  parseMdx,
  removeOtherPhases,
  simplifyMdx,
} from './markdown.ts';

export const HELP_PATH = '/help';

type BasePage = {
  /** The file's path below ./content, without its extension, eg. `help/getting-started`. */
  file: string;
  /** The page's URL, eg. `/help/getting-started`. */
  path: string;
  /** The URL's segments. Empty for the home page. */
  slug: string[];
  /** A localised version's locale, eg. `en-GB`. `null` for the page itself. */
  locale: string | null;
  /** The path of the page this is a version of. Its own path, unless it's a localised version. */
  original: string;
};

/** A page that's a React component. It's described by its own `metadata` export. */
export type TsxPage = BasePage & { extension: 'tsx' };

/** A page of prose, described by its front matter. */
export type MdxPage = BasePage & {
  extension: 'mdx';
  title: string;
  /** For navigation and breadcrumbs. The title, unless it's set. */
  shortTitle: string;
  /** The front matter's description, or else the start of the page's text. */
  description: string | null;
  /** A small label above the title, eg. “Legal”. */
  eyebrow: string | null;
  /** When the page was last updated, in words. Help pages use git's date unless this is set. */
  updated: string | null;
  isHelp: boolean;
  /** Help pages only: extra words to find the page by in search, eg. “hotkey”. */
  keywords: string[];
  /**
   * Help pages only: whether the page is left out of the navigation, search and llms.txt, because it
   * says so, because it's unlisted, or because it's a localised version.
   */
  hidden: boolean;
  /** Help pages only: lower comes first. Pages with the same order are sorted by title. */
  order: number;
  /**
   * Help pages only: the path of the page this one is listed under. `null` for a section. A
   * localised version has its original's, for its breadcrumbs, but isn't listed there.
   */
  parent: string | null;
  /** Help pages only: the paths of the pages listed under this one, in order. */
  children: string[];
  /** The paths of other pages to link to at the end of this one. */
  related: string[];
  headings: PageHeading[];
  /** The page as plain Markdown, without any MDX. */
  tree: Root;
  /** The page as it was written. */
  source: { line: number; tree: Root };
};

export type Page = MdxPage | TsxPage;

export type Issue = { file: string; line?: number; message: string; severity: 'error' | 'warning' };

/** Every page on the site. */
export class Content {
  readonly pages: readonly Page[];
  readonly #byPath: Map<string, Page>;
  readonly #versions = new Map<string, Page[]>();

  constructor(pages: readonly Page[]) {
    // Home first, then alphabetical, so the sitemap is stable.
    this.pages = pages.toSorted((a, b) => a.path.localeCompare(b.path));
    this.#byPath = new Map(pages.map((page) => [page.path, page]));
    for (const page of this.pages.toSorted((a, b) =>
      (a.locale ?? '').localeCompare(b.locale ?? ''),
    )) {
      this.#versions.set(page.original, [...(this.#versions.get(page.original) ?? []), page]);
    }
  }

  get(path: string): Page | undefined {
    return this.#byPath.get(path);
  }

  /** A page and its localised versions: the page itself first, then by locale. */
  versionsOf(page: Page): readonly Page[] {
    return this.#versions.get(page.original) ?? [page];
  }

  /** An MDX page, by its path. Throws if there isn't one. */
  mdx(path: string): MdxPage {
    const page = this.get(path);
    if (page?.extension !== 'mdx') {
      throw new Error(`There's no MDX page at ${path}.`);
    }
    return page;
  }

  /** The top-level help pages, in order. Hidden ones are left out. */
  get helpSections(): MdxPage[] {
    return this.pages
      .filter((page) => page.extension === 'mdx')
      .filter((page) => page.isHelp && !page.parent && !page.hidden)
      .toSorted(byOrderThenTitle);
  }

  /**
   * Whether help search covers a page. A page that has others under it just leads to them, so it's
   * left out: searches find the page with the answer.
   */
  isSearchable(page: Page): page is MdxPage {
    return (
      page.extension === 'mdx' && page.isHelp && !page.hidden && this.childrenOf(page).length === 0
    );
  }

  /** The help pages listed under another, in order. Hidden ones are left out. */
  childrenOf(page: MdxPage): MdxPage[] {
    return page.children.map((path) => this.mdx(path)).filter((child) => !child.hidden);
  }

  /** Every visible help page under a section, at any depth, in order. */
  descendantsOf(page: MdxPage): MdxPage[] {
    return this.childrenOf(page).flatMap((child) => [child, ...this.descendantsOf(child)]);
  }

  /** The pages above a help page, from its section down to its parent. */
  ancestorsOf(page: MdxPage): MdxPage[] {
    const ancestors: MdxPage[] = [];
    for (let { parent } = page; parent; ) {
      const ancestor = this.mdx(parent);
      ancestors.unshift(ancestor);
      parent = ancestor.parent;
    }
    return ancestors;
  }
}

const byOrderThenTitle = (a: MdxPage, b: MdxPage) =>
  a.order - b.order || a.title.localeCompare(b.title);

const listFiles = (dir: string): string[] =>
  existsSync(dir)
    ? readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
        if (/^[_.]/.test(entry.name)) {
          return [];
        }
        const path = join(dir, entry.name);
        if (entry.isDirectory()) {
          return listFiles(path);
        }
        return /\.(mdx|tsx)$/.test(entry.name) ? [path] : [];
      })
    : [];

type FieldType = 'boolean' | 'date' | 'number' | 'string' | 'strings';

const FIELDS: Record<string, FieldType> = {
  description: 'string',
  eyebrow: 'string',
  hidden: 'boolean',
  keywords: 'strings',
  order: 'number',
  parent: 'string',
  phases: 'strings',
  published: 'boolean',
  related: 'strings',
  shortTitle: 'string',
  title: 'string',
  updated: 'date',
};

const FIELD_NAMES: Record<FieldType, string> = {
  boolean: 'true or false',
  date: 'text or a date',
  number: 'a number',
  string: 'text',
  strings: 'a list',
};

type FrontMatter = {
  description?: string;
  eyebrow?: string;
  hidden?: boolean;
  keywords?: string[];
  order?: number;
  parent?: string;
  phases?: string[];
  published?: boolean;
  related?: string[];
  shortTitle?: string;
  title?: string;
  updated?: string;
};

const readField = (type: FieldType, value: unknown): unknown => {
  switch (type) {
    case 'boolean':
    case 'number':
      return typeof value === type ? value : undefined;
    case 'date':
      return value instanceof Date ? formatDate(value) : readField('string', value);
    case 'string':
      // YAML reads a title like `2026` as a number.
      return typeof value === 'string' || typeof value === 'number'
        ? String(value).trim()
        : undefined;
    case 'strings':
      return Array.isArray(value) ? value.map(String) : undefined;
  }
};

const readFrontMatter = (data: Record<string, unknown>, report: (issue: Problem) => void) => {
  const frontMatter: Record<string, unknown> = {};
  for (const [name, value] of Object.entries(data)) {
    const type = FIELDS[name];
    if (!type) {
      report({ message: `has unknown front matter: \`${name}\`.`, severity: 'warning' });
    } else if (value !== null && value !== undefined) {
      if (typeof value === 'string' && /\{\s*site\./.test(value)) {
        report({
          message: `has \`{site.…}\` in its \`${name}\`, which only works in the page's text.`,
        });
      }
      frontMatter[name] = readField(type, value);
      if (frontMatter[name] === undefined) {
        report({ message: `has \`${name}\` front matter that isn't ${FIELD_NAMES[type]}.` });
      }
    }
  }
  return frontMatter as FrontMatter;
};

type Problem = { line?: number; message: string; severity?: Issue['severity'] };

const LOCALIZED_SUFFIX = '__localized';

const languageNames = new Intl.DisplayNames(['en'], { fallback: 'none', type: 'language' });

// A locale as it's written in a URL, eg. `en-GB`, or `null` if it isn't one. Its language has to be
// a real one: `press` is written like a language, but isn't one.
const canonicalLocale = (name: string): string | null => {
  try {
    const [locale] = Intl.getCanonicalLocales(name);
    return locale && languageNames.of(new Intl.Locale(locale).language) ? locale : null;
  } catch {
    return null;
  }
};

const urlOfFile = (file: string) => {
  const segments = file.split('/');
  const slug = segments.at(-1) === 'index' ? segments.slice(0, -1) : segments;
  return { path: `/${slug.join('/')}`, slug };
};

// Front matter can write a path with or without its first slash.
const toPath = (value: string) => `/${value.replace(/^\/+|\/+$/g, '')}`;

type ReadOptions = {
  /** Whether to include pages that aren't published. */
  drafts?: boolean;
  /** The site's folder. */
  root?: string;
};

/**
 * Reads every page, along with anything that's wrong with them. Use `getContent()` to render the
 * site: it throws if there are errors.
 */
export const readContent = (
  site: Site,
  { drafts = false, root = process.cwd() }: ReadOptions = {},
): { content: Content; issues: Issue[] } => {
  const contentDir = join(root, 'content');
  // When all of /help is unlisted, its pages still work together for anyone with the link. Ones that
  // are unlisted themselves stay out of it.
  const exceptHelp = { unlisted: site.unlisted.filter((path) => path !== HELP_PATH) };
  const issues: Issue[] = [];
  const pages = new Map<string, Page>();
  // Every page's path, including the ones that aren't published or in this phase, to tell a typo from a draft.
  const allPaths = new Set<string>();

  const files = listFiles(contentDir).map((absolutePath) => {
    const name = relative(contentDir, absolutePath).split(sep).join('/');
    const segments = name.slice(0, -4).split('/');
    const folder = segments.findIndex((segment) => segment.endsWith(LOCALIZED_SUFFIX));
    return {
      absolutePath,
      // The folder of the original's versions, and where this one is in it.
      localized:
        folder === -1
          ? null
          : {
              name: segments.slice(folder + 1).join('/'),
              original: [
                ...segments.slice(0, folder),
                (segments[folder] as string).slice(0, -LOCALIZED_SUFFIX.length),
              ].join('/'),
            },
      name,
    };
  });
  // Originals first, so that their versions can find them.
  files.sort((a, b) => Number(Boolean(a.localized)) - Number(Boolean(b.localized)));
  const originals = new Set(files.filter((entry) => !entry.localized).map(({ name }) => name));
  const pagesByFile = new Map<string, Page>();

  for (const { absolutePath, localized, name } of files) {
    const extension = name.endsWith('.mdx') ? 'mdx' : 'tsx';
    const file = name.slice(0, -4);
    const report = ({ severity = 'error', ...problem }: Problem) =>
      issues.push({ file: `content/${name}`, severity, ...problem });

    if (file === '404') {
      if (extension === 'mdx') {
        report({ message: "can't be an MDX page. Make it content/404.tsx instead." });
      }
      continue;
    }

    let locale: string | null = null;
    let original = urlOfFile(file);
    if (localized) {
      const folder = `content/${localized.original}${LOCALIZED_SUFFIX}`;
      if (localized.original === '404') {
        report({ message: "is a version of the 404 page, which can't have localised versions." });
        continue;
      }
      if (!['mdx', 'tsx'].some((type) => originals.has(`${localized.original}.${type}`))) {
        report({
          message: `is a localised version of content/${localized.original}, but there's no content/${localized.original}.mdx or .tsx. Add it, or rename ${folder}.`,
        });
        continue;
      }
      locale = canonicalLocale(localized.name);
      if (localized.name.includes('/') || !locale) {
        report({
          message: `isn't named after a locale. Name each version in ${folder} after its locale, like en-GB.${extension} or fr.${extension}.`,
        });
        continue;
      }
      if (locale !== localized.name) {
        report({
          message: `has to be named ${locale}.${extension}, which is how its locale is written.`,
        });
        continue;
      }
      original = urlOfFile(localized.original);
    }

    const slug = locale ? [locale, ...original.slug] : original.slug;
    const path = `/${slug.join('/')}`;

    const existing = pages.get(path);
    if (existing) {
      report({
        message: `has the same URL as content/${existing.file}.${existing.extension}: ${path}. Remove one of them.`,
      });
      continue;
    }
    if (existsSync(join(root, 'src', 'app', ...slug, 'page.tsx'))) {
      report({
        message: `has the same URL as src/app/${[...slug, 'page.tsx'].join('/')}. Remove one of them.`,
      });
      continue;
    }

    allPaths.add(path);
    // A version is only on the site while its original is: published, and in this phase.
    const isOnSite = !localized || pagesByFile.has(localized.original);
    const addPage = (page: Page) => {
      if (isOnSite) {
        pages.set(path, page);
        pagesByFile.set(file, page);
      }
    };
    const base = { file, locale, original: original.path, path, slug };
    const isHelp = original.path.startsWith(`${HELP_PATH}/`);

    if (extension === 'tsx') {
      if (isHelp) {
        report({
          message: "won't be in the help navigation or search. Only MDX pages are.",
          severity: 'warning',
        });
      }
      addPage({ ...base, extension });
      continue;
    }

    const text = readFileSync(absolutePath, 'utf8');
    let body: string;
    let data: Record<string, unknown>;
    try {
      // With options, even empty ones, this doesn't use its cache, which forgets about errors.
      ({ content: body, data } = matter(text, {}));
    } catch (error) {
      const { mark, reason } = error as { mark?: { line: number }; reason?: string };
      report({
        line: mark ? mark.line + 1 : undefined,
        message: `has front matter that isn't valid YAML: ${reason ?? error}. Put quotes around text with a colon or a curly bracket in it.`,
      });
      continue;
    }
    const frontMatter = readFrontMatter(data, report);
    const line = text.slice(0, text.length - body.length).split('\n').length - 1;

    let source: Root;
    try {
      source = parseMdx(body);
      removeOtherPhases(source, site.phase);
    } catch (error) {
      const { place, reason } = error as {
        place?: { line?: number; start?: { line: number } };
        reason?: string;
      };
      const errorLine = place?.line ?? place?.start?.line;
      report({
        line: errorLine ? errorLine + line : undefined,
        // Its own idea of the position doesn't count the front matter.
        message: `isn't valid MDX: ${String(reason ?? error).replace(/ \([\d:-]+\)$/, '')}`,
      });
      continue;
    }
    const unknownPhase = frontMatter.phases?.find((phase) => !isSitePhase(phase));
    if (unknownPhase !== undefined) {
      report({
        message: `has "${unknownPhase}" in its \`phases\`. They can be ${SITE_PHASES.join(', ')}.`,
      });
    }
    if (frontMatter.phases?.length === 0) {
      report({
        message:
          'has an empty list of `phases`, so it would never be on the site. Name some, or take `phases` out to have it in all of them.',
      });
    }
    if (frontMatter.phases && !frontMatter.phases.includes(site.phase)) {
      continue;
    }
    // A draft has to be valid even where it isn't shown, because the build still reads it.
    if (frontMatter.published === false && !drafts) {
      continue;
    }
    if (!frontMatter.title) {
      report({ message: 'needs a `title` in its front matter.' });
    }

    const tree = simplifyMdx(structuredClone(source), site);
    const title = frontMatter.title ?? file;

    addPage({
      ...base,
      children: [],
      description: frontMatter.description || excerptOf(tree),
      extension,
      eyebrow: frontMatter.eyebrow ?? null,
      headings: headingsOf(source, site).map(({ depth, id, text: heading }) => ({
        depth,
        id,
        text: heading,
      })),
      hidden: (frontMatter.hidden ?? false) || locale !== null || isUnlisted(exceptHelp, path),
      isHelp,
      keywords: frontMatter.keywords ?? [],
      order: frontMatter.order ?? 0,
      parent: frontMatter.parent ? toPath(frontMatter.parent) : null,
      related: (frontMatter.related ?? []).map(toPath),
      shortTitle: frontMatter.shortTitle ?? title,
      source: { line, tree: source },
      title,
      tree,
      updated: frontMatter.updated ?? null,
    });
  }

  connectPages(pages, allPaths, issues);
  return { content: new Content([...pages.values()]), issues };
};

// Works out where each help page sits in the navigation, and checks the pages that pages name.
const connectPages = (pages: Map<string, Page>, allPaths: Set<string>, issues: Issue[]) => {
  const mdxPages = [...pages.values()].filter((page) => page.extension === 'mdx');
  const report = (page: MdxPage, message: string) =>
    issues.push({ file: `content/${page.file}.mdx`, message, severity: 'error' });

  for (const page of mdxPages) {
    page.related = page.related.filter((path) => {
      const extension = pages.get(path)?.extension;
      if (!allPaths.has(path)) {
        report(page, `has ${path} in its \`related\` pages, but there's no page there.`);
      } else if (extension === 'tsx') {
        report(page, `has ${path} in its \`related\` pages, which only works for MDX pages.`);
      }
      return extension === 'mdx';
    });

    if (page.locale) {
      if (page.parent) {
        issues.push({
          file: `content/${page.file}.mdx`,
          message:
            "has a `parent`, which a localised version can't have. It goes where its original does.",
          severity: 'warning',
        });
        page.parent = null;
      }
      continue;
    }

    if (!page.isHelp) {
      if (page.parent) {
        report(page, 'has a `parent`, which only pages in content/help can have.');
        page.parent = null;
      }
      continue;
    }

    if (page.parent) {
      const parent = pages.get(page.parent);
      if (
        !allPaths.has(page.parent) ||
        (parent && !(parent.extension === 'mdx' && parent.isHelp))
      ) {
        report(page, `has the parent ${page.parent}, but there's no help page there.`);
        page.parent = null;
      } else if (!parent) {
        // The parent isn't published or in this phase, so the page is listed as a section of its own.
        page.parent = null;
      }
    } else {
      // A page in a help page's folder is listed under it, without having to say so.
      for (let length = page.slug.length - 1; length > 1 && !page.parent; length--) {
        const path = `/${page.slug.slice(0, length).join('/')}`;
        if (pages.get(path)?.extension === 'mdx') {
          page.parent = path;
        }
      }
    }
  }

  for (const page of mdxPages) {
    const seen = new Set<string>();
    for (let { parent } = page; parent; parent = (pages.get(parent) as MdxPage).parent) {
      if (parent === page.path) {
        report(page, 'has a `parent` that leads back to itself.');
        page.parent = null;
        break;
      }
      // A loop further up. It's reported, and broken, at one of the pages in it.
      if (seen.has(parent)) {
        break;
      }
      seen.add(parent);
    }
  }

  for (const page of mdxPages.toSorted(byOrderThenTitle)) {
    const parent = page.parent ? (pages.get(page.parent) as MdxPage) : null;
    if (parent?.hidden && !page.hidden) {
      issues.push({
        file: `content/${page.file}.mdx`,
        message: `is listed under ${parent.path}, which is hidden or unlisted, so it isn't in the navigation.`,
        severity: 'warning',
      });
    }
    if (page.parent) {
      (pages.get(page.parent) as MdxPage).children.push(page.path);
    }
  }

  // A localised version isn't listed in the help navigation, but its breadcrumbs lead to where its
  // original is.
  for (const page of mdxPages) {
    const original = pages.get(page.original);
    if (page.locale && page.isHelp && original?.extension === 'mdx') {
      page.parent = original.parent;
    }
  }
};

export const formatIssue = ({ file, line, message }: Issue) =>
  `${file}${line ? `:${line}` : ''} ${message}`;

let cache: { content: Content; version: string } | undefined;

// When each content file was last saved, to tell when to read them again.
const contentVersion = (root: string) =>
  listFiles(join(root, 'content'))
    .map((file) => `${file} ${statSync(file).mtimeMs}`)
    .join('\n');

/**
 * Every page on the site. Pages that aren't published are only included by `next dev`.
 *
 * Pages are read once per build. Under `next dev` they're read again when one is added, removed or
 * saved, so edits show up on reload.
 */
export const getContent = (site: Site): Content => {
  const isDevelopment = process.env.NODE_ENV === 'development';
  if (cache && !isDevelopment) {
    return cache.content;
  }

  // The site's configuration says which pages are unlisted.
  const version = isDevelopment ? contentVersion(process.cwd()) + JSON.stringify(site) : '';
  if (cache?.version === version) {
    return cache.content;
  }

  const { content, issues } = readContent(site, { drafts: isDevelopment });
  const errors = issues.filter(({ severity }) => severity === 'error');
  if (errors.length > 0) {
    throw new Error(
      `There are problems with the site's pages:\n${errors.map(formatIssue).join('\n')}`,
    );
  }

  cache = { content, version };
  return content;
};

/** Whether a page is unlisted. A localised version is unlisted when its original is. */
export const isPageUnlisted = (site: Pick<Site, 'unlisted'>, page: Page): boolean =>
  isUnlisted(site, page.path) || isUnlisted(site, page.original);

/** The pages to tell search engines about: every page that isn't unlisted. */
export const listedPages = (site: Site, content: Content): Page[] =>
  content.pages.filter((page) => !isPageUnlisted(site, page));
