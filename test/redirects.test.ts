import { describe, expect, it } from 'vitest';

import { checkRedirects, combineRedirects } from '../src/redirects.ts';

const problems = (text: string, pages: string[] = []) =>
  checkRedirects(text, (path) => pages.includes(path), pages).map(
    ({ line, message }) => `${line}: ${message}`,
  );

describe('checkRedirects', () => {
  it('accepts good rules', () => {
    expect(
      problems(
        `# A comment

/old /new 301
/download https://apps.apple.com/app/id1?ct=a&mt=8
/blog/* https://example.com/:splat 302
/about /index 200`,
        ['/about', '/new'],
      ),
    ).toEqual([]);
  });

  it('accepts rules that lead to each other, but end', () => {
    expect(
      problems(
        `/a /b
/b /c/d
/c/* /e/:splat
/:x/f/* /g/:x/:splat
/h/* /h.html 200
/i //i.example`,
        ['/help'],
      ),
    ).toEqual([]);
  });

  it.each([
    ['https://www.example.com/* /:splat', /must be a path/],
    ['/a', /no destination/],
    ['/a example.com', /must be a path or a full URL/],
    ['/a /b 404', /isn't one of/],
    ['/a /b 301 extra', /after the status/],
    ['/help/ /b', /there's a page there/],
    ['/a /b\n/a /c', /2: redirects \/a again/],
    [`/a /${'b'.repeat(1000)}`, /longer than 1000/],
    ['/he* /b', /covers pages that nobody could reach: \/help\./],
    ['/:page /b/c', /covers pages that nobody could reach: \/help\./],
    ['/a /a?b=1', /in a loop: \/a → \/a\./],
    ['/a /b\n/b /a', /1: .*loop: \/a → \/b → \/a\.\n2: .*loop: \/b → \/a → \/b\./],
    ['/a/* /a/b/:splat', /in a loop: \/a\/x → \/a\/b\/x → .* → …/],
  ])('rejects %s', (text, message) => {
    expect(problems(text, ['/help']).join('\n')).toMatch(message);
  });
});

describe('combineRedirects', () => {
  const generated = [
    { destination: 'https://store.example', source: '/download', status: 302 },
    { destination: 'https://beta.example', source: '/testflight', status: 302 },
  ];

  it('adds the rules the site doesn’t have', () => {
    expect(combineRedirects('/download /elsewhere\n', generated)).toBe(
      '/download /elsewhere\n\n# From the site’s configuration.\n/testflight https://beta.example 302\n',
    );
  });

  it('works without any of the site’s own', () => {
    expect(combineRedirects('', generated)).toMatch(
      /^# From the site’s configuration\.\n\/download/,
    );
  });
});
