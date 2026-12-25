/**
 * Works out which version of a page suits a visitor. A page's own HTML runs these before React
 * loads, from their source code, so each function can only use its arguments and what browsers have.
 */

/**
 * The cookie that says a visitor has had their one chance to be redirected. It's only ever `true`: it
 * doesn't say which locale they were sent to, or asked for. Only the URL says which one they're in.
 */
export const ATTEMPTED_COOKIE = 'app-site-locale-redirect-attempted';

/** The localised versions of a page, without the page itself. */
export type LocalizedVersion = { locale: string; path: string };

/**
 * The locale that suits a visitor best, or `null` if none is in a language they read.
 *
 * `preferences` are in the visitor's order. The first one with a language and script on offer
 * decides the language, so `fr-CA` before `en` leads to `fr` rather than to `en`. Between regions of
 * that language, the best is one the visitor names themselves, then one for no region in particular,
 * then the first of `locales`.
 */
export const preferredLocale = (
  preferences: readonly string[],
  locales: readonly string[],
): string | null => {
  const read = (tags: readonly string[]) =>
    tags.flatMap((tag) => {
      try {
        const locale = new Intl.Locale(tag);
        // Fills in what a locale leaves out: `zh-TW` is written in `Hant`, and `en` is from `US`.
        const { language, region, script } = locale.maximize();
        return [
          {
            hasRegion: Boolean(locale.region),
            name: locale.baseName,
            region,
            tag,
            writing: `${language}-${script}`,
          },
        ];
      } catch {
        return [];
      }
    });

  const wanted = read(preferences);
  const offered = read(locales);
  for (const { writing } of wanted) {
    const readable = offered.filter((locale) => locale.writing === writing);
    if (readable.length > 0) {
      for (const preference of wanted.filter((locale) => locale.writing === writing)) {
        const match =
          readable.find(({ name }) => name === preference.name) ??
          readable.find(({ region }) => region === preference.region);
        if (match) {
          return match.tag;
        }
      }
      return (readable.find(({ hasRegion }) => !hasRegion) ?? readable[0])?.tag ?? null;
    }
  }
  return null;
};

/**
 * Where to send a visitor who's come to a page with localised versions, or `null` to leave them there.
 *
 * Each visitor gets one attempt, and it counts even if they're already in the right place. It's
 * recorded before it's made. Where the cookie can't be kept there's no redirect, because the next page
 * would have no way to tell that there had been one.
 */
export const attemptRedirect = (
  choose: typeof preferredLocale,
  versions: readonly LocalizedVersion[],
  cookie: string,
): string | null => {
  const hasAttempted = () => document.cookie.split('; ').includes(`${cookie}=true`);
  try {
    if (hasAttempted()) {
      return null;
    }
    // 400 days is the longest that browsers keep a cookie.
    // biome-ignore lint/suspicious/noDocumentCookie: The Cookie Store API is asynchronous, so the page would be drawn before it answered.
    document.cookie = `${cookie}=true; path=/; max-age=34560000; samesite=lax${location.protocol === 'https:' ? '; secure' : ''}`;
    if (!hasAttempted()) {
      return null;
    }
  } catch {
    // Some browsers throw an error where cookies are blocked.
    return null;
  }

  const html = document.documentElement;
  // `<html>` keeps the site's language here while it has a localised version's.
  const siteLocale = html.getAttribute('data-site-lang') || html.lang;
  if (!siteLocale) {
    return null;
  }
  const locale = choose(
    navigator.languages ?? [navigator.language],
    [siteLocale].concat(versions.map((version) => version.locale)),
  );
  const path =
    locale === siteLocale ? null : versions.find((version) => version.locale === locale)?.path;
  return path ? path + location.search + location.hash : null;
};

/** A script that makes the attempt as a page loads, before it's drawn. */
export const redirectScript = (versions: readonly LocalizedVersion[]): string => {
  const data = [versions, ATTEMPTED_COOKIE]
    .map((value) => JSON.stringify(value).replace(/</g, '\\u003c'))
    .join(',');
  return `(()=>{const p=(${attemptRedirect})(${preferredLocale},${data});if(p)location.replace(p)})()`;
};
