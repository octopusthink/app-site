/** Reads, checks and combines `_redirects` files, which Cloudflare serves redirects from. */
import { escapeRegExp } from './escape-regexp.ts';
import type { Redirect } from './site.ts';

// Cloudflare's default when a rule doesn't give a status.
const DEFAULT_STATUS = 302;

export type RedirectRule = Redirect & { line: number };

/** The rules in a `_redirects` file. Lines that aren't rules are skipped: see `checkRedirects`. */
export const parseRedirects = (text: string): RedirectRule[] =>
  text.split('\n').flatMap((raw, index) => {
    const [source, destination, status] = raw.trim().split(/\s+/);
    return source?.startsWith('/') && destination
      ? [{ destination, line: index + 1, source, status: Number(status ?? DEFAULT_STATUS) }]
      : [];
  });

// What stands for any text in a source: `*` or `:name`.
const PLACEHOLDER = /(\*|:[A-Za-z]\w*)/;

const sourcePattern = (source: string) =>
  new RegExp(
    `^${source
      .split(PLACEHOLDER)
      .map((part) =>
        part === '*' ? '(.*)' : part.startsWith(':') ? '([^/]+)' : escapeRegExp(part),
      )
      .join('')}$`,
  );

/** Whether a redirect's source, which can have `*` and `:name` in it, matches a path. */
export const matchesRedirect = (source: string, path: string): boolean =>
  sourcePattern(source).test(path);

// The path a rule sends another path to. `null` if it leads off the site.
const destinationOf = ({ destination, source }: RedirectRule, path: string): string | null => {
  if (!destination.startsWith('/') || destination.startsWith('//')) {
    return null;
  }
  const names = source
    .split(PLACEHOLDER)
    .filter((part) => PLACEHOLDER.test(part))
    .map((part) => (part === '*' ? 'splat' : part.slice(1)));
  const [, ...values] = sourcePattern(source).exec(path) ?? [];
  return destination
    .replace(/[?#].*$/, '')
    .replace(/:([A-Za-z]\w*)/g, (match, name) => values[names.indexOf(name)] ?? match);
};

// Browsers give up after about this many.
const MAX_REDIRECTS = 20;

// The paths a rule leads to one after another, if they never end.
const findLoop = (rules: readonly RedirectRule[], rule: RedirectRule): string[] | null => {
  const paths = [
    rule.source
      .split(PLACEHOLDER)
      .map((part) => part.replace(PLACEHOLDER, 'x'))
      .join(''),
  ];
  const ruleFor = (path: string) => rules.find(({ source }) => matchesRedirect(source, path));
  if (ruleFor(paths[0] as string) !== rule) {
    return null;
  }
  while (paths.length <= MAX_REDIRECTS) {
    const path = paths.at(-1) as string;
    const next = ruleFor(path);
    const destination = next && next.status !== 200 ? destinationOf(next, path) : null;
    if (destination === null) {
      return null;
    }
    paths.push(destination);
    if (paths.indexOf(destination) < paths.length - 1) {
      return paths;
    }
  }
  return paths;
};

/** A site's own rules, followed by the ones from its configuration that it doesn't define itself. */
export const combineRedirects = (own: string, generated: readonly Redirect[]): string => {
  const sources = new Set(parseRedirects(own).map(({ source }) => source));
  const missing = generated.filter(({ source }) => !sources.has(source));
  if (missing.length === 0) {
    return own;
  }
  return [
    own.trimEnd(),
    '',
    '# From the site’s configuration.',
    ...missing.map(({ destination, source, status }) => `${source} ${destination} ${status}`),
    '',
  ]
    .join('\n')
    .trimStart();
};

const ALLOWED_STATUSES = new Set(['200', '301', '302', '303', '307', '308']);
const MAX_LINE_LENGTH = 1000;
const MAX_STATIC_RULES = 2000;
const MAX_DYNAMIC_RULES = 100;

const isDynamic = (source: string) => /\*|\/:[A-Za-z]/.test(source);

const MAX_SHOWN = 4;

const shorten = (items: readonly string[], separator: string) =>
  items.slice(0, MAX_SHOWN).join(separator) + (items.length > MAX_SHOWN ? `${separator}…` : '');

/**
 * Checks a `_redirects` file against the rules Cloudflare only enforces when it's deployed, so a
 * mistake fails `app-site check` instead of a production deploy.
 *
 * Cloudflare follows a redirect even when there's a page at its source, so a rule for a page's
 * own URL would make the page unreachable. `pages` are the paths of the site's pages, to find the
 * ones that a `*` or `:name` covers.
 *
 * Rules: https://developers.cloudflare.com/workers/static-assets/redirects/
 */
export const checkRedirects = (
  text: string,
  hasPage: (path: string) => boolean,
  pages: readonly string[] = [],
): { line: number; message: string }[] => {
  const problems: { line: number; message: string }[] = [];
  const rules = parseRedirects(text);
  const seen = new Map<string, number>();
  let dynamicRules = 0;
  let staticRules = 0;

  for (const [index, raw] of text.split('\n').entries()) {
    const rule = raw.trim();
    if (!rule || rule.startsWith('#')) {
      continue;
    }
    const line = index + 1;
    const report = (message: string) => problems.push({ line, message });
    const [source = '', destination, status, ...extra] = rule.split(/\s+/);

    if (!source.startsWith('/')) {
      report(
        `has the source "${source}", but a source must be a path that starts with "/". Use a Cloudflare Redirect Rule to redirect a whole domain.`,
      );
      continue;
    }
    if (!destination) {
      report(`has no destination for ${source}.`);
    } else if (!/^(\/|https?:\/\/)/.test(destination)) {
      report(`has the destination "${destination}", but it must be a path or a full URL.`);
    }
    if (status && !ALLOWED_STATUSES.has(status)) {
      report(`has the status "${status}", which isn't one of ${[...ALLOWED_STATUSES].join(', ')}.`);
    }
    if (extra.length > 0) {
      report(`has something after the status: "${extra.join(' ')}".`);
    }
    if (rule.length > MAX_LINE_LENGTH) {
      report(`is longer than ${MAX_LINE_LENGTH} characters.`);
    }
    if (status !== '200') {
      const covered = isDynamic(source)
        ? pages.filter((path) => matchesRedirect(source, path))
        : [];
      if (covered.length > 0) {
        report(
          `redirects ${source}, which covers pages that nobody could reach: ${shorten(covered, ', ')}.`,
        );
      } else if (hasPage(source.replace(/(.)\/$/, '$1'))) {
        report(`redirects ${source}, but there's a page there, which nobody could reach.`);
      }
      const own = rules.find((other) => other.line === line);
      const loop = own && findLoop(rules, own);
      if (loop) {
        report(`redirects ${source} in a loop: ${shorten(loop, ' → ')}.`);
      }
    }

    const firstLine = seen.get(source);
    if (firstLine) {
      report(`redirects ${source} again. Only the rule on line ${firstLine} is used.`);
    } else {
      seen.set(source, line);
    }

    if (isDynamic(source)) {
      dynamicRules++;
    } else {
      staticRules++;
    }
    if (dynamicRules === MAX_DYNAMIC_RULES + 1) {
      report(`goes over Cloudflare's limit of ${MAX_DYNAMIC_RULES} rules with a "*" or ":name".`);
    }
    if (staticRules === MAX_STATIC_RULES + 1) {
      report(`goes over Cloudflare's limit of ${MAX_STATIC_RULES} rules.`);
    }
  }

  return problems;
};
