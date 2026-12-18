import { statSync, utimesSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';

import type { DevToolsState } from '../src/dev-tools/api.ts';
import { devToolsSite, startDevTools } from '../src/dev-tools/server.ts';
import { defineSite, sitePhaseAs } from '../src/site.ts';
import { makeFolder, options } from './helpers.ts';

describe('sitePhaseAs', () => {
  it('makes the site again for another phase', () => {
    const site = defineSite({ ...options, phase: 'beta' });
    const launched = sitePhaseAs(site, 'launched');
    expect(launched.phase).toBe('launched');
    expect(launched.isBeta).toBe(false);
    expect(sitePhaseAs(launched, 'beta').cta.href).toBe('/#beta');
  });

  it('says why a site can’t be in a phase', () => {
    const site = defineSite({ ...options, app: { platforms: ['iOS'] }, phase: 'beta' });
    expect(() => sitePhaseAs(site, 'normal')).toThrow('needs `app.appStoreUrl`');
  });

  it('only works with a site from defineSite()', () => {
    const site = defineSite(options);
    expect(() => sitePhaseAs({ ...site }, 'beta')).toThrow('`defineSite()` made');
  });
});

describe('the dev tools', () => {
  vi.spyOn(console, 'log').mockImplementation(() => {});

  const root = makeFolder({ 'next.config.ts': 'export default {};' });
  const configured = defineSite({ ...options, app: { platforms: ['iOS'] }, phase: 'beta' });
  const ported = startDevTools({ configured, root, site: configured });

  const api = async (init?: RequestInit) => {
    const response = await fetch(`http://127.0.0.1:${await ported}/`, init);
    return { body: await response.json(), status: response.status };
  };
  const post = (body: string) =>
    api({ body, headers: { 'content-type': 'application/json' }, method: 'POST' });

  it('says which phases the site can be shown in', async () => {
    const { body } = await api();
    const state = body as DevToolsState;
    expect(state.phase).toBe('beta');
    expect(state.configured).toBe('beta');
    expect(state.phases[0]).toEqual({ phase: 'beta' });
    expect(state.phases[3]?.problem).toMatch('needs `app.appStoreUrl`');
  });

  it('won’t switch to a phase the site can’t be in', async () => {
    expect(await post('{"phase":"normal"}')).toMatchObject({ status: 400 });
    expect(await post('{"phase":"gold"}')).toMatchObject({ status: 400 });
    expect(await api({ body: '{"phase":"beta"}', method: 'POST' })).toMatchObject({ status: 405 });
  });

  it('saves the phase and restarts the dev server, which starts in it', async () => {
    const withStore = defineSite({ ...options, phase: 'beta' });
    startDevTools({ configured: withStore, root, site: withStore });
    const config = join(root, 'next.config.ts');
    utimesSync(config, new Date(0), new Date(0));

    expect(await post('{"phase":"launched"}')).toEqual({
      body: { restarting: true },
      status: 200,
    });
    await vi.waitFor(() => expect(statSync(config).mtimeMs).toBeGreaterThan(0));
    expect(devToolsSite(withStore, root).phase).toBe('launched');

    // Going back to the configured phase forgets the saved one.
    const launched = sitePhaseAs(withStore, 'launched');
    startDevTools({ configured: withStore, root, site: launched });
    expect(await post('{"phase":null}')).toMatchObject({ body: { restarting: true } });
    expect(devToolsSite(withStore, root)).toBe(withStore);
  });

  it('goes back to the configured phase if the saved one stops working', async () => {
    const withStore = defineSite({ ...options, phase: 'beta' });
    startDevTools({ configured: withStore, root, site: withStore });
    await post('{"phase":"normal"}');
    expect(devToolsSite(configured, root)).toBe(configured);
    expect(devToolsSite(withStore, root)).toBe(withStore);
  });
});
