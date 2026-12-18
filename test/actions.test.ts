import { execFileSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { parse } from 'yaml';

import { findScheduleIssue, installActions } from '../src/cli/actions.ts';
import { findOtherDeploys } from '../src/cli/other-deploys.ts';
import { findProject, type Project } from '../src/cli/project.ts';
import { phaseSchedules } from '../src/cli/schedule.ts';
import { createWorkflows } from '../src/cli/workflows.ts';
import { defineSite } from '../src/site.ts';
import { makeFolder, options } from './helpers.ts';

const url = 'https://sundial.example';

const standalone: Project = {
  defaultBranch: 'main',
  hasPackageManager: true,
  installPath: '',
  isInRepository: true,
  lockfile: 'package-lock.json',
  nodeVersionFile: '.nvmrc',
  packageManager: 'npm',
  path: '',
  repoRoot: '/repo',
  root: '/repo',
};

type Step = {
  run?: string;
  uses?: string;
  with?: Record<string, string>;
  'working-directory'?: string;
};

const read = (project: Project, extraPaths?: string[]) => {
  const [ci, deploy] = createWorkflows({ extraPaths, project, url });
  const { jobs, on, ...rest } = parse(deploy?.content ?? '');
  return { ci, deploy, jobs, on, rest, steps: jobs.deploy.steps as Step[] };
};

const commands = (steps: Step[]) => steps.flatMap(({ run }) => run ?? []);
const stepUsing = (steps: Step[], action: string) =>
  steps.find(({ uses }) => uses?.startsWith(`${action}@`));

describe('a site that’s the whole repository', () => {
  it('is deployed by every push to main', () => {
    const { ci, deploy, jobs, on, rest, steps } = read(standalone);
    expect([ci?.name, deploy?.name]).toEqual(['ci.yml', 'deploy.yml']);
    expect(on).toEqual({ push: { branches: ['main'] }, workflow_dispatch: null });
    expect(rest.defaults).toBeUndefined();
    expect(jobs.deploy.environment).toEqual({ name: 'production', url });
    expect(commands(steps)).toEqual([
      'npm ci',
      'npm run typecheck',
      'npm run lint',
      'npm run build',
    ]);
    // Help pages get their dates from git.
    expect(stepUsing(steps, 'actions/checkout')?.with).toMatchObject({ 'fetch-depth': 0 });
    expect(stepUsing(steps, 'cloudflare/wrangler-action')?.with).not.toHaveProperty(
      'workingDirectory',
    );
  });

  it('never deploys from a pull request', () => {
    const { ci } = read(standalone);
    expect(ci?.content).not.toMatch(/wrangler|secrets/);
  });

  it('works with pnpm', () => {
    const { steps } = read({ ...standalone, lockfile: 'pnpm-lock.yaml', packageManager: 'pnpm' });
    expect(commands(steps)[0]).toBe('pnpm install --frozen-lockfile');
    expect(stepUsing(steps, 'pnpm/action-setup')).toBeDefined();
    expect(stepUsing(steps, 'actions/setup-node')?.with?.cache).toBe('pnpm');
  });
});

describe('a site in a bigger repository', () => {
  const nested = { ...standalone, path: 'apps/website', root: '/repo/apps/website' };

  it('installs from the top if it’s a workspace, like Mic Drop', () => {
    const { deploy, on, rest, steps } = read(nested, ['Mic Drop/remote-config.json']);
    expect(deploy?.name).toBe('website-deploy.yml');
    expect(on.push.paths).toEqual([
      '.github/workflows/website-deploy.yml',
      'apps/website/**',
      '.nvmrc',
      'package.json',
      'package-lock.json',
      'Mic Drop/remote-config.json',
    ]);
    expect(rest.defaults.run['working-directory']).toBe('apps/website');
    expect(steps.find(({ run }) => run === 'npm ci')?.['working-directory']).toBe('.');
    expect(stepUsing(steps, 'cloudflare/wrangler-action')?.with?.workingDirectory).toBe(
      'apps/website',
    );
  });

  it('installs from its own folder if it has its own lockfile, like Turnip', () => {
    const { on, steps } = read({ ...nested, installPath: 'apps/website' });
    expect(on.push.paths).not.toContain('package.json');
    expect(steps.find(({ run }) => run === 'npm ci')?.['working-directory']).toBeUndefined();
    expect(stepUsing(steps, 'actions/setup-node')?.with?.['cache-dependency-path']).toBe(
      'apps/website/package-lock.json',
    );
  });
});

it('pins every action to a commit, with its version', () => {
  for (const packageManager of ['npm', 'pnpm'] as const) {
    for (const { content } of createWorkflows({
      project: { ...standalone, packageManager },
      url,
    })) {
      const uses = content.split('\n').filter((line) => line.includes('uses:'));
      expect(uses.length).toBeGreaterThan(0);
      for (const line of uses) {
        expect(line).toMatch(/uses: [\w-]+\/[\w-]+@[0-9a-f]{40} # v\d+\.\d+\.\d+$/);
      }
    }
  }
});

describe('phaseSchedules', () => {
  const site = defineSite({
    ...options,
    phase: 'date-based',
    phases: {
      launched: { startsAt: '2026-12-31T22:58:30Z' },
      normal: { startsAt: '2027-01-11T12:00:00+02:00' },
    },
  });
  const crons = (date: string, of = site) =>
    phaseSchedules(of, Date.parse(date)).map((runs) => runs.map(({ cron }) => cron));
  const launched = ['4 23 31 12 *', '4 0 1 1 *'];
  const normal = ['5 10 11 1 *', '5 11 11 1 *'];

  it('runs twice after each phase starts, in UTC', () => {
    expect(crons('2026-12-01')).toEqual([[...launched, ...normal]]);
  });

  it('leaves out a phase once both of its runs have passed, but knows what it was', () => {
    expect(crons('2026-12-31T23:30:00Z')).toHaveLength(1);
    expect(crons('2027-01-02')).toEqual([normal, [...launched, ...normal]]);
    expect(crons('2027-02-01')).toEqual([[], normal, [...launched, ...normal]]);
  });

  it('is empty when the phase is set by hand', () => {
    expect(crons('2026-12-01', { ...site, isDateBased: false })).toEqual([[]]);
  });
});

describe('findOtherDeploys', () => {
  const find = (path: string, steps: string, jobs = '') => {
    const root = makeFolder({
      'old.yml': `on: push\njobs:\n  deploy:\n    needs: test\n    steps:\n${steps}\n${jobs}`,
    });
    return findOtherDeploys(root, { name: '@x/website', path }, []);
  };

  it.each([
    ['      - run: npm run deploy --workspace=@x/website'],
    ['      - run: npm --prefix apps/website run deploy'],
    ['      - run: cd apps/website && npx wrangler deploy'],
    ['      - run: npx wrangler@4 deploy\n        working-directory: ./apps/website/'],
    ['      - run: wrangler deploy -c apps/website/wrangler.jsonc'],
    ['      - run: npx wrangler --config apps/website/wrangler.jsonc deploy'],
    ['      - run: npx wrangler deploy --cwd apps/website'],
    ['      - run: cd website && npx wrangler deploy\n        working-directory: apps'],
    [
      '      - uses: cloudflare/wrangler-action@v4\n        with: { command: deploy -c apps/website/wrangler.jsonc }',
    ],
    [
      '      - uses: cloudflare/wrangler-action@v4\n        with: { workingDirectory: apps/website }',
    ],
  ])('recognises %s', (steps) => {
    expect(find('apps/website', steps)).toEqual([
      { isOnlyThis: true, jobs: ['deploy'], name: 'old.yml' },
    ]);
  });

  it.each([
    ['another folder', '      - run: npx wrangler deploy\n        working-directory: apps/api'],
    ['another script', '      - run: cd apps/website && npm run deploy:push-service'],
    ['a dry run', '      - run: cd apps/website && npx wrangler deploy --dry-run'],
    ['another command', '      - run: cd apps/website && npx wrangler types'],
  ])('ignores %s', (_, steps) => {
    expect(find('apps/website', steps)).toEqual([]);
  });

  it('knows the steps that check and build a site', () => {
    const steps = `      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
      - uses: actions/cache/restore@v4
      - run: npm ci
      - run: npm run typecheck --workspace=@x/website
      - run: npm --prefix apps/website run lint
      - run: npm run build -w @x/website
      - uses: cloudflare/wrangler-action@v4
        with: { workingDirectory: apps/website }`;
    expect(find('apps/website', steps)[0]?.isOnlyThis).toBe(true);
  });

  it.each([
    ['publishes a package', '      - run: npm publish'],
    ['runs a script we don’t know', '      - run: ./notify.sh'],
    ['runs another of the site’s scripts', '      - run: npm run build announce'],
    ['sends output elsewhere', '      - run: npm run build | ./notify.sh'],
    ['deploys to GitHub Pages', '      - uses: actions/deploy-pages@v4'],
    ['runs code with GitHub’s action', '      - uses: actions/github-script@v7'],
    [
      'has Wrangler’s action run something too',
      '      - uses: cloudflare/wrangler-action@v4\n        with: { postCommands: ./notify.sh }',
    ],
  ])('doesn’t count a workflow that also %s as only a deploy', (_, step) => {
    expect(find('', `${step}\n      - run: npx wrangler deploy`)).toEqual([
      { isOnlyThis: false, jobs: ['deploy'], name: 'old.yml' },
    ]);
  });

  it('counts the jobs a deploy needs as part of it', () => {
    const test = '  test:\n    steps:\n      - run: npm test';
    const other = '  nightly:\n    steps:\n      - run: npm run report';
    expect(find('', '      - run: npx wrangler deploy', test)[0]?.isOnlyThis).toBe(true);
    expect(find('', '      - run: npx wrangler deploy', `${test}\n${other}`)[0]?.isOnlyThis).toBe(
      false,
    );
  });
});

describe('installActions', () => {
  const SITE = `export const site = { name: 'Sundial', url: '${url}' };`;

  // A repository with a site in `path`.
  const makeRepository = (path: string, files: Record<string, string> = {}) => {
    const repo = makeFolder({
      [join(path, 'package.json')]: '{"type":"module"}',
      [join(path, 'package-lock.json')]: '{}',
      [join(path, 'src/lib/site.ts')]: SITE,
      ...files,
    });
    execFileSync('git', ['init', '-q'], { cwd: repo });
    return { repo, root: join(repo, path), workflows: join(repo, '.github/workflows') };
  };

  it('adds them, then leaves them alone until there’s something new', async () => {
    const { root, workflows } = makeRepository('');
    await installActions({ root });
    const deploy = readFileSync(join(workflows, 'deploy.yml'), 'utf8');
    expect(deploy).toMatch(/^# Made by @octopusthink\/app-site/);
    expect(await installActions({ check: true, root })).toBe(true);

    // A new version of this package that changed nothing.
    const older = deploy.replace(/app-site [\d.]+/, 'app-site 0.0.1');
    writeFileSync(join(workflows, 'deploy.yml'), older);
    await installActions({ root });
    expect(readFileSync(join(workflows, 'deploy.yml'), 'utf8')).toBe(older);
  });

  it('updates a header that says to run the package by its short name', async () => {
    const { root, workflows } = makeRepository('');
    await installActions({ root });
    const file = join(workflows, 'deploy.yml');
    const current = readFileSync(file, 'utf8');
    // What 0.1.0 wrote. Nobody owns the package `app-site`.
    writeFileSync(
      file,
      current.replace('npx @octopusthink/app-site actions', 'npx app-site actions'),
    );
    expect(await installActions({ check: true, root })).toBe(false);
    await installActions({ root });
    expect(readFileSync(file, 'utf8')).toBe(current);
  });

  describe('for a date-based site', () => {
    afterEach(() => vi.useRealTimers());

    const dated = (normal: string) =>
      `export const site = { isDateBased: true, name: 'Sundial', phaseDates: { launched: '2026-12-28T09:00:00Z', normal: '${normal}' }, url: '${url}' };`;

    it('deploys as each phase starts, and drops dates once they’ve passed', async () => {
      vi.setSystemTime('2026-12-01');
      const { root, workflows } = makeRepository('', {
        'src/lib/site.ts': dated('2027-01-11T12:00:00Z'),
      });
      await installActions({ root });
      const file = join(workflows, 'deploy.yml');
      const crons = () =>
        parse(readFileSync(file, 'utf8')).on.schedule?.map(({ cron }: { cron: string }) => cron);
      const normal = ['5 12 11 1 *', '5 13 11 1 *'];
      expect(crons()).toEqual(['5 9 28 12 *', '5 10 28 12 *', ...normal]);

      const { site } = await import(join(root, 'src/lib/site.ts'));
      vi.setSystemTime('2027-01-01');
      expect(await installActions({ check: true, root })).toBe(true);
      expect(findScheduleIssue(site, root)).toBeNull();
      await installActions({ root });
      expect(crons()).toEqual(normal);

      vi.setSystemTime('2027-02-01');
      await installActions({ root });
      expect(crons()).toBeUndefined();
      expect(findScheduleIssue(site, root)).toBeNull();
    });

    it('says when a date has changed, but not if the phase is now set by hand', async () => {
      vi.setSystemTime('2026-12-01');
      const { root } = makeRepository('', { 'src/lib/site.ts': dated('2027-01-11T12:00:00Z') });
      const { site } = await import(join(root, 'src/lib/site.ts'));
      expect(findScheduleIssue(site, root)).toBeNull();
      await installActions({ root });
      const moved = {
        ...site,
        phaseDates: { ...site.phaseDates, normal: '2027-01-18T12:00:00Z' },
      };
      expect(findScheduleIssue(moved, root)?.message).toMatch(
        /npx @octopusthink\/app-site actions/,
      );
      expect(findScheduleIssue({ ...moved, isDateBased: false }, root)).toBeNull();
    });
  });

  it('doesn’t mind a formatter changing quotes and spacing', async () => {
    const { root, workflows } = makeRepository('');
    await installActions({ root });
    const file = join(workflows, 'ci.yml');
    writeFileSync(file, readFileSync(file, 'utf8').replace('name: CI', "name:  'CI'"));
    expect(await installActions({ check: true, root })).toBe(true);
  });

  it('won’t overwrite edits, unless it’s told to', async () => {
    const { root, workflows } = makeRepository('');
    await installActions({ root });
    const file = join(workflows, 'ci.yml');
    const original = readFileSync(file, 'utf8');
    writeFileSync(file, `${original}\n# Mine\n`);
    await expect(installActions({ root })).rejects.toThrow(/has been edited/);
    await installActions({ force: true, root });
    expect(readFileSync(file, 'utf8')).toBe(original);
  });

  it('stops if another workflow deploys the same site, but not another folder', async () => {
    const other = (folder: string) => `jobs:
  deploy:
    steps:
      - uses: cloudflare/wrangler-action@v4
        with:
          workingDirectory: ${folder}
`;
    const { root, workflows } = makeRepository('apps/website', {
      '.github/workflows/api-deploy.yml': other('apps/api'),
      '.github/workflows/deploy-website.yml': other('apps/website'),
    });
    await expect(installActions({ root })).rejects.toThrow(/deploy-website\.yml/);
    expect(existsSync(join(workflows, 'website-deploy.yml'))).toBe(false);

    await installActions({ replace: true, root });
    expect(readdirSync(workflows).sort()).toEqual([
      'api-deploy.yml',
      'website-ci.yml',
      'website-deploy.yml',
    ]);
  });

  it('won’t delete a workflow that does something else too', async () => {
    const { root, workflows } = makeRepository('apps/website', {
      '.github/workflows/everything.yml': `jobs:
  website:
    steps:
      - run: npm run lint
        working-directory: apps/website
      - run: cd apps/website && npx wrangler deploy
  api:
    steps:
      - uses: cloudflare/wrangler-action@v4
        with: { workingDirectory: apps/api }
`,
    });
    await expect(installActions({ replace: true, root })).rejects.toThrow(
      /everything\.yml: website/,
    );
    expect(existsSync(join(workflows, 'everything.yml'))).toBe(true);
  });

  it.each([
    [
      'runs for pull requests',
      `on: [push, pull_request]
jobs:
  test:
    steps: [{ run: npm test }]
  deploy:
    needs: test
    steps: [{ run: npx wrangler deploy }]`,
    ],
    [
      'publishes something',
      `on: push
jobs:
  deploy:
    steps: [{ run: npx wrangler deploy }, { uses: softprops/action-gh-release@v2 }]`,
    ],
  ])('won’t delete a workflow that %s', async (_, content) => {
    const { root, workflows } = makeRepository('', { '.github/workflows/main.yml': content });
    await expect(installActions({ replace: true, root })).rejects.toThrow(/main\.yml: deploy/);
    expect(existsSync(join(workflows, 'main.yml'))).toBe(true);
  });

  it('never takes another site’s workflows, and keeps its own names when that site goes', async () => {
    const { repo, root } = makeRepository('apps/website', {
      'website/package.json': '{"type":"module"}',
      'website/package-lock.json': '{}',
      'website/src/lib/site.ts': SITE,
    });
    const second = join(repo, 'website');
    const workflows = join(repo, '.github/workflows');
    await installActions({ root });
    await installActions({ root: second });
    const ownerOf = (name: string) =>
      parse(readFileSync(join(workflows, name), 'utf8')).defaults.run['working-directory'];
    expect(ownerOf('website-deploy.yml')).toBe('apps/website');
    expect(ownerOf('website-2-deploy.yml')).toBe('website');

    rmSync(root, { recursive: true });
    expect(await installActions({ check: true, root: second })).toBe(true);
    await installActions({ root: second });
    expect(ownerOf('website-2-deploy.yml')).toBe('website');
  });

  it('gives a second site with the same folder name workflows of its own', async () => {
    const { repo, root } = makeRepository('apps/sundial/website', {
      'apps/moon/website/package.json': '{"type":"module"}',
      'apps/moon/website/package-lock.json': '{}',
      'apps/moon/website/src/lib/site.ts': SITE,
    });
    await installActions({ root });
    await installActions({ root: join(repo, 'apps/moon/website') });
    const workflows = join(repo, '.github/workflows');
    expect(readdirSync(workflows).sort()).toEqual([
      'moon-website-ci.yml',
      'moon-website-deploy.yml',
      'website-ci.yml',
      'website-deploy.yml',
    ]);
    const moon = parse(readFileSync(join(workflows, 'moon-website-deploy.yml'), 'utf8'));
    expect(moon.name).toBe('Moon website deploy');
    expect(moon.concurrency.group).toBe('moon-website-production');
    expect(await installActions({ check: true, root })).toBe(true);
    expect(await installActions({ check: true, root: join(repo, 'apps/moon/website') })).toBe(true);
  });

  it('stops if the repository’s Node can’t run this', async () => {
    const { root } = makeRepository('', { '.nvmrc': 'v22.16.0\n' });
    await expect(installActions({ root })).rejects.toThrow(/too old/);
    writeFileSync(join(root, '.nvmrc'), '22\n');
    expect(await installActions({ root })).toBe(true);
  });

  it('deploys a new repository’s own main branch', () => {
    const { root } = makeRepository('');
    execFileSync('git', ['symbolic-ref', 'HEAD', 'refs/heads/master'], { cwd: root });
    expect(findProject(root).defaultBranch).toBe('master');
  });

  it('finds a site through a linked folder', () => {
    const { repo } = makeRepository('apps/website');
    const links = makeFolder({});
    symlinkSync(repo, join(links, 'linked'));
    const project = findProject(join(links, 'linked/apps/website'));
    expect(project).toMatchObject({
      installPath: 'apps/website',
      path: 'apps/website',
      repoRoot: join(links, 'linked'),
    });
  });

  it('says when a package manager isn’t supported', () => {
    const { root } = makeRepository('apps/website', { 'yarn.lock': '' });
    mkdirSync(join(root, 'nested'), { recursive: true });
    expect(() => findProject(root)).toThrow(/yarn\.lock/);
  });
});
