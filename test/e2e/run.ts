/**
 * Makes sites with the packed package, the way someone would, then checks and builds each one. It
 * covers what unit tests can't: that the package has everything it needs, that Next.js can build
 * with it, and that a new site passes its own checks.
 *
 * `npm run test:e2e`, or `npm run test:e2e -- beta-npm` for one of them. They're left in .e2e to look at.
 */

import { deepStrictEqual, doesNotMatch, match, ok } from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const folder = join(import.meta.dirname, '../../.e2e');

const run = (command: string, args: string[], cwd: string) => {
  console.log(`\n$ ${command} ${args.join(' ')}`);
  execFileSync(command, args, { cwd, stdio: 'inherit' });
};

const BETA = ['--phase', 'beta', '--beta-url', 'https://testflight.apple.com/join/ABC123'];
const NORMAL = ['--phase', 'normal', '--app-store-url', 'https://apps.apple.com/app/id123'];

type Scenario = {
  /** Checks or changes the site once it's been built. */
  after?: (root: string) => void;
  args: string[];
  /** Sets up the repository around the site. */
  before?: (root: string) => void;
  packageManager: 'npm' | 'pnpm';
  site?: string;
};

const scenarios: Record<string, Scenario> = {
  'beta-npm': {
    after: (root) => {
      run('node_modules/.bin/app-site', ['add-worker'], root);
      for (const script of ['typecheck', 'lint']) {
        run('npm', ['run', script], root);
      }
      run('npx', ['wrangler', 'deploy', '--dry-run'], root);
      checkPhases(root);
    },
    args: BETA,
    packageManager: 'npm',
  },
  'normal-pnpm': { args: NORMAL, packageManager: 'pnpm' },
  // Like Mic Drop: a workspace in a bigger repository.
  workspace: {
    args: NORMAL,
    before: (root) => {
      writeFileSync(
        join(root, 'package.json'),
        JSON.stringify({ name: 'app', private: true, workspaces: ['apps/*'] }),
      );
      run('npm', ['install'], root);
    },
    packageManager: 'npm',
    site: 'apps/website',
  },
  // The same with pnpm, where the site is the first of its workspaces.
  'workspace-pnpm': {
    args: BETA,
    before: (root) => {
      const version = execFileSync('pnpm', ['--version'], { encoding: 'utf8' }).trim();
      writeFileSync(
        join(root, 'package.json'),
        JSON.stringify({ name: 'app', packageManager: `pnpm@${version}`, private: true }),
      );
      writeFileSync(join(root, 'pnpm-workspace.yaml'), 'packages:\n  - ./apps/*\n');
      run('pnpm', ['install'], root);
    },
    packageManager: 'pnpm',
    site: 'apps/website',
  },
};

const daysFromNow = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString();

