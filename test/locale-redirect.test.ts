import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';

import { SITE_LANG_ATTRIBUTE } from '../src/html-lang.ts';
import { ATTEMPTED_COOKIE, preferredLocale, redirectScript } from '../src/locale-redirect.ts';

describe('the locale that suits a visitor', () => {
  it.each([
    // The order of their languages comes first, whatever the region.
    [['fr', 'en'], ['en', 'fr'], 'fr'],
    [['en', 'fr'], ['en', 'fr'], 'en'],
    [['fr-CA', 'en'], ['en', 'fr'], 'fr'],
    [['fr-CA', 'en'], ['en', 'fr-FR'], 'fr-FR'],
    [['ja', 'de', 'en'], ['en', 'de'], 'de'],
    // Then the closest region.
    [['en-GB', 'en'], ['en', 'en-GB'], 'en-GB'],
    [['en-US', 'en-GB'], ['en', 'en-GB'], 'en'],
    [['en-CA', 'en-GB', 'en'], ['en', 'en-GB'], 'en-GB'],
    [['en-AU', 'en'], ['en', 'en-GB'], 'en'],
    [['pt'], ['en', 'pt-PT', 'pt-BR'], 'pt-BR'],
    [['de-AT'], ['en', 'de-CH', 'de'], 'de'],
    // A script that they can read.
    [['zh-TW', 'en'], ['en', 'zh-Hans', 'zh-Hant'], 'zh-Hant'],
    [['zh-HK', 'en'], ['en', 'zh-Hans'], 'en'],
    // Nothing to go on.
    [['ja'], ['en', 'fr'], null],
    [[], ['en', 'fr'], null],
    [['*', 'not a locale', 'fr'], ['en', 'fr'], 'fr'],
  ])('is right for %j, from %j', (preferences, locales, expected) => {
    expect(preferredLocale(preferences, locales)).toBe(expected);
  });
});

describe('the script that redirects visitors', () => {
  // A browser's cookies: `document.cookie` adds one when it's set, and lists them all when it's read.
  const makeBrowser = ({ cookies = [] as string[], keepsCookies = true } = {}) => {
    const written: string[] = [];
    return {
      cookies,
      document: {
        get cookie() {
          return cookies.join('; ');
        },
        set cookie(value: string) {
          written.push(value);
          if (keepsCookies) {
            cookies.push(value.split(';')[0] as string);
          }
        },
      },
      written,
    };
  };

  const VERSIONS = [
    { locale: 'en-GB', path: '/en-GB/press' },
    { locale: 'fr', path: '/fr/press' },
  ];

  const visit = ({
    attributes = {},
    document = makeBrowser().document,
    lang = 'en',
    languages = ['fr-FR', 'en'],
    protocol = 'https:',
    versions = VERSIONS,
  }: {
    attributes?: Record<string, string>;
    document?: { cookie: string };
    lang?: string;
    languages?: string[];
    protocol?: string;
    versions?: typeof VERSIONS;
  } = {}) => {
    const visited: string[] = [];
    Object.assign(document, {
      documentElement: { getAttribute: (name: string) => attributes[name] ?? null, lang },
    });
    runInNewContext(redirectScript(versions), {
      document,
      location: {
        hash: '#icons',
        protocol,
        replace: (path: string) => visited.push(path),
        search: '?from=app',
      },
      navigator: { languages },
    });
    return visited;
  };

  it('keeps the rest of the URL', () => {
    expect(visit()).toEqual(['/fr/press?from=app#icons']);
  });

  it('only redirects them once', () => {
    const { document } = makeBrowser();
    expect(visit({ document })).toHaveLength(1);
    expect(visit({ document })).toEqual([]);
  });

  it('counts a first visit that doesn’t need a redirect, or is to a localised version', () => {
    for (const first of [{ languages: ['en-US', 'fr'] }, { languages: ['ja'] }, { versions: [] }]) {
      const { cookies, document } = makeBrowser();
      expect(visit({ document, ...first })).toEqual([]);
      expect(cookies).toEqual([`${ATTEMPTED_COOKIE}=true`]);
      expect(visit({ document })).toEqual([]);
    }
  });

  it('never redirects them if the cookie can’t be kept', () => {
    const { document, written } = makeBrowser({ keepsCookies: false });
    expect(visit({ document })).toEqual([]);
    expect(written).toHaveLength(1);

    const blocked = {
      get cookie(): string {
        throw new Error('Denied');
      },
      set cookie(_: string) {
        throw new Error('Denied');
      },
    };
    expect(visit({ document: blocked })).toEqual([]);
  });

  it('stores nothing about their language', () => {
    const { document, written } = makeBrowser();
    visit({ document });
    expect(written).toEqual([
      `${ATTEMPTED_COOKIE}=true; path=/; max-age=34560000; samesite=lax; secure`,
    ]);
    const local = makeBrowser();
    visit({ document: local.document, protocol: 'http:' });
    expect(local.written[0]).not.toContain('secure');
  });

  it('isn’t confused by the site’s other cookies', () => {
    const { document } = makeBrowser({ cookies: ['theme=dark', `not-${ATTEMPTED_COOKIE}=true`] });
    expect(visit({ document })).toHaveLength(1);
    expect(visit({ document })).toEqual([]);
  });

  it('goes by the site’s own language, and does nothing if it isn’t known', () => {
    expect(visit({ attributes: { [SITE_LANG_ATTRIBUTE]: 'fr' } })).toEqual([]);
    expect(visit({ lang: '' })).toEqual([]);
  });

  it('can’t be closed early by a path', () => {
    expect(redirectScript([{ locale: 'fr', path: '/fr/</script>' }])).not.toContain('</script>');
  });
});
