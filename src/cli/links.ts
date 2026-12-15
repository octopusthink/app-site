/** Finds the links in a built site that don't lead anywhere. */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

import { parse as parseJsonc } from 'jsonc-parser';

import { matchesRedirect, type RedirectRule } from '../redirects.ts';

/** Decodes a URL's path. One with a stray `%` is left as it is. */
export const safeDecode = (text: string): string => {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
};

/** What a link's `#…` points to, if it has to be an element: a browser handles the others itself. */
export const readFragment = (hash: string): string | null => {
  const id = safeDecode(hash.replace(/^#/, '').replace(/:~:.*$/, ''));
  return id === '' || id.toLowerCase() === 'top' ? null : id;
};

/** The paths that can run a site's Worker, like `/api/*`. None if it doesn't have one. */
export const readWorkerPaths = (root: string): string[] => {
  const file = join(root, 'wrangler.jsonc');
  const config = existsSync(file) ? parseJsonc(readFileSync(file, 'utf8')) : null;
  if (!config?.main) {
    return [];
  }
  const paths = config.assets?.run_worker_first;
  // Without a list, it answers for anything that isn't a file.
  return Array.isArray(paths) ? paths.filter((path) => !path.startsWith('!')) : ['/*'];
};

const ENTITIES: Record<string, string> = { '&amp;': '&', '&gt;': '>', '&lt;': '<', '&quot;': '"' };

const decodeEntities = (text: string) =>
  text
    .replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCodePoint(Number.parseInt(code, 16)))
    .replace(/&(amp|gt|lt|quot);/g, (entity) => ENTITIES[entity] ?? entity);

const isFile = (path: string) => existsSync(path) && statSync(path).isFile();

// What Cloudflare serves for a path, like out/help.html for /help.
const findFile = (out: string, path: string) =>
  [path, `${path.replace(/\/$/, '')}.html`, join(path, 'index.html')]
    .map((name) => join(out, name))
    .find(isFile);

// The URLs a page links to, and the files it loads. Link previews need full URLs.
const ATTRIBUTES =
  /\s(?:href|src|action)="([^"]*)"|\ssrcset="([^"]*)"|property="og:image" content="([^"]*)"/gi;

const readPage = (file: string) => {
  const html = readFileSync(file, 'utf8').replace(/(<script\b[^>]*>)[\s\S]*?<\/script>/gi, '$1');
  const urls = [...html.matchAll(ATTRIBUTES)].flatMap(([, url, srcset, image]) =>
    srcset
      ? srcset.split(',').map((source) => source.trim().split(/\s+/)[0] ?? '')
      : (url ?? image ?? ''),
  );
  return {
    ids: new Set([...html.matchAll(/\sid="([^"]*)"/g)].map(([, id = '']) => decodeEntities(id))),
    urls: new Set(urls.map(decodeEntities)),
  };
};

export type BrokenLink = { pages: string[]; url: string };

/**
 * The links on every page in a built site that lead to nothing on it. This sees what visitors get,
 * so it covers pages of every kind, and icons and images too.
 */
export const findBrokenLinks = ({
  dynamicPaths = [],
  out,
  redirects,
  siteUrl,
}: {
  /** The paths a Worker answers, like `/api/*`. */
  dynamicPaths?: readonly string[];
  out: string;
  redirects: readonly RedirectRule[];
  siteUrl: string;
}): BrokenLink[] => {
  const pages = new Map<string, ReturnType<typeof readPage>>();
  const read = (file: string) => {
    const page = pages.get(file) ?? readPage(file);
    pages.set(file, page);
    return page;
  };

  const leadsSomewhere = ({ hash, pathname }: URL) => {
    const path = safeDecode(pathname);
    if (
      dynamicPaths.some((source) => matchesRedirect(source, path)) ||
      redirects.some(({ source }) => matchesRedirect(safeDecode(source), path))
    ) {
      return true;
    }
    const file = findFile(out, path);
    const id = readFragment(hash);
    return Boolean(file) && (!id || !file?.endsWith('.html') || read(file).ids.has(id));
  };

  const broken = new Map<string, string[]>();
  const files = readdirSync(out, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && /^[^_].*\.html$/.test(entry.name))
    .map((entry) => join(entry.parentPath, entry.name));

  for (const file of files.sort()) {
    const page = `/${relative(out, file)
      .split(sep)
      .join('/')
      .replace(/(^|\/)index\.html$|\.html$/, '')}`;
    for (const href of read(file).urls) {
      const url = URL.parse(href, siteUrl + page);
      if (url?.origin === siteUrl && !leadsSomewhere(url)) {
        const path = url.pathname + url.hash;
        broken.set(path, [...(broken.get(path) ?? []), page]);
      }
    }
  }
  return [...broken].map(([url, from]) => ({ pages: from, url }));
};
