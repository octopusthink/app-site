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

/** Whether a redirect's source, which can have `*` and `:name` in it, matches a path. */
export const matchesRedirect = (source: string, path: string): boolean =>
  new RegExp(
    `^${source
      .split(/(\*|:[A-Za-z]\w*)/)
      .map((part) => (part === '*' ? '.*' : part.startsWith(':') ? '[^/]+' : escapeRegExp(part)))
      .join('')}$`,
  ).test(path);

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

/**
 * Checks a `_redirects` file against the rules Cloudflare only enforces when it's deployed, so a
 * mistake fails `app-site check` instead of a production deploy.
 *
 * Cloudflare follows a redirect even when there's a page at its source, so a rule for a page's
 * own URL would make the page unreachable.
 *
 * Rules: https://developers.cloudflare.com/workers/static-assets/redirects/
 */
export const checkRedirects = (
  text: string,
  hasPage: (path: string) => boolean,
): { line: number; message: string }[] => {
  const problems: { line: number; message: string }[] = [];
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
    if (status !== '200' && hasPage(source.replace(/(.)\/$/, '$1'))) {
      report(`redirects ${source}, but there's a page there, which nobody could reach.`);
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