// Makes a site date-based, and builds it in the middle of its launch offer.
const checkPhases = (root: string) => {
  const edit = (change: (config: string) => string) => {
    const file = join(root, 'src/lib/site.ts');
    writeFileSync(file, change(readFileSync(file, 'utf8')));
  };
  edit((config) =>
    config
      .replace(
        'phase: "beta",',
        `phase: "date-based",
        phases: {
          launched: { startsAt: "${daysFromNow(-1)}", cta: { label: "Get the offer" } },
          normal: { startsAt: "${daysFromNow(1)}" },
        },`,
      )
      .replace('platforms:', 'appStoreUrl: "https://apps.apple.com/app/id123", platforms:'),
  );
  writeFileSync(
    join(root, 'content/help/offer.mdx'),
    '---\ntitle: What’s the offer?\nphases: [launched]\n---\n\nEverything is free.\n',
  );
  mkdirSync(join(root, 'content/privacy__localized'));
  writeFileSync(
    join(root, 'content/privacy__localized/en-GB.mdx'),
    '---\ntitle: Privacy (UK)\n---\n\nWe collect nothing, in Britain too.\n',
  );
  mkdirSync(join(root, 'content/help/index__localized'));
  writeFileSync(
    join(root, 'content/help/index__localized/fr.tsx'),
    'export const metadata = { title: "Aide" };\n\nexport default function Aide() {\n  return <p>Bonjour</p>;\n}\n',
  );
  writeFileSync(
    join(root, 'src/components/phase-label.tsx'),
    '"use client";\n\nimport { site } from "@/lib/site";\n\nexport const PhaseLabel = () => <p>Phase: {site.phase}</p>;\n',
  );
  const page = (body: string) =>
    writeFileSync(
      join(root, 'content/about.mdx'),
      `---
title: About
---

import { InPhase } from "@octopusthink/app-site/components";

import { PhaseLabel } from "@/components/phase-label";
import { site } from "@/lib/site";

<PhaseLabel />

${body}
`,
    );
  const appSite = (command: string, SITE_PHASE = '') =>
    spawnSync('node_modules/.bin/app-site', [command], {
      cwd: root,
      encoding: 'utf8',
      env: { ...process.env, SITE_PHASE },
    });

  // The workflow from before there were dates doesn't deploy on them.
  const unscheduled = appSite('check');
  deepStrictEqual(unscheduled.status, 1);
  match(unscheduled.stdout + unscheduled.stderr, /deploy\.yml doesn't deploy on the dates/);
  run('node_modules/.bin/app-site', ['actions'], root);
  match(read(root, '.github/workflows/deploy.yml'), /- cron: .* # normal/);

  // Fine today, but broken when the offer ends.
  page('[The offer](/help/offer)');
  const check = appSite('check');
  deepStrictEqual(check.status, 1, 'A broken link in a later phase is found');
  match(check.stdout + check.stderr, /links to \/help\/offer.*From the normal phase/);

  page(`<InPhase phase="launched" site={site}>

[The offer](/help/offer)

</InPhase>`);
  run('node_modules/.bin/app-site', ['check'], root);

  for (const phase of ['launched', 'normal']) {
    const build = appSite('build', phase === 'launched' ? '' : phase);
    console.log(build.stdout, build.stderr);
    deepStrictEqual(build.status, 0);
    const isLaunched = phase === 'launched';
    match(read(root, 'out/index.html'), isLaunched ? /Get the offer/ : />Download</);
    match(read(root, 'out/about.html'), new RegExp(`Phase: (<!-- -->)?${phase}<`));
    deepStrictEqual(read(root, 'out/about.html').includes('/help/offer'), isLaunched);
    deepStrictEqual(existsSync(join(root, 'out/help/offer.html')), isLaunched);
    const british = read(root, 'out/en-GB/privacy.html');
    match(british, /<html lang="en-GB" data-site-lang="en"/);
    match(british, /in Britain too/);
    match(
      british,
      /<link rel="alternate" hrefLang="x-default" href="https:\/\/test\.example\/privacy"\/>/i,
    );
    match(
      read(root, 'out/privacy.html'),
      /hrefLang="en-GB" href="https:\/\/test\.example\/en-GB\/privacy"/i,
    );
    match(read(root, 'out/fr/help.html'), /<title>Aide · /);
    // The original can send visitors to its versions. A version has nowhere to send them.
    match(
      read(root, 'out/privacy.html'),
      /<script>[^<]*"path":"\/en-GB\/privacy"[^<]*location\.replace\(/,
    );
    match(british, /\[\],"app-site-locale-redirect-attempted"/);
    doesNotMatch(read(root, 'out/index.html'), /app-site-locale-redirect-attempted/);
    match(
      read(root, 'out/sitemap.xml'),
      /hreflang="en-GB"\s+href="https:\/\/test\.example\/en-GB\/privacy"/,
    );
    const scripts = execFileSync('find', [join(root, 'out/_next'), '-name', '*.js'], {
      encoding: 'utf8',
    });
    for (const script of scripts.trim().split('\n')) {
      doesNotMatch(readFileSync(script, 'utf8'), /env\.SITE_PHASE/, 'Browsers have the phase');
    }
  }
};

const read = (root: string, file: string) => readFileSync(join(root, file), 'utf8');

const checkBuild = (root: string, isBeta: boolean) => {
  const home = read(root, 'out/index.html');
  match(home, /<title>Test &amp; App · /);
  match(home, /<link rel="canonical" href="https:\/\/test\.example"\/>/);
  deepStrictEqual(home.includes('id="beta"'), isBeta, 'Only a beta has the beta section');
  match(home, isBeta ? /href="\/#beta"/ : /href="\/download-on-the-app-store"/);

  const help = read(root, 'out/help/installing.html');
  match(help, /data-pagefind-body/);
  match(help, /"@type":"TechArticle"/);

  match(
    read(root, 'out/_redirects'),
    isBeta ? /^\/testflight https:\/\/testflight/m : /^\/download-on-the-app-store https:/m,
  );
  match(read(root, 'out/llms-full.txt'), /Source: https:\/\/test\.example\/help\/installing/);
  match(read(root, 'out/sitemap.xml'), /<loc>https:\/\/test\.example\/help\/installing<\/loc>/);
  ok(!read(root, 'out/sitemap.xml').includes('404'), 'The 404 page isn’t in the sitemap');

  for (const file of ['404.html', '_headers', 'favicon.ico', 'opengraph-image.png', 'robots.txt']) {
    ok(existsSync(join(root, 'out', file)), `out/${file} is missing`);
  }
  ok(existsSync(join(root, 'out/pagefind/pagefind.js')), 'The search index is missing');

  // Tailwind found the classes in the package's components, and the site's own accent.
  const css = execFileSync('cat', [...cssFiles(root)], { encoding: 'utf8' });
  match(css, /\.max-w-article/);
  match(css, /--color-accent:\s*#0a7d4f/);
};

const cssFiles = (root: string) =>
  execFileSync('find', [join(root, 'out/_next'), '-name', '*.css'], { encoding: 'utf8' })
    .trim()
    .split('\n');

rmSync(folder, { force: true, recursive: true });
mkdirSync(folder);
run('npm', ['pack', '--pack-destination', folder], join(folder, '..'));
const { name, version } = JSON.parse(read(join(folder, '..'), 'package.json'));
const tarball = join(folder, `${name.replace('@', '').replace('/', '-')}-${version}.tgz`);

// Run the packed command, not the one in this repository.
const runner = join(folder, 'runner');
mkdirSync(runner);
writeFileSync(join(runner, 'package.json'), '{"private":true}');
run('npm', ['install', tarball], runner);
const appSite = join(runner, 'node_modules/.bin/app-site');

const only = process.argv[2];
for (const [label, scenario] of Object.entries(scenarios)) {
  const { after, args, before, packageManager, site = '' } = scenario;
  if (only && only !== label) {
    continue;
  }
  console.log(`\n=== ${label} ===`);
  const repo = join(folder, label);
  const root = join(repo, site);
  mkdirSync(repo);
  run('git', ['init', '--quiet', '--initial-branch', 'main'], repo);
  before?.(repo);

  run(
    appSite,
    [
      'new',
      root,
      ...['--name', 'Test & App', '--url', 'https://test.example', '--accent', '#0a7d4f'],
      ...['--package-spec', `file:${tarball}`],
      ...(before ? [] : ['--package-manager', packageManager]),
      ...args,
    ],
    folder,
  );
  for (const script of ['typecheck', 'lint', 'build']) {
    run(packageManager, ['run', script], root);
  }
  checkBuild(root, args === BETA);

  const workflow = read(repo, `.github/workflows/${site ? 'website-' : ''}deploy.yml`);
  match(workflow, packageManager === 'pnpm' ? /pnpm install --frozen-lockfile/ : /npm ci/);
  if (packageManager === 'pnpm') {
    run('pnpm', ['install', '--frozen-lockfile'], repo);
    run('pnpm', ['exec', 'app-site', 'actions', '--check'], root);
  } else {
    run('npx', [name, 'actions', '--check'], root);
  }
  after?.(root);
}

console.log('\nEvery site was made, checked and built.');
