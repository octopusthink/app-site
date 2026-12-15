import { describe, expect, it } from 'vitest';

import { otherApps } from '../src/apps.ts';
import { defineSite, isUnlisted, siteRedirects } from '../src/site.ts';
import { options } from './helpers.ts';

describe('the main button', () => {
  it('leads to the App Store in normal mode', () => {
    const site = defineSite({ ...options, cta: { label: 'Free download' } });
    expect(site.isBeta).toBe(false);
    expect(site.cta).toEqual({ href: '/download-on-the-app-store', label: 'Free download' });
  });

  it('leads to the beta section in beta mode, whatever the normal one is', () => {
    const site = defineSite({ ...options, cta: { href: '/buy', label: 'Buy' }, mode: 'beta' });
    expect(site.isBeta).toBe(true);
    expect(site.cta).toEqual({ href: '/#beta', label: 'Get beta access' });
  });
});

describe('unlisted pages', () => {
  const launching = {
    ...options,
    beta: { ...options.beta, joinUrl: 'https://testflight.apple.com/join/A', unlisted: ['/help'] },
    nav: [
      { href: '/help', label: 'Help' },
      { href: '/help/faq#top', label: 'FAQ' },
      { href: '/helpful', label: 'Helpful' },
      { href: 'https://example.com/help', label: 'Elsewhere' },
    ],
    unlisted: ['/press'],
  };

  it('are left out of navigation, with the pages below them, until the app launches', () => {
    const labels = (mode: 'beta' | 'normal') =>
      defineSite({ ...launching, mode }).nav.map(({ label }) => label);
    expect(labels('beta')).toEqual(['Helpful', 'Elsewhere']);
    expect(labels('normal')).toEqual(['Help', 'FAQ', 'Helpful', 'Elsewhere']);
  });

  it('can be unlisted in both modes', () => {
    expect(isUnlisted(defineSite({ ...launching, mode: 'normal' }), '/press')).toBe(true);
  });

  it('only covers the home page itself when that’s unlisted', () => {
    expect(isUnlisted({ unlisted: ['/'] }, '/')).toBe(true);
    expect(isUnlisted({ unlisted: ['/'] }, '/help')).toBe(false);
  });
});

describe('mistakes', () => {
  it.each([
    ['a URL with a slash at the end', { url: 'https://sundial.example/' }, /`url` must be just/],
    ['a URL without a scheme', { url: 'sundial.example' }, /must be a full URL/],
    ['beta mode without a beta', { beta: undefined, mode: 'beta' as const }, /beta.joinUrl/],
    ['normal mode without a store', { app: { platforms: ['iOS'] as const } }, /appStoreUrl/],
    ['a mode that doesn’t exist', { mode: 'live' as 'beta' }, /"beta" or "normal"/],
    ['an unlisted page that isn’t a path', { unlisted: ['press'] }, /paths like/],
  ])('stops at %s', (_, change, message) => {
    expect(() => defineSite({ ...options, ...change })).toThrow(message);
  });
});

describe('siteRedirects', () => {
  it('makes short links to the App Store and TestFlight', () => {
    expect(siteRedirects(defineSite(options)).map(({ source }) => source)).toEqual([
      '/download-on-the-app-store',
      '/download',
      '/testflight',
    ]);
  });

  it('has another name for a beta that isn’t on TestFlight', () => {
    const beta = { joinUrl: 'https://sundial.example/downloads/beta.zip' };
    expect(siteRedirects(defineSite({ ...options, beta })).at(-1)?.source).toBe('/join-beta');
  });
});

it('links to every app but its own', () => {
  const names = otherApps({ url: 'https://tortoise.run' }).map(({ name }) => name);
  expect(names).toContain('Mic Drop');
  expect(names).not.toContain('Tortoise Forecast');
});
