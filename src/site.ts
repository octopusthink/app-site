/**
 * A site's configuration. `defineSite()` fills in the defaults and works out everything that
 * depends on the site's phase, so the rest of the library, and the site's own pages, can read the
 * answer instead of checking the phase themselves.
 *
 * This module is plain data: no React, no Node APIs. It's safe to import from client components,
 * from `next.config.ts` and from the command line.
 */

import {
  isSitePhase,
  type PhaseDates,
  type PhaseSetting,
  resolvePhase,
  SITE_PHASES,
  type SitePhase,
} from './phase.ts';

export type Platform = 'iOS' | 'iPadOS' | 'macOS' | 'tvOS' | 'visionOS' | 'watchOS';

export type SiteLink = { href: string; label: string };

/** A price in each currency it's set for. `USD` is shown to everyone else. */
export type Prices = { USD: number } & Partial<Record<string, number>>;

export type ShareImage = { alt?: string; height: number; url: string; width: number };

/** Settings that can be different in one phase. Each replaces the site's own. */
export type PhaseOptions = Partial<
  Pick<
    SiteOptions,
    | 'cta'
    | 'description'
    | 'footerLinks'
    | 'nav'
    | 'newsletter'
    | 'prices'
    | 'shareImage'
    | 'socialDescription'
    | 'tagline'
    | 'unlisted'
  >
>;

export type DatedPhaseOptions = PhaseOptions & {
  /**
   * When the phase starts, for a `date-based` site: a date and time with its time zone, like
   * `2026-12-28T09:00:00Z`, or a date, which starts at midnight UTC.
   */
  startsAt?: string;
};

/** What a site passes to `defineSite()`. */
export type SiteOptions = {
  name: string;
  /** The site's address, without a trailing slash, eg. `https://getmicdrop.com`. */
  url: string;
  /**
   * Where the app is in its release: `beta`, `pre-order`, `launched` (with an initial offer) or
   * `normal`. With `date-based`, each build goes by the dates in `phases`. The environment variable
   * `SITE_PHASE` overrides this.
   */
  phase: PhaseSetting;
  /** When each phase starts, and any settings that are different in it. */
  phases?: { beta?: PhaseOptions } & Partial<Record<Exclude<SitePhase, 'beta'>, DatedPhaseOptions>>;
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
    /** The app's App Store page. Required in every phase but the beta. */
    appStoreUrl?: string;
  };
  /** Required in the `beta` phase. Safe to leave in place after launch. */
  beta?: {
    /** Where people join, eg. `https://testflight.apple.com/join/…`, or a download. */
    joinUrl: string;
    /** The main button's label. Defaults to “Get beta access”. */
    label?: string;
    /** Pages that are only unlisted during the beta, eg. `["/press"]`. */
    unlisted?: readonly string[];
  };
  /**
   * The main button once the app is out. Defaults to “Download”, leading to the App Store. The beta
   * and pre-orders have their own, which `phases` can change.
   */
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

