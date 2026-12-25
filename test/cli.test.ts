import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'jsonc-parser';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';

import { installAgentInstructions, updateInstructions } from '../src/cli/agents.ts';
import { setHtmlLang } from '../src/cli/build.ts';
import { findIssues } from '../src/cli/check.ts';
import { makeIcons, makePlaceholderIcon } from '../src/cli/icons.ts';
import { findBrokenLinks } from '../src/cli/links.ts';
import { createSite, fillTemplate, matchesWorkspaces } from '../src/cli/new.ts';
import { addWorkerConfig } from '../src/cli/worker.ts';
import { parseRedirects } from '../src/redirects.ts';
import { defineSite } from '../src/site.ts';
import { makeFolder, mdx, options, site } from './helpers.ts';

describe('agent instructions', () => {
  it('go above a site’s own, and replace only themselves', () => {
    const first = updateInstructions('# Our site\n\nMine.\n', 'Version 1');
    expect(first).toBe(
      '<!-- app-site:start -->\nVersion 1\n<!-- app-site:end -->\n\n# Our site\n\nMine.\n',
    );
    expect(updateInstructions(first, 'Version 2')).toBe(first.replace('Version 1', 'Version 2'));
  });

  it('are included by CLAUDE.md once, without losing what’s in it', () => {
    const root = makeFolder({ 'CLAUDE.md': '# Styling\n', 'src/lib/site.ts': '' });
    installAgentInstructions(root);
    installAgentInstructions(root);
    expect(readFileSync(join(root, 'CLAUDE.md'), 'utf8')).toBe('@AGENTS.md\n\n# Styling\n');
    expect(readFileSync(join(root, 'AGENTS.md'), 'utf8')).toMatch(/app-site:end -->\n$/);
  });

  it('leave a CLAUDE.md that links to AGENTS.md alone', () => {
    const root = makeFolder({ 'AGENTS.md': '# Ours\n', 'src/lib/site.ts': '' });
    symlinkSync('AGENTS.md', join(root, 'CLAUDE.md'));
    installAgentInstructions(root);
    expect(readFileSync(join(root, 'CLAUDE.md'), 'utf8')).not.toContain('@AGENTS.md');
  });

  it('aren’t added to a folder that isn’t a site', () => {
    expect(() => installAgentInstructions(makeFolder({}))).toThrow(/website's folder/);
  });
});

describe('check', () => {
  const issuesIn = (files: Record<string, string>, config = site) =>
    findIssues(
      config,
      makeFolder({
        'content/index.tsx': '',
        'public/opengraph-image.png': '',
        'src/mdx-components.tsx': '',
        ...files,
      }),
    ).map(({ file, line, message }) => `${file}:${line ?? ''} ${message}`);

  it('follows links to pages, sections, files, routes and redirects', () => {
    expect(
      issuesIn({
        'content/a.mdx': mdx(
          '',
          `[Page](/b) [Section](/b#the-end) [Here](#here) [Query](/b?x=1) [File](/files/a.pdf)
[Route](/llms.txt) [Sitemap](/sitemap.xml) [Store](/download) [Old](/old/thing) [Out](https://x.example/nope)

## Here`,
        ),
        'content/b.mdx': mdx('', '## The end\n\n[Post](/blog/hello) [50%](/50%-off)'),
        'public/_redirects': '/old/* /b 301\n/50%-off /b#the-end\n/all/* /new/:splat',
        'public/files/a.pdf': '',
        'src/app/(marketing)/blog/[slug]/page.tsx': '',
        'src/app/[[...slug]]/page.tsx': '',
        'src/app/llms.txt/route.ts': '',
      }),
    ).toEqual([]);
  });

  it('finds the ones that lead nowhere, and their lines', () => {
    expect(
      issuesIn({
        'content/a.mdx': mdx(
          '',
          'Fine.\n\n[Page](/nope)\n\n<a href="/gone">x</a> [Section](/b#nope)',
        ),
        'content/b.mdx': mdx('', '![Missing](/images/a.png)'),
      }),
    ).toEqual([
      "content/a.mdx:8 links to /nope, but there's nothing there.",
      "content/a.mdx:10 links to /gone, but there's nothing there.",
      'content/a.mdx:10 links to /b#nope, but that page has no section with that name.',
      "content/b.mdx:6 shows /images/a.png, but there's no such file in ./public.",
    ]);
  });

  it('checks the navigation, and redirects from a page’s own URL', () => {
    const config = defineSite({ ...options, nav: [{ href: '/pricing', label: 'Pricing' }] });
    expect(issuesIn({ 'content/a.mdx': mdx(), 'public/_redirects': '/a /' }, config)).toEqual([
      "public/_redirects:1 redirects /a, but there's a page there, which nobody could reach.",
      "src/lib/site.ts: (“Pricing”) links to /pricing, but there's nothing there.",
    ]);
  });
});

describe('check, for pages that a redirect hides', () => {
  const issuesIn = (redirects: string) =>
    findIssues(
      site,
      makeFolder({
        'content/download.mdx': mdx(),
        'content/help/a.mdx': mdx(),
        'public/_redirects': redirects,
        'public/opengraph-image.png': '',
        'src/mdx-components.tsx': '',
      }),
    ).map(({ file, message }) => `${file} ${message}`);

  it('finds ones at the short links the build adds', () => {
    expect(issuesIn('')).toEqual([
      "content/download.mdx can't be reached, because the build redirects /download to https://apps.apple.com/app/id123. Give the page another URL.",
    ]);
  });

  it('finds ones that the site’s own redirects cover, once each', () => {
    expect(issuesIn('/download https://x.example\n/help/* https://x.example/:splat')).toEqual([
      "public/_redirects redirects /download, but there's a page there, which nobody could reach.",
      'public/_redirects redirects /help/*, which covers pages that nobody could reach: /help/a.',
    ]);
  });
});

describe('check, for things that are easy to miss', () => {
  const messages = (files: Record<string, string>) =>
    findIssues(site, makeFolder(files)).map(
      ({ file, line, message }) => `${file}:${line ?? ''} ${message}`,
    );

  it('trusts links to a Worker, and to sections that a component might draw', () => {
    expect(
      messages({
        'content/a.mdx': mdx('', '[Feed](/api/feed) [Prices](#prices) [Top](#top)\n\n<Prices />'),
        'content/café.mdx': mdx('', '[Here](/caf%C3%A9)'),
        'public/_redirects': '/status /api/status',
        'public/opengraph-image.png': '',
        'src/mdx-components.tsx': '',
        'wrangler.jsonc': '{ "main": "a.ts", "assets": { "run_worker_first": ["/api/*"] } }',
      }),
    ).toEqual([]);
  });

  it('finds a draft that would stop the build', () => {
    const draft = { 'content/a.mdx': mdx('published: false', 'Half <b>written') };
    expect(messages(draft)[0]).toMatch(/^content\/a\.mdx:6 isn't valid MDX/);
  });

  it('finds a missing MDX setup and share image', () => {
    expect(messages({ 'content/a.mdx': mdx() })).toEqual([
      expect.stringMatching(/^src\/mdx-components\.tsx: is missing/),
      expect.stringMatching(/opengraph-image\.png/),
    ]);
  });

  it('finds TODOs in TSX pages and their components, relative links, and lost redirects', () => {
    expect(
      messages({
        'content/_components/card.tsx': '\n// TODO: this',
        'content/a.mdx': mdx('', '[B](b)'),
        'public/_redirects': '/old /nwe',
        'public/opengraph-image.png': '',
        'src/mdx-components.tsx': '',
      }),
    ).toEqual([
      "public/_redirects:1 sends /old to /nwe, but there's nothing there.",
      'content/a.mdx:6 links to b. Start it with a "/", so that it leads to the same place from everywhere.',
      'content/_components/card.tsx:2 still has a TODO.',
    ]);
  });

  it('names the file and line of front matter that isn’t valid', () => {
    const root = { 'content/a.mdx': '---\ntitle: Muting: how to\n---\n\nHi.' };
    expect(messages(root)[0]).toMatch(/^content\/a\.mdx:2 has front matter that isn't valid YAML/);
  });
});

describe('findBrokenLinks', () => {
  const find = (files: Record<string, string>, redirects = '') =>
    findBrokenLinks({
      dynamicPaths: ['/api/*'],
      out: makeFolder(files),
      redirects: parseRedirects(redirects),
      siteUrl: 'https://sundial.example',
    });

  it('accepts what Cloudflare would serve', () => {
    expect(
      find(
        {
          '404.html': '<a href="/">Home</a>',
          'help.html': '<h2 id="top">Help</h2>',
          'help/a b.html': '',
          'images/a@2x.png': '',
          "What's new.zip": '',
          'index.html': `<a href="/help?q=1#top">1</a> <a href="/help/">2</a> <a href="/help/a%20b">3</a>
            <a href="https://elsewhere.example/nope">4</a> <a href="mailto:hi@sundial.example">5</a>
            <a href="#top">Top</a> <a href="/help#:~:text=Help">Text</a> <a href="/caf%C3%A9">Café</a>
            <a href="/What&#x27;s%20new.zip">New</a> <a href="/api/hello">6</a> <a href="/app?ct=1&amp;mt=8">7</a>
            <img srcset="/images/a%402x.png 1x, /images/a%402x.png 2x">
            <meta property="og:image" content="https://sundial.example/images/a@2x.png"/>
            <script>"<a href=\\"/not-a-link\\">"</script>`,
        },
        '/app https://apps.apple.com 302\n/caf%C3%A9 /help',
      ),
    ).toEqual([]);
  });

  it('finds links, sections, images and link previews that aren’t there', () => {
    const page = `<a href="/nope">1</a> <a href="/b#nope">2</a> <img src="/gone.png">
      <meta property="og:image" content="https://sundial.example/share.png"/>`;
    expect(find({ 'a.html': page, 'b.html': '<a href="/nope">1</a>' })).toEqual([
      { pages: ['/a', '/b'], url: '/nope' },
      { pages: ['/a'], url: '/b#nope' },
      { pages: ['/a'], url: '/gone.png' },
      { pages: ['/a'], url: '/share.png' },
    ]);
  });
});

it('makes a share image however long the name and tagline are, with any fonts', async () => {
  const root = makeFolder({ 'brand/.gitkeep': '' });
  await makePlaceholderIcon(join(root, 'brand/app-icon.png'), 'S', '#2f56c6');

  for (const [name, tagline] of [
    ['A Fairly Long Name for an App', 'So many words. '.repeat(15)],
    // One word that's too long for a line at any size, and far more text than there's room for.
    ['A'.repeat(200), 'Far too long. '.repeat(200)],
  ] as const) {
    await makeIcons(root, { ...site, name, tagline });
    const image = sharp(join(root, 'public/opengraph-image.png'));
    expect(await image.metadata()).toMatchObject({ height: 630, width: 1200 });
  }
});

describe('matchesWorkspaces', () => {
  it.each([
    [['apps/*'], true],
    [['./apps/*/'], true],
    [['apps/**'], true],
    [['**'], true],
    [['packages/*', 'apps/website'], true],
    [['{apps,packages}/*'], true],
    [['packages/*'], false],
    [['apps/*', '!apps/website'], false],
    [['*'], false],
  ])('%j', (patterns, expected) => {
    expect(matchesWorkspaces(patterns, 'apps/website')).toBe(expected);
  });
});

describe('new', () => {
  const answers = {
    betaUrl: 'https://testflight.apple.com/join/ABC',
    install: false,
    name: 'Sundial',
    phase: 'beta',
    url: 'sundial.example/',
  };

  it('fits in with a pnpm project: its package manager, Node version and Biome settings', async () => {
    const repo = makeFolder({
      '.nvmrc': '20',
      'biome.json': '{}',
      'package.json': '{"packageManager":"pnpm@10.0.0"}',
      'pnpm-workspace.yaml': '# Ours\npackages:\n  - ./apps/*\nallowBuilds:\n  esbuild: false\n',
    });
    execFileSync('git', ['init', '-q'], { cwd: repo });
    const root = join(repo, 'apps/website');
    await createSite({ ...answers, accent: '0a7d4f', directory: root });

    const read = (file: string) => readFileSync(join(root, file), 'utf8');
    const { packageManager, scripts } = JSON.parse(read('package.json'));
    expect(scripts.deploy).toBe('pnpm run build && wrangler deploy');
    expect(packageManager).toBeUndefined();
    expect(read('.nvmrc')).toBe('22\n');
    expect(JSON.parse(readFileSync(join(repo, 'biome.json'), 'utf8'))).toEqual({
      files: { includes: ['**', '!apps/website'] },
    });
    expect(read('src/app/globals.css')).toContain('--color-accent: #0a7d4f;');
    expect(read('src/lib/site.ts')).toContain('url: "https://sundial.example"');
    expect(existsSync(join(root, 'pnpm-workspace.yaml'))).toBe(false);
    expect(readFileSync(join(repo, 'pnpm-workspace.yaml'), 'utf8')).toBe(
      '# Ours\npackages:\n  - ./apps/*\nallowBuilds:\n  esbuild: false\n  workerd: true\n',
    );
  });

  it('leaves a project’s own files as they were written, apart from what it adds', async () => {
    const workspace = '# Ours\npackages: ["apps/*", \'!apps/old\']   # All of them\n';
    const repo = makeFolder({
      'biome.jsonc': '{\n  // Ours\n  "organizeImports": { "enabled": true }\n}\n',
      'package.json': '{"packageManager":"pnpm@10.0.0"}',
      'pnpm-workspace.yaml': workspace,
    });
    execFileSync('git', ['init', '-q', '-b', 'trunk'], { cwd: repo });
    await createSite({ ...answers, directory: join(repo, 'apps/website') });

    const read = (file: string) => readFileSync(join(repo, file), 'utf8');
    expect(read('pnpm-workspace.yaml').startsWith(`${workspace}\n`)).toBe(true);
    expect(read('pnpm-workspace.yaml')).toMatch(
      /allowBuilds:\n {2}esbuild: true\n {2}workerd: true\n$/,
    );
    // Biome 1 has another setting for this.
    expect(read('biome.jsonc')).toContain('// Ours');
    expect(parse(read('biome.jsonc')).files).toEqual({ ignore: ['apps/website'] });
    expect(read('apps/website/README.md')).toContain('Pushing to `trunk` deploys');
  });

  it('knows a pnpm project by its workspaces, and asks for its version before making anything', async () => {
    const repo = makeFolder({
      'package.json': '{}',
      'pnpm-workspace.yaml': 'packages: [apps/*]\n',
    });
    execFileSync('git', ['init', '-q'], { cwd: repo });
    const directory = join(repo, 'apps/website');
    await expect(createSite({ ...answers, directory })).rejects.toThrow(/which version of pnpm/);
    expect(existsSync(directory)).toBe(false);
  });

  it.each([
    ['a missing icon', { icon: '/nope.png' }, /no \/nope\.png/],
    ['an empty name', { name: ' ' }, /--name can't be empty/],
    ['a colour that isn’t one', { accent: 'blueish' }, /--accent/],
    ['a platform that isn’t one', { platforms: 'iOS,Android' }, /"Android"/],
    ['no beta link', { betaUrl: undefined }, /--beta-url/],
    ['a beta link that isn’t one', { betaUrl: 'testflight' }, /isn't a full address/],
  ])('makes nothing if it’s given %s', async (_, change, message) => {
    const directory = join(makeFolder({}), 'site');
    await expect(createSite({ ...answers, directory, ...change })).rejects.toThrow(message);
    expect(existsSync(directory)).toBe(false);
  });
});

it('makes every icon from the app’s icon', async () => {
  const root = makeFolder({ 'brand/.gitkeep': '', 'public/.gitkeep': '' });
  await makePlaceholderIcon(join(root, 'brand/app-icon.png'), 'Sundial', '#2f56c6');
  await makeIcons(root, site);

  const metadata = (name: string) => sharp(join(root, 'public', name)).metadata();
  expect(await metadata('icon-192.png')).toMatchObject({ height: 192, width: 192 });
  expect(await metadata('icon-512.png')).toMatchObject({ height: 512, width: 512 });
  expect(await metadata('opengraph-image.png')).toMatchObject({ height: 630, width: 1200 });
  expect(await metadata('favicon.svg')).toMatchObject({ format: 'svg' });
  // iOS draws see-through corners in black.
  expect(await metadata('apple-touch-icon.png')).toMatchObject({ hasAlpha: false, width: 180 });

  const ico = readFileSync(join(root, 'public/favicon.ico'));
  const sizes = [0, 1, 2].map((index) => ico.readUInt8(6 + 16 * index));
  expect(sizes).toEqual([16, 32, 48]);
  const offset = ico.readUInt32LE(6 + 16 * 2 + 12);
  expect(await sharp(ico.subarray(offset)).metadata()).toMatchObject({ format: 'png', width: 48 });
});

it('points wrangler.jsonc at a Worker, and keeps its comments', () => {
  const before = `{
  "name": "sundial",
  // There's no Worker code: Cloudflare serves ./out directly, which is free.
  // Run \`app-site add-worker\` if the site ever needs an API.
  // Files.
  "assets": {
    "directory": "./out" // Built.
  }
}
`;
  const after = addWorkerConfig(before);
  expect(after).toContain('// Files.');
  expect(after).toContain('// Built.');
  expect(after).not.toContain('no Worker');
  // The way the site's formatter wants it.
  expect(after).toContain('"run_worker_first": ["/api/*"]');
  expect(parse(after)).toEqual({
    assets: { binding: 'ASSETS', directory: './out', run_worker_first: ['/api/*'] },
    main: 'worker/index.ts',
    name: 'sundial',
  });
});

it('fills in templates safely', () => {
  expect(fillTemplate('name: {{json name}}, // {{name}}', { name: 'The "Best"' })).toBe(
    'name: "The \\"Best\\"", // The "Best"',
  );
  expect(() => fillTemplate('{{typo}}', {})).toThrow(/typo/);
});

describe('a localised version’s HTML', () => {
  it('has its own language, and keeps the site’s for when someone leaves it', () => {
    expect(
      setHtmlLang('<!DOCTYPE html><html data-scroll-behavior="smooth" lang="en"><head>', 'en-GB'),
    ).toBe(
      '<!DOCTYPE html><html lang="en-GB" data-site-lang="en" data-scroll-behavior="smooth"><head>',
    );
    expect(setHtmlLang('<html><body lang="en">', 'fr')).toBe('<html lang="fr"><body lang="en">');
  });

  it('is the same when it’s set twice', () => {
    const once = setHtmlLang('<html lang="en">', 'fr');
    expect(setHtmlLang(once, 'fr')).toBe('<html lang="fr" data-site-lang="en">');
  });
});
