import { describe, expect, it } from 'vitest';

import { completeMetadata, pageMetadata, rootMetadata } from '../src/server/metadata.ts';
import { site } from './helpers.ts';

const complete = (own: Parameters<typeof completeMetadata>[1], isUnlisted = false) =>
  completeMetadata(site, own, { isUnlisted, path: '/press' });

describe('a TSX page’s metadata', () => {
  it('gets a canonical URL and a link preview from its title and description', () => {
    expect(complete({ description: 'For writers.', title: 'Press' })).toMatchObject({
      alternates: { canonical: '/press' },
      openGraph: { description: 'For writers.', title: 'Press · Sundial', url: '/press' },
      twitter: { card: 'summary_large_image', title: 'Press · Sundial' },
    });
  });

  it('can change the image in its link preview, and keeps the rest', () => {
    expect(complete({ openGraph: { images: ['/press.png'] }, title: 'Press' })).toMatchObject({
      openGraph: { images: ['/press.png'], siteName: 'Sundial', title: 'Press · Sundial' },
      twitter: { images: ['/press.png'], title: 'Press · Sundial' },
    });
  });

  it('keeps its canonical URL beside other addresses, and says the same everywhere', () => {
    const types = { 'application/rss+xml': '/feed.xml' };
    expect(
      complete({ alternates: { types }, openGraph: { title: 'Press kit' }, title: 'Press' }),
    ).toMatchObject({
      alternates: { canonical: '/press', types },
      openGraph: { title: 'Press kit' },
      twitter: { title: 'Press kit' },
    });
  });

  it('can’t undo being unlisted', () => {
    expect(complete({ robots: { follow: false } }, true).robots).toEqual({
      follow: false,
      index: false,
    });
    expect(complete({ robots: 'nofollow' }, true).robots).toBe('noindex, nofollow');
    expect(complete({ robots: 'nofollow' }).robots).toBe('nofollow');
  });
});

it('titles the home page with the tagline, and other pages with the name', () => {
  expect(rootMetadata(site).title).toEqual({
    default: 'Sundial · Know when the light is good',
    template: '%s · Sundial',
  });
  expect(pageMetadata(site, { path: '/a', title: 'A' }).openGraph?.title).toBe('A · Sundial');
});
