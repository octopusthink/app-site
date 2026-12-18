import { afterEach, describe, expect, it, vi } from 'vitest';

import { otherApps } from '../src/apps.ts';
import { defineSite, isUnlisted, siteRedirects } from '../src/site.ts';
import { options } from './helpers.ts';

describe('the main button', () => {
  it('leads to the App Store once the app is out', () => {
    const site = defineSite({ ...options, cta: { label: 'Free download' } });
    expect(site.isBeta).toBe(false);
    expect(site.cta).toEqual({ href: '/download-on-the-app-store', label: 'Free download' });
  });

  it('leads to the beta section during the beta, whatever the later one is', () => {
    const site = defineSite({ ...options, cta: { href: '/buy', label: 'Buy' }, phase: 'beta' });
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
    const labels = (phase: 'beta' | 'normal') =>
      defineSite({ ...launching, phase }).nav.map(({ label }) => label);
    expect(labels('beta')).toEqual(['Helpful', 'Elsewhere']);
    expect(labels('normal')).toEqual(['Help', 'FAQ', 'Helpful', 'Elsewhere']);
  });

  it('can be unlisted in every phase', () => {
    expect(isUnlisted(defineSite({ ...launching, phase: 'normal' }), '/press')).toBe(true);
  });

  it('only covers the home page itself when that’s unlisted', () => {
    expect(isUnlisted({ unlisted: ['/'] }, '/')).toBe(true);
    expect(isUnlisted({ unlisted: ['/'] }, '/help')).toBe(false);
  });
});

describe('phases', () => {
  const dated = {
    ...options,
    phase: 'date-based' as const,
    phases: {
      launched: { startsAt: '2026-12-28T09:00:00Z' },
      normal: { description: 'Full price.', startsAt: '2027-01-11T12:00:00.000+01:00' },
      'pre-order': { cta: { label: 'Pre-order now' }, startsAt: '2026-12-01' },
    },
  };
  const on = (date: string, change = {}) => {
    vi.setSystemTime(date);
    return defineSite({ ...dated, ...change });
  };

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it.each([
    ['2026-11-30T23:59:59Z', 'beta', ['pre-order', 'launched', 'normal']],
    ['2026-12-01T00:00:00Z', 'pre-order', ['launched', 'normal']],
    ['2026-12-28T08:59:59Z', 'pre-order', ['launched', 'normal']],
    ['2026-12-28T09:00:00Z', 'launched', ['normal']],
    ['2027-01-11T10:59:59Z', 'launched', ['normal']],
    ['2027-01-11T11:00:00Z', 'normal', []],
  ])('go by the date of the build: %s is %s', (date, phase, upcomingPhases) => {
    expect(on(date)).toMatchObject({ isBeta: phase === 'beta', phase, upcomingPhases });
  });

  it('can be skipped, by leaving out their dates', () => {
    const phases = { launched: dated.phases.launched };
    expect(on('2026-12-27', { phases }).phase).toBe('beta');
    expect(on('2028-01-01', { phases }).phase).toBe('launched');
  });

  it('ignore the dates when the phase is set by hand', () => {
    expect(on('2030-01-01', { phase: 'pre-order' })).toMatchObject({
      phase: 'pre-order',
      upcomingPhases: [],
    });
  });

  it('can be set by the environment, over the configuration', () => {
    vi.stubEnv('SITE_PHASE', 'launched');
    expect(on('2026-01-01').phase).toBe('launched');
    vi.stubEnv('SITE_PHASE', '');
    expect(on('2026-01-01').phase).toBe('beta');
    vi.stubEnv('SITE_PHASE', 'live');
    expect(() => on('2026-01-01')).toThrow(/environment variable SITE_PHASE must be one of/);
  });

  it('have their own button and settings', () => {
    const cta = { label: 'Free download' };
    const preOrder = defineSite({ ...options, cta, phase: 'pre-order' });
    expect(preOrder.cta).toEqual({ href: '/download-on-the-app-store', label: 'Pre-order' });
    expect(on('2026-12-02', { cta }).cta.label).toBe('Pre-order now');
    expect(on('2026-12-29', { cta })).toMatchObject({ cta, description: options.description });
    expect(on('2027-02-01').description).toBe('Full price.');
  });

  it.each([
    ['without any', undefined, /needs the dates/],
    ['without a time zone', { launched: { startsAt: '2026-12-28T09:00' } }, /with a time zone/],
    ['that don’t exist', { launched: { startsAt: '2026-02-31' } }, /must be a date/],
    [
      'that are out of order',
      { launched: { startsAt: '2026-12-28' }, normal: { startsAt: '2026-12-28' } },
      /"normal" phase has to start after the "launched" phase/,
    ],
  ])('can’t have dates %s', (_, phases, message) => {
    expect(() => on('2026-01-01', { phases })).toThrow(message);
  });

  it('need an App Store page before the first one that uses it', () => {
    expect(() => on('2026-01-01', { app: { platforms: ['iOS'] } })).toThrow(
      /"pre-order" phase needs `app.appStoreUrl`/,
    );
  });
});

describe('mistakes', () => {
  it.each([
    ['a URL with a slash at the end', { url: 'https://sundial.example/' }, /`url` must be just/],
    ['a URL without a scheme', { url: 'sundial.example' }, /must be a full URL/],
    ['a beta without a link to join', { beta: undefined, phase: 'beta' as const }, /beta.joinUrl/],
    ['a launched app without a store', { app: { platforms: ['iOS'] as const } }, /appStoreUrl/],
    [
      'a store URL with a space in it',
      { app: { appStoreUrl: 'https://apps.apple.com/my app', platforms: ['iOS'] as const } },
      /appStoreUrl` must be a web address without any spaces/,
    ],
    [
      'a beta that isn’t on the web',
      { beta: { joinUrl: 'javascript:alert(1)' } },
      /joinUrl` must be a web address/,
    ],
    ['a phase that doesn’t exist', { phase: 'live' as 'beta' }, /`phase` must be one of "beta"/],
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
