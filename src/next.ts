import { existsSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import createMDX from '@next/mdx';
import type { NextConfig } from 'next';
import { PHASE_DEVELOPMENT_SERVER } from 'next/constants.js';

import { DEV_TOOLS_PATH } from './dev-tools/api.ts';
import { devToolsSite, startDevTools } from './dev-tools/server.ts';
import { combineRedirects, parseRedirects } from './redirects.ts';
import { type Site, siteRedirects } from './site.ts';

// Turbopack needs loader options that can be written as JSON, so plugins are named by their path
// rather than imported. A full path also works with package managers that don't hoist, like pnpm.
const resolve = (specifier: string) => fileURLToPath(import.meta.resolve(specifier));

const packageFile = (path: string) => fileURLToPath(new URL(path, import.meta.url));

// Next.js reads a source as a pattern, where Cloudflare only gives `*` and `:name` a meaning.
const toPattern = (source: string) =>
  source
    .replace(/\?.*$/, '')
    .replace(/[\\(){}+]/g, '\\$&')
    .replace('*', ':splat(.*)');

// It reads the destination as one too. Encoded, these characters are only themselves. `:splat` and
// the names in the source keep their meaning.
const toDestination = (destination: string, source: string) => {
  const names = new Set(['splat', ...[...source.matchAll(/:(\w+)/g)].map(([, name]) => name)]);
  const [, origin = '', path = ''] = /^(https?:\/\/[^/?#]+)?(.*)$/.exec(destination) ?? [];
  return (
    origin +
    path.replace(/:(\w+)|[():*{}+]/g, (match, name) =>
      name && names.has(name)
        ? match
        : match.replace(/[():*{}+]/g, (character) => `%${character.charCodeAt(0).toString(16)}`),
    )
  );
};

// `next dev` doesn't read `_redirects`, so hand it the rules.
const devRedirects = (site: Site) => {
  const file = join(process.cwd(), 'public', '_redirects');
  const own = existsSync(file) ? readFileSync(file, 'utf8') : '';
  return parseRedirects(combineRedirects(own, siteRedirects(site)))
    .filter(({ status }) => status !== 200)
    .map(({ destination, source, status }) => ({
      destination: toDestination(destination, source),
      source: toPattern(source),
      statusCode: status as 301 | 302 | 303 | 307 | 308,
    }));
};

// Sends the dev tools panel's requests to the dev server's side of it, before the site's rewrites.
const devRewrites =
  (port: Promise<number>, own: NextConfig['rewrites']): NonNullable<NextConfig['rewrites']> =>
  async () => {
    const rewrites = (await own?.()) ?? [];
    const {
      afterFiles = [],
      beforeFiles = [],
      fallback = [],
    } = Array.isArray(rewrites) ? { afterFiles: rewrites } : rewrites;
    const devTools = { destination: `http://127.0.0.1:${await port}/`, source: DEV_TOOLS_PATH };
    return { afterFiles, beforeFiles: [devTools, ...beforeFiles], fallback };
  };

/**
 * The Next.js configuration every site shares: a static export, MDX pages, and images resized at
 * build time. Anything in `config` is added on top.
 */
export const withAppSite =
  (configured: Site, config: NextConfig = {}) =>
  (phase: string): NextConfig => {
    const isDevelopment = phase === PHASE_DEVELOPMENT_SERVER;
    // `next dev` shows the site in the phase the dev tools switched it to, if they have.
    const root = process.cwd();
    const site = isDevelopment ? devToolsSite(configured, root) : configured;
    const devTools = isDevelopment ? startDevTools({ configured, root, site }) : undefined;

    const withMDX = createMDX({
      options: {
        remarkPlugins: [
          resolve('remark-frontmatter'),
          resolve('remark-gfm'),
          [packageFile('./mdx/plugin.js'), { drafts: isDevelopment, site }],
        ],
      },
    });

    return withMDX({
      reactStrictMode: true,
      // Static export to ./out, which is uploaded to Cloudflare as static assets. It's off for
      // `next dev`: with it on, the dev server answers unknown URLs with a 500, not the 404 page.
      ...(isDevelopment
        ? { redirects: async () => devRedirects(site) }
        : { output: 'export' as const }),
      ...config,
      ...(devTools && { rewrites: devRewrites(devTools, config.rewrites) }),
      // Settings for next-image-export-optimizer, which `app-site build` runs after `next build`.
      env: {
        nextImageExportOptimizer_exportFolderName: 'generated-images',
        nextImageExportOptimizer_exportFolderPath: 'out',
        nextImageExportOptimizer_generateAndUseBlurImages: 'true',
        nextImageExportOptimizer_imageFolderPath: 'public/images',
        nextImageExportOptimizer_quality: '75',
        nextImageExportOptimizer_remoteImageCacheTTL: '31536000',
        nextImageExportOptimizer_storePicturesInWEBP: 'true',
        ...config.env,
        // Fixes the phase for the whole build, so that a date can't change it partway through, or
        // in a visitor's browser.
        SITE_PHASE: site.phase,
      },
      experimental: {
        // Only offer agent-driven upgrades that fix published security problems.
        agentUpgrade: 'security',
        ...config.experimental,
      },
      images: {
        deviceSizes: [640, 750, 828, 1080, 1200, 1920, 2048, 3840],
        imageSizes: [16, 32, 48, 64, 96, 128, 256, 384],
        loader: 'custom',
        loaderFile: relative(process.cwd(), packageFile('./image-loader.js')),
        ...config.images,
      },
      transpilePackages: ['next-image-export-optimizer', ...(config.transpilePackages ?? [])],
    });
  };
