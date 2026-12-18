/** `app-site actions`: installs or updates the GitHub Actions workflows. */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'yaml';

import type { Issue } from '../content/index.ts';
import type { Site } from '../site.ts';
import { findOtherDeploys } from './other-deploys.ts';
import { CliError, code, log, success, warn } from './output.ts';
import { packageJson } from './package-info.ts';
import { findProject, isNodeTooOld, loadSite, type Project, readPackageJson } from './project.ts';
import { phaseSchedules } from './schedule.ts';
import { createWorkflows, workflowNames } from './workflows.ts';

export type ActionsOptions = {
  /** Only says whether the workflows are up to date. */
  check?: boolean;
  /** Overwrites workflows that have been edited, or that this didn't make. */
  force?: boolean;
  /** Deletes other workflows that deploy the same site. */
  replace?: boolean;
  root: string;
};

// What matters in a workflow. A site's formatter might change its quotes and spacing.
const normalize = (content: string) => content.replace(/["']/g, '').replace(/\s+/g, ' ').trim();

const checksum = (content: string) =>
  createHash('sha256').update(normalize(content)).digest('hex').slice(0, 16);

const HEADER = /^# Made by @octopusthink\/app-site.*\n(# .*)\n# Checksum: (\w+)\n/;

// The header's second line. A workflow whose header says something else is updated, but not one
// that only names an older version, so that a new version doesn't rewrite every workflow.
const INSTRUCTION = `# run \`npx ${packageJson.name} actions\` to update it.`;

const withHeader = (content: string) =>
  `# Made by ${packageJson.name} ${packageJson.version}. Edits here are lost when it's updated:
${INSTRUCTION}
# Checksum: ${checksum(content)}

${content}`;

// `passed` is up to date, apart from runs for dates that have passed. They do no harm.
type State = 'current' | 'edited' | 'foreign' | 'missing' | 'outdated' | 'passed';

const isUpToDate = (state: State) => state === 'current' || state === 'passed';

const stateOf = (file: string, content: string, earlier: string[]): State => {
  if (!existsSync(file)) {
    return 'missing';
  }
  const existing = readFileSync(file, 'utf8');
  const header = HEADER.exec(existing);
  if (!header) {
    return 'foreign';
  }
  const body = existing.slice(header[0].length);
  if (checksum(body) !== header[2]) {
    return 'edited';
  }
  if (header[1] !== INSTRUCTION) {
    return 'outdated';
  }
  const matches = (other: string) => normalize(body) === normalize(other);
  if (matches(content)) {
    return 'current';
  }
  return earlier.some(matches) ? 'passed' : 'outdated';
};

type OwnWorkflow = {
  /** The folder of the site it deploys, in the repository. */
  path: string;
  prefix: string;
};

// The deploy workflows this has made, for every site in the repository.
const findOwnWorkflows = (folder: string): OwnWorkflow[] =>
  (existsSync(folder) ? readdirSync(folder) : []).flatMap((name) => {
    const match = /^(?:(.+)-)?deploy\.yml$/.exec(name);
    const content = match ? readFileSync(join(folder, name), 'utf8') : '';
    return HEADER.test(content)
      ? [
          {
            path: parse(content)?.defaults?.run?.['working-directory'] ?? '',
            prefix: match?.[1] ?? '',
          },
        ]
      : [];
  });

const hasSite = (folder: string) => existsSync(join(folder, 'src', 'lib', 'site.ts'));

// What this site's workflows' names start with. It keeps the one it has. A new one is its folder's
// name, like `website`, or a longer one if another site has that, like `sundial-website`.
const choosePrefix = (own: OwnWorkflow[], { path, repoRoot }: Project): string => {
  const current = own.find((workflow) => workflow.path === path);
  if (current) {
    return current.prefix;
  }
  const isTaken = (prefix: string) =>
    own.some((other) => other.prefix === prefix && hasSite(join(repoRoot, other.path)));
  const parts = path.split('/');
  const names = parts.map((_, index) => parts.slice(parts.length - 1 - index).join('-'));
  for (let count = 2; names.every(isTaken); count++) {
    names.push(`${names[0]}-${count}`);
  }
  return names.find((prefix) => !isTaken(prefix)) as string;
};

/** Stops if GitHub Actions couldn't tell which version of pnpm to use. */
export const requirePnpmVersion = ({ installPath, packageManager, repoRoot }: Project) => {
  if (
    packageManager === 'pnpm' &&
    !readPackageJson(join(repoRoot, installPath))?.packageManager?.startsWith('pnpm@')
  ) {
    throw new CliError(
      `GitHub Actions needs to know which version of pnpm to use. Add it to ${join(installPath, 'package.json')}, like ${code('"packageManager": "pnpm@10.0.0"')}.`,
    );
  }
};

/**
 * What's wrong with when a date-based site is deployed. Only looks at a workflow this made, and lets
 * it keep dates that have passed, so that time alone never stops a deploy.
 */
export const findScheduleIssue = (site: Site, root: string): Issue | null => {
  if (!site.isDateBased) {
    return null;
  }
  const { path, repoRoot } = findProject(root);
  const folder = join(repoRoot, '.github', 'workflows');
  const own = findOwnWorkflows(folder).find((workflow) => workflow.path === path);
  if (!own) {
    return null;
  }
  const { deploy } = workflowNames(own.prefix);
  const { on } = parse(readFileSync(join(folder, deploy), 'utf8'));
  const actual = ((on?.schedule ?? []) as { cron: string }[]).map(({ cron }) => cron).join();
  return phaseSchedules(site).some((runs) => runs.map(({ cron }) => cron).join() === actual)
    ? null
    : {
        file: `.github/workflows/${deploy}`,
        message:
          "doesn't deploy on the dates in src/lib/site.ts. Run `npx @octopusthink/app-site actions` to update it.",
        severity: 'error',
      };
};

/** Returns whether the workflows are up to date. */
export const installActions = async ({
  check = false,
  force = false,
  replace = false,
  root,
}: ActionsOptions): Promise<boolean> => {
  const site = await loadSite(root);
  const project = findProject(root);

  requirePnpmVersion(project);
  if (isNodeTooOld(project)) {
    throw new CliError(
      `${project.nodeVersionFile} asks for a version of Node that's too old for this. It needs 22.18 or later: add a .nvmrc that says ${code('22')} to the website's folder.`,
    );
  }

  const folder = join(project.repoRoot, '.github', 'workflows');
  const own = findOwnWorkflows(folder);
  const options = {
    extraPaths: readPackageJson(root)?.['app-site']?.workflowPaths,
    prefix: choosePrefix(own, project),
    project,
    url: site.url,
  };
  const [schedule, ...earlierSchedules] = phaseSchedules(site);
  const earlier = earlierSchedules.flatMap((runs) =>
    createWorkflows({ ...options, schedule: runs }),
  );
  const workflows = createWorkflows({ ...options, schedule }).map((workflow) => {
    const file = join(folder, workflow.name);
    const before = earlier.filter(({ name }) => name === workflow.name);
    const state = stateOf(
      file,
      workflow.content,
      before.map(({ content }) => content),
    );
    return { ...workflow, file, state };
  });

  const outdated = workflows.filter(({ state }) => !isUpToDate(state));
  if (check) {
    for (const { name, state } of workflows) {
      log(`.github/workflows/${name}: ${isUpToDate(state) ? 'up to date' : state}`);
    }
    return outdated.length === 0;
  }

  const blocked = outdated.filter(({ state }) => state === 'edited' || state === 'foreign');
  if (blocked.length > 0 && !force) {
    throw new CliError(
      [
        ...blocked.map(({ name, state }) =>
          state === 'edited'
            ? `.github/workflows/${name} has been edited since it was made.`
            : `.github/workflows/${name} wasn't made by this command.`,
        ),
        `Nothing was changed. Run this again with ${code('--force')} to overwrite ${blocked.length > 1 ? 'them' : 'it'}.`,
      ].join('\n'),
    );
  }

  const others = findOtherDeploys(
    folder,
    { name: readPackageJson(root)?.name, path: project.path },
    workflows.map(({ name }) => name),
  );
  const mixed = others.filter(({ isOnlyThis }) => !isOnlyThis);
  if (mixed.length > 0) {
    throw new CliError(
      [
        "The site would be deployed twice, because these workflows deploy it too. They also do other things, so this won't delete them. Take the site's deploy out of these jobs yourself:",
        ...mixed.map(({ jobs, name }) => `  .github/workflows/${name}: ${jobs.join(', ')}`),
        'Nothing was changed.',
      ].join('\n'),
    );
  }
  if (others.length > 0 && !replace) {
    throw new CliError(
      [
        'The site would be deployed twice, because these workflows deploy it too:',
        ...others.map(({ name }) => `  .github/workflows/${name}`),
        `Nothing was changed. Run this again with ${code('--replace')} to delete ${others.length > 1 ? 'them' : 'it'}.`,
      ].join('\n'),
    );
  }

  mkdirSync(folder, { recursive: true });
  for (const { content, file, name, state } of workflows) {
    if (state === 'current') {
      success(`.github/workflows/${name} is up to date`);
    } else {
      writeFileSync(file, withHeader(content));
      success(`${state === 'missing' ? 'Added' : 'Updated'} .github/workflows/${name}`);
    }
  }
  for (const { name } of others) {
    rmSync(join(folder, name));
    success(`Deleted .github/workflows/${name}`);
  }

  // Workflows this made for a site that has moved or gone still run, and fail.
  const stale = findOwnWorkflows(folder)
    .filter(({ path }) => !hasSite(join(project.repoRoot, path)))
    .flatMap(({ prefix }) => Object.values(workflowNames(prefix)))
    .filter((name) => existsSync(join(folder, name)));
  if (stale.length > 0) {
    warn(
      `These were for a site that isn't there any more, so delete them: ${stale.map((name) => `.github/workflows/${name}`).join(', ')}`,
    );
  }

  if (workflows.some(({ state }) => state === 'missing' || state === 'foreign')) {
    log(`
The site is deployed when a change lands on ${code(project.defaultBranch)}.
Deploys need two secrets in the GitHub repository. If it doesn't have them yet, run:
  ${code('gh secret set CLOUDFLARE_SITES_API_TOKEN')}
  ${code('gh secret set CLOUDFLARE_SITES_ACCOUNT_ID')}
docs/deploying.md in ${packageJson.name} explains where to find them.`);
  }
  return true;
};