/** A site's configuration with every default filled in, for the phase it's built for. */
export type Site = {
  name: string;
  url: string;
  /** The site's host, eg. `getmicdrop.com`. */
  domain: string;
  phase: SitePhase;
  /** Whether the configuration says to go by the dates, even if `SITE_PHASE` overrides it. */
  isDateBased: boolean;
  /** When each phase starts, for text like “Out on 28 December”. */
  phaseDates: PhaseDates;
  /**
   * For a `date-based` site, the phases that haven't started yet, for the command line. It's empty in
   * pages, because the build has already chosen their phase.
   */
  upcomingPhases: readonly SitePhase[];
  isBeta: boolean;
  tagline: string;
  description: string;
  socialDescription: string;
  email: string;
  app: { appStoreUrl: string | null; platforms: readonly Platform[] };
  beta: Beta | null;
  /** The site's main button, for its phase. */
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

// A redirect leads to these, and a space would end its destination early.
const parseRedirectUrl = (value: string, name: string): URL => {
  const url = parseUrl(value, name);
  if (!/^https?:$/.test(url.protocol) || /\s/.test(value)) {
    throw new Error(
      `defineSite: \`${name}\` must be a web address without any spaces in it, but it's "${value}".`,
    );
  }
  return url;
};

const isTestFlightUrl = (url: URL) => url.hostname === 'testflight.apple.com';

// What `phase` is set to, unless it's overridden.
const phaseSetting = (setting: PhaseSetting, override: string | undefined): PhaseSetting => {
  const value = override || setting;
  if (value !== 'date-based' && !isSitePhase(value)) {
    const names = [...SITE_PHASES, 'date-based'].map((name) => `"${name}"`).join(', ');
    throw new Error(
      `defineSite: ${override ? 'the environment variable SITE_PHASE' : '`phase`'} must be one of ${names}, but it's "${value}".`,
    );
  }
  return value;
};

const DEFAULT_CTA = { href: APP_STORE_LINK, label: 'Download' };

/** A site's configuration. See `SiteOptions` for what each setting does. */
export function defineSite(
  options: SiteOptions & { beta: NonNullable<SiteOptions['beta']> },
): Site & { beta: Beta };
export function defineSite(options: SiteOptions): Site;
export function defineSite(options: SiteOptions): Site {
  // `withAppSite()` sets SITE_PHASE for the whole build, so every page, and the code that browsers
  // run, has the phase it started with. Next.js only fills it in if it's written out like this.
  return resolveSite(options, process.env.SITE_PHASE);
}

// The options each site was made from, so the dev server can make it again for another phase.
const siteOptions = new WeakMap<Site, SiteOptions>();

/**
 * A site as it is in another phase. For the dev tools, which switch phases while `next dev` runs.
 * Throws if the site's configuration doesn't work in that phase.
 */
export const sitePhaseAs = (site: Site, phase: SitePhase): Site => {
  const options = siteOptions.get(site);
  if (!options) {
    throw new Error('sitePhaseAs: the site has to be one that `defineSite()` made.');
  }
  return resolveSite(options, phase);
};

const resolveSite = (baseOptions: SiteOptions, override: string | undefined): Site => {
  const { phases = {} } = baseOptions;
  const phaseDates: PhaseDates = Object.fromEntries(
    SITE_PHASES.flatMap((name) => {
      const startsAt = name === 'beta' ? undefined : phases[name]?.startsAt;
      return startsAt === undefined ? [] : [[name, startsAt]];
    }),
  );
  const { phase, upcoming } = resolvePhase(
    phaseSetting(baseOptions.phase, override),
    phaseDates,
    Date.now(),
  );
  const { cta: phaseCta, ...phaseOptions }: PhaseOptions = phases[phase] ?? {};
  const options = { ...baseOptions, ...phaseOptions };
  const { app, beta } = options;
  const url = parseUrl(options.url, 'url');
  if (url.href !== `${options.url}/`) {
    throw new Error(
      `defineSite: \`url\` must be just the site's address, like "${url.origin}", but it's "${options.url}".`,
    );
  }

  if (phase === 'beta' && !beta) {
    throw new Error('defineSite: a site in the "beta" phase needs `beta.joinUrl`.');
  }
  // Says so now, rather than on the day of the launch.
  const onAppStore = [phase, ...upcoming].find((name) => name !== 'beta');
  if (onAppStore && !app.appStoreUrl) {
    throw new Error(`defineSite: a site in the "${onAppStore}" phase needs \`app.appStoreUrl\`.`);
  }
  if (app.appStoreUrl) {
    parseRedirectUrl(app.appStoreUrl, 'app.appStoreUrl');
  }

  const isBeta = phase === 'beta';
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

  const isTestFlight = beta
    ? isTestFlightUrl(parseRedirectUrl(beta.joinUrl, 'beta.joinUrl'))
    : false;

  const betaLabel = beta?.label ?? 'Get beta access';
  const cta = {
    beta: { href: `/#${BETA_SECTION_ID}`, label: betaLabel },
    'pre-order': { ...DEFAULT_CTA, label: 'Pre-order' },
    launched: { ...DEFAULT_CTA, ...options.cta },
    normal: { ...DEFAULT_CTA, ...options.cta },
  }[phase];

  const site: Site = {
    app: { appStoreUrl: app.appStoreUrl ?? null, platforms: app.platforms },
    beta: beta
      ? {
          isTestFlight,
          joinUrl: beta.joinUrl,
          label: betaLabel,
          shortLink: isTestFlight ? TESTFLIGHT_LINK : JOIN_BETA_LINK,
        }
      : null,
    cta: { ...cta, ...phaseCta },
    description: options.description,
    domain: url.host,
    email: options.email,
    footerLinks: listed(options.footerLinks),
    isBeta,
    isDateBased: baseOptions.phase === 'date-based',
    name: options.name,
    nav: listed(options.nav),
    newsletter:
      options.newsletter === false
        ? null
        : {
            signupUrl: options.newsletter?.signupUrl ?? NEWSLETTER_URL,
            tag: options.newsletter?.tag ?? url.host,
          },
    phase,
    phaseDates,
    prices: options.prices ?? {},
    shareImage: options.shareImage ?? { height: 630, url: '/opengraph-image.png', width: 1200 },
    socialDescription: options.socialDescription ?? options.description,
    tagline: options.tagline,
    unlisted,
    upcomingPhases: upcoming,
    url: options.url,
  };
  siteOptions.set(site, baseOptions);
  return site;
};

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
