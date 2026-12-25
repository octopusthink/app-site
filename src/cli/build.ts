/** `app-site build`: builds the site into ./out, ready to deploy. */
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, relative } from 'node:path';
import * as pagefind from 'pagefind';

import { type Content, readContent } from '../content/index.ts';
import { SITE_LANG_ATTRIBUTE } from '../html-lang.ts';
import type { PhaseDates } from '../phase.ts';
import { combineRedirects, parseRedirects, type RedirectRule } from '../redirects.ts';
import { type Site, siteRedirects } from '../site.ts';
import { findBrokenLinks, readWorkerPaths } from './links.ts';
import { CliError, log, success, warn } from './output.ts';
import { loadSite } from './project.ts';
import { run } from './run.ts';

// Cloudflare's limits for the files in a deploy.
// https://developers.cloudflare.com/workers/platform/limits/#static-assets
const MAX_FILE_MEGABYTES = 25;
const MAX_FILES_ON_FREE_PLAN = 20_000;

const MEGABYTE = 1024 * 1024;

// Runs a package's command with the Node that's running this one. Some package managers don't
// link the commands of a package's own dependencies, so it's found by its file.
const runPackage = (from: string, packageName: string, file: string, args: string[], cwd: string) =>
  run(
    process.execPath,
    [
      createRequire(from)
        .resolve(`${packageName}/package.json`)
        .replace(/package\.json$/, file),
      ...args,
    ],
    cwd,
  );

const resizeImages = async (root: string) => {
  // This package doesn't export its package.json, so find its command through its main file.
  const main = createRequire(import.meta.url).resolve('next-image-export-optimizer');
  await run(process.execPath, [join(main, '..', 'optimizeImages.js')], root);
};

/**
 * Gives a page's `<html>` its own language, keeping the site's in an attribute. The site's layout
 * draws `<html>` for every page, so it can't tell a localised version from its original.
 */
export const setHtmlLang = (html: string, lang: string): string =>
  html.replace(/<html\b[^>]*>/i, (tag) => {
    const siteLang =
      new RegExp(`\\s${SITE_LANG_ATTRIBUTE}="([^"]*)"`, 'i').exec(tag)?.[1] ??
      /\slang="([^"]*)"/i.exec(tag)?.[1];
    const rest = tag
      .replace(new RegExp(`\\s(lang|${SITE_LANG_ATTRIBUTE})="[^"]*"`, 'gi'), '')
      .replace(/^<html/i, '')
      .replace(/>$/, '');
    return `<html lang="${lang}"${siteLang === undefined ? '' : ` ${SITE_LANG_ATTRIBUTE}="${siteLang}"`}${rest}>`;
  });

// Localised versions' pages, in each language. Static export writes /en-GB/press to en-GB/press.html.
const writeLanguages = (root: string, content: Content) => {
  for (const { locale, path } of content.pages) {
    const file = join(root, 'out', `${path.slice(1)}.html`);
    if (locale && existsSync(file)) {
      writeFileSync(file, setHtmlLang(readFileSync(file, 'utf8'), locale));
    }
  }
};

// Search covers the help pages that aren't hidden. Without any, there's nothing to index, and
// Pagefind would index every page instead.
const buildSearchIndex = async (root: string, content: Content) => {
  const searchable = content.pages.filter((page) => content.isSearchable(page));
  if (searchable.length === 0) {
    return;
  }

  const { errors, index } = await pagefind.createIndex();
  if (!index) {
    throw new CliError(`Couldn't start the search index: ${errors.join(', ')}`);
  }
  const { errors: indexErrors } = await index.addDirectory({
    path: join(root, 'out'),
  });
  const { errors: writeErrors } = await index.writeFiles({
    outputPath: join(root, 'out', 'pagefind'),
  });
  await pagefind.close();
  if (indexErrors.length + writeErrors.length > 0) {
    throw new CliError(
      `Couldn't make the search index: ${[...indexErrors, ...writeErrors].join(', ')}`,
    );
  }
  success(
    `Made the search index (${searchable.length} help ${searchable.length === 1 ? 'page' : 'pages'})`,
  );
};

const writeRedirects = (root: string, site: Site): RedirectRule[] => {
  const file = join(root, 'out', '_redirects');
  const own = existsSync(file) ? readFileSync(file, 'utf8') : '';
  const combined = combineRedirects(own, siteRedirects(site));
  writeFileSync(file, combined);
  return parseRedirects(combined);
};

const MAX_PAGES_SHOWN = 3;

const checkLinks = (root: string, site: Site, redirects: RedirectRule[]) => {
  const broken = findBrokenLinks({
    dynamicPaths: readWorkerPaths(root),
    out: join(root, 'out'),
    redirects,
    siteUrl: site.url,
  });
  if (broken.length > 0) {
    throw new CliError(
      [
        'The site is built, but these links and files lead to nothing:',
        ...broken.map(({ pages, url }) => {
          const others = pages.length - MAX_PAGES_SHOWN;
          return `  ${url} (on ${pages.slice(0, MAX_PAGES_SHOWN).join(', ')}${others > 0 ? `, and ${others} more` : ''})`;
        }),
      ].join('\n'),
    );
  }
};

const checkLimits = (root: string) => {
  const out = join(root, 'out');
  const files = readdirSync(out, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => {
      const path = join(entry.parentPath, entry.name);
      return { name: relative(root, path), size: statSync(path).size };
    });

  const tooBig = files.filter(({ size }) => size > MAX_FILE_MEGABYTES * MEGABYTE);
  if (tooBig.length > 0) {
    throw new CliError(
      `Cloudflare doesn't accept files over ${MAX_FILE_MEGABYTES} MB:\n${tooBig
        .map(({ name, size }) => `  ${name} (${Math.round(size / MEGABYTE)} MB)`)
        .join('\n')}`,
    );
  }
  if (files.length > MAX_FILES_ON_FREE_PLAN) {
    warn(
      `The site has ${files.length} files. Cloudflare's free plan allows ${MAX_FILES_ON_FREE_PLAN}. Each image makes about 16, so start there.`,
    );
  }

  const total = files.reduce((sum, { size }) => sum + size, 0);
  success(`Built the site into ./out (${files.length} files, ${Math.round(total / MEGABYTE)} MB)`);
};

export const build = async (root: string) => {
  const site = await loadSite(root);
  // A date can pass while the site is being built. Everything from here on sticks to this phase.
  process.env.SITE_PHASE = site.phase;
  log(
    `Building ${site.name} for the ${site.phase} phase${site.upcomingPhases.map((phase) => `, before ${phase} on ${site.phaseDates[phase as keyof PhaseDates]}`)[0] ?? ''}`,
  );
  await runPackage(join(root, 'package.json'), 'next', 'dist/bin/next', ['build'], root);
  await resizeImages(root);
  const { content } = readContent(site, { root });
  writeLanguages(root, content);
  await buildSearchIndex(root, content);
  const redirects = writeRedirects(root, site);
  checkLimits(root);
  checkLinks(root, site, redirects);
};
