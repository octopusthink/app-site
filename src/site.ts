/**
 * A site's configuration. `defineSite()` fills in the defaults and works out everything that
 * depends on the site's mode, so the rest of the library, and the site's own pages, can read the
 * answer instead of checking the mode themselves.
 *
 * This module is plain data: no React, no Node APIs. It's safe to import from client components,
 * from `next.config.ts` and from the command line.
 */

/**
 * - `beta`: the app isn't on the App Store yet. The site's main button leads to the beta.
 * - `normal`: the app has launched. The site's main button leads to the App Store.
 */
export type SiteMode = 'beta' | 'normal';

export type Platform = 'iOS' | 'iPadOS' | 'macOS' | 'tvOS' | 'visionOS' | 'watchOS';

export type SiteLink = { href: string; label: string };

/** A price in each currency it's set for. `USD` is shown to everyone else. */
export type Prices = { USD: number } & Partial<Record<string, number>>;

export type ShareImage = { alt?: string; height: number; url: string; width: number };

/** What a site passes to `defineSite()`. */
export type SiteOptions = {
  name: string;
  /** The site's address, without a trailing slash, eg. `https://getmicdrop.com`. */
  url: string;
  mode: SiteMode;
  /** A few words on what the app is. The home page's title is `name · tagline`. */
  tagline: string;
  /** A sentence or two, for search results. */
  description: string;
  /** For link previews, if it should differ from `description`. */
  socialDescription?: string;
  /** Where people can get help. */
  email: string;
  app: {
    platforms: readonly [Platform, ...Platform[]];
    /** The app's App Store page. Required in `normal` mode. */
    appStoreUrl?: string;
  };
  /** Required in `beta` mode. Safe to leave in place after launch. */
  beta?: {
    /** Where people join, eg. `https://testflight.apple.com/join/…`, or a download. */
    joinUrl: string;
    /** The main button's label. Defaults to “Get beta access”. */
    label?: string;
    /** Pages that are only unlisted during the beta, eg. `["/press"]`. */
    unlisted?: readonly string[];
  };
  /** The main button in `normal` mode. Defaults to “Download”, leading to the App Store. */
  cta?: Partial<SiteLink>;
  /** Links in the header. Links to unlisted pages are left out until the page is listed. */
  nav?: readonly SiteLink[];
  /** Links in the footer, also without the ones to unlisted pages. */
  footerLinks?: readonly SiteLink[];
  /**
   * Pages that aren't ready to be found. They work, but search engines are told to skip them, and
   * they're left out of the sitemap, the navigation and llms.txt. Covers the pages below it too:
   * `/help` also unlists `/help/getting-started`.
   */
  unlisted?: readonly string[];
  /** The newsletter form in the footer. `false` leaves it out. */
  newsletter?: false | { signupUrl?: string; tag?: string };
  /** Prices to show with `<LocalPrice>`, by a name of your choosing. */
  prices?: Readonly<Record<string, Prices>>;
  /** The image in link previews. Defaults to `/opengraph-image.png`, at 1200 × 630. */
  shareImage?: ShareImage;
};

export type Beta = {
  isTestFlight: boolean;
  joinUrl: string;
  label: string;
  /** A link on this site that leads to `joinUrl`. */
  shortLink: string;
};

/** A site's configuration with every default filled in, for its current mode. */
export type Site = {
  name: string;
  url: string;
  /** The site's host, eg. `getmicdrop.com`. */
  domain: string;
  mode: SiteMode;
  isBeta: boolean;
  tagline: string;
  description: string;
  socialDescription: string;
  email: string;
  app: { appStoreUrl: string | null; platforms: readonly Platform[] };
  beta: Beta | null;
  /** The site's main button, for its current mode. */
  cta: SiteLink;
  nav: readonly SiteLink[];
  footerLinks: readonly SiteLink[];
  unlisted: readonly string[];
  newsletter: { signupUrl: string; tag: string } | null;
  prices: Readonly<Record<string, Prices>>;
  shareImage: ShareImage;
};

export const APP_STORE_LINK = '/download-on-the-app-store';
const DOWNLOAD_LINK = '/download';
const TESTFLIGHT_LINK = '/testflight';
const JOIN_BETA_LINK = '/join-beta';

/** Short links that lead off the site. The build writes them into `_redirects`. */
export const SHORT_LINKS: readonly string[] = [
  APP_STORE_LINK,
  DOWNLOAD_LINK,
  TESTFLIGHT_LINK,
  JOIN_BETA_LINK,
];

/** Where the main button leads during a beta: the home page's `<BetaSection>`. */
export const BETA_SECTION_ID = 'beta';

const NEWSLETTER_URL = 'https://buttondown.com/api/emails/embed-subscribe/octopusthink';

