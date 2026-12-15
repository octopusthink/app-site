/**
 * Makes sites with the packed package, the way someone would, then checks and builds each one. It
 * covers what unit tests can't: that the package has everything it needs, that Next.js can build
 * with it, and that a new site passes its own checks.
 *
 * `npm run test:e2e`, or `npm run test:e2e -- beta-npm` for one of them. They're left in .e2e to look at.
 */

import { deepStrictEqual, match, ok } from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const folder = join(import.meta.dirname, '../../.e2e');

const run = (command: string, args: string[], cwd: string) => {
  console.log(`\n$ ${command} ${args.join(' ')}`);
  execFileSync(command, args, { cwd, stdio: 'inherit' });
};

const BETA = ['--mode', 'beta', '--beta-url', 'https://testflight.apple.com/join/ABC123'];
const NORMAL = ['--mode', 'normal', '--app-store-url', 'https://apps.apple.com/app/id123'];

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
    run('npx', ['app-site', 'actions', '--check'], root);
  }
  after?.(root);
}

console.log('\nEvery site was made, checked and built.');