const isPathOrBelow = (path: string, ancestor: string) =>
  path === ancestor || path.startsWith(ancestor === '/' ? '/' : `${ancestor}/`);

/** Whether a page is unlisted, itself or because a page above it is. */
export const isUnlisted = (site: Pick<Site, 'unlisted'>, path: string): boolean =>
  site.unlisted.some((unlisted) =>
    // The home page is above every other page, but unlisting it unlists only itself.
    unlisted === '/' ? path === '/' : isPathOrBelow(path, unlisted),
  );

const parseUrl = (value: string, name: string): URL => {
  try {
    return new URL(value);
  } catch {
    throw new Error(`defineSite: \`${name}\` must be a full URL, but it's "${value}".`);
  }
};

const isTestFlightUrl = (url: URL) => url.hostname === 'testflight.apple.com';

/** A site's configuration. See `SiteOptions` for what each setting does. */
export function defineSite(
  options: SiteOptions & { beta: NonNullable<SiteOptions['beta']> },
): Site & { beta: Beta };
export function defineSite(options: SiteOptions): Site;
export function defineSite(options: SiteOptions): Site {
  const { app, beta, mode } = options;
  const url = parseUrl(options.url, 'url');
  if (url.href !== `${options.url}/`) {
    throw new Error(
      `defineSite: \`url\` must be just the site's address, like "${url.origin}", but it's "${options.url}".`,
    );
  }

  if (mode !== 'beta' && mode !== 'normal') {
    throw new Error(`defineSite: \`mode\` must be "beta" or "normal", but it's "${mode}".`);
  }
  if (mode === 'beta' && !beta) {
    throw new Error('defineSite: a site in beta mode needs `beta.joinUrl`.');
  }
  if (mode === 'normal' && !app.appStoreUrl) {
    throw new Error('defineSite: a site in normal mode needs `app.appStoreUrl`.');
  }
  if (app.appStoreUrl) {
    parseUrl(app.appStoreUrl, 'app.appStoreUrl');
  }

  const isBeta = mode === 'beta';
  const unlisted = [...(options.unlisted ?? []), ...((isBeta && beta?.unlisted) || [])];
  for (const path of unlisted) {
    if (!path.startsWith('/') || (path !== '/' && path.endsWith('/'))) {
      throw new Error(
        `defineSite: unlisted pages are paths like "/press", but one of them is "${path}".`,
      );
    }
  }

  const listed = (links: readonly SiteLink[] = []) =>
    links.filter(({ href }) => !isUnlisted({ unlisted }, href.replace(/[?#].*$/, '') || '/'));

  const isTestFlight = beta ? isTestFlightUrl(parseUrl(beta.joinUrl, 'beta.joinUrl')) : false;

  return {
    app: { appStoreUrl: app.appStoreUrl ?? null, platforms: app.platforms },
    beta: beta
      ? {
          isTestFlight,
          joinUrl: beta.joinUrl,
          label: beta.label ?? 'Get beta access',
          shortLink: isTestFlight ? TESTFLIGHT_LINK : JOIN_BETA_LINK,
        }
      : null,
    cta: isBeta
      ? { href: `/#${BETA_SECTION_ID}`, label: beta?.label ?? 'Get beta access' }
      : { href: options.cta?.href ?? APP_STORE_LINK, label: options.cta?.label ?? 'Download' },
    description: options.description,
    domain: url.host,
    email: options.email,
    footerLinks: listed(options.footerLinks),
    isBeta,
    mode,
    name: options.name,
    nav: listed(options.nav),
    newsletter:
      options.newsletter === false
        ? null
        : {
            signupUrl: options.newsletter?.signupUrl ?? NEWSLETTER_URL,
            tag: options.newsletter?.tag ?? url.host,
          },
    prices: options.prices ?? {},
    shareImage: options.shareImage ?? { height: 630, url: '/opengraph-image.png', width: 1200 },
    socialDescription: options.socialDescription ?? options.description,
    tagline: options.tagline,
    unlisted,
    url: options.url,
  };
}

export type Redirect = { destination: string; source: string; status: number };

/**
 * The short links every site has, from its configuration: the App Store and the beta. A site's own
 * `public/_redirects` can define any of them differently.
 */
export const siteRedirects = (site: Site): Redirect[] => [
  ...(site.app.appStoreUrl
    ? [APP_STORE_LINK, DOWNLOAD_LINK].map((source) => ({
        destination: site.app.appStoreUrl as string,
        source,
        status: 302,
      }))
    : []),
  ...(site.beta
    ? [{ destination: site.beta.joinUrl, source: site.beta.shortLink, status: 302 }]
    : []),
];
