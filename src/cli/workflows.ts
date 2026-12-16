/** Writes the GitHub Actions workflows that check and deploy a site. */
import { basename } from 'node:path';

import { pinnedAction } from './pinned-actions.ts';
import type { Project } from './project.ts';
import type { ScheduledRun } from './schedule.ts';

export type Workflow = { content: string; name: string };

export type WorkflowOptions = {
  /** Other files the site is built from, in the repository. */
  extraPaths?: readonly string[];
  project: Project;
  /** What the workflows' names start with, for a site in a bigger repository, eg. `website`. */
  prefix?: string;
  /** When to deploy without a change, for a date-based site. */
  schedule?: readonly ScheduledRun[];
  /** The site's address. */
  url: string;
};

export const workflowNames = (prefix: string) => {
  const start = prefix && `${prefix}-`;
  return { ci: `${start}ci.yml`, deploy: `${start}deploy.yml` };
};

const capitalize = (text: string) => text.replace(/^./, (letter) => letter.toUpperCase());

// Text inside the quotes of a GitHub Actions expression.
const expressionText = (value: string) => value.replaceAll("'", "''");

const indent = (text: string, spaces: number) => text.replace(/^(?=.)/gm, ' '.repeat(spaces));

// Quotes a value only if YAML needs it to, so that formatters have nothing to change.
const yaml = (value: string) =>
  /^[\w./][\w ./*@()[\]-]*$/.test(value) ? value : JSON.stringify(value);

const inFolder = (folder: string, path: string) => (folder ? `${folder}/${path}` : path);

const installSteps = ({
  installPath,
  lockfile,
  nodeVersionFile,
  packageManager,
  path,
}: Project) => {
  // Commands run in the site's folder, so one for the whole project has to say so.
  const installElsewhere =
    installPath === path ? '' : `\n  working-directory: ${installPath || '.'}`;

  return [
    packageManager === 'pnpm' &&
      `- ${pinnedAction('pnpm/action-setup')}${installPath ? `\n  with:\n    package_json_file: ${yaml(`${installPath}/package.json`)}` : ''}`,
    [
      `- ${pinnedAction('actions/setup-node')}`,
      '  with:',
      nodeVersionFile ? `    node-version-file: ${yaml(nodeVersionFile)}` : '    node-version: 22',
      `    cache: ${packageManager}`,
      installPath && `    cache-dependency-path: ${yaml(inFolder(installPath, lockfile))}`,
    ]
      .filter(Boolean)
      .join('\n'),
    `- run: ${packageManager === 'pnpm' ? 'pnpm install --frozen-lockfile' : 'npm ci'}${installElsewhere}`,
  ].filter((step) => typeof step === 'string');
};

const checkAndBuildSteps = ({ packageManager, path }: Project) => {
  const images = inFolder(path, 'public/images');
  const resized = `${images}/**/generated-images`;
  const hashes = `${images}/next-image-export-optimizer-hashes.json`;

  return [
    `- run: ${packageManager} run typecheck`,
    `- run: ${packageManager} run lint`,
    `# Keeps the resized copies of images between runs, so only new and edited images are resized.
- ${pinnedAction('actions/cache')}
  with:
    path: |
      ${resized}
      ${hashes}
    key: website-images-\${{ hashFiles('${expressionText(images)}/**', '!${expressionText(resized)}/**', '!${expressionText(hashes)}') }}
    restore-keys: website-images-`,
    `- run: ${packageManager} run build`,
  ];
};

const job = ({
  project,
  settings,
  steps,
}: {
  project: Project;
  settings: string;
  steps: string[];
}) =>
  `${project.path ? `defaults:\n  run:\n    working-directory: ${yaml(project.path)}\n\n` : ''}jobs:
  ${settings.trim()}
    runs-on: ubuntu-latest
    timeout-minutes: 20
    steps:
${indent(steps.join('\n\n'), 6)}
`;

// Which changes run a workflow: any, if the site is the whole repository.
const pathFilter = (workflow: string, { extraPaths = [], project }: WorkflowOptions) => {
  if (!project.path) {
    return '';
  }
  const paths = [
    `.github/workflows/${workflow}`,
    `${project.path}/**`,
    project.nodeVersionFile,
    ...(project.installPath === project.path
      ? []
      : ['package.json', project.lockfile].map((file) => inFolder(project.installPath, file))),
    ...extraPaths,
  ].filter((path): path is string => !!path && !path.startsWith(`${project.path}/.`));
  return `\n    paths:\n${paths.map((path) => `      - ${yaml(path)}`).join('\n')}`;
};

const scheduleTrigger = (runs: readonly ScheduledRun[]) =>
  runs.length > 0
    ? `
  # When each phase starts, in UTC, and an hour later in case GitHub skips the first.
  schedule:
${runs.map(({ cron, phase }) => `    - cron: "${cron}" # ${phase}`).join('\n')}`
    : '';

export const createWorkflows = (options: WorkflowOptions): Workflow[] => {
  const { prefix = basename(options.project.path), project, schedule = [], url } = options;
  // A site in a bigger repository shares its workflows folder, so its files say what they're for.
  const { ci, deploy } = workflowNames(prefix);
  const title = prefix.replaceAll('-', ' ');

  return [
    {
      content: `name: ${yaml(capitalize(`${title} CI`.trim()))}

# Checks pull requests. Nothing is deployed from them.
on:
  pull_request:${pathFilter(ci, options)}

permissions:
  contents: read

concurrency:
  group: \${{ github.workflow }}-\${{ github.event.pull_request.number }}
  cancel-in-progress: true

${job({
  project,
  settings: 'check:\n    name: Typecheck, lint and build',
  steps: [
    `- ${pinnedAction('actions/checkout')}\n  with:\n    persist-credentials: false`,
    ...installSteps(project),
    ...checkAndBuildSteps(project),
  ],
})}`,
      name: ci,
    },
    {
      content: `name: ${yaml(capitalize(`${title} deploy`.trim()))}

# Deploys when a change lands on ${project.defaultBranch}, or when it's run by hand.${schedule.length > 0 ? '\n# Also deploys when a phase of the release starts: see `phases` in src/lib/site.ts.' : ''}
on:
  push:
    branches: [${project.defaultBranch}]${pathFilter(deploy, options)}
  workflow_dispatch:${scheduleTrigger(schedule)}

permissions:
  contents: read

# One deploy at a time. The next waits for the one before it, instead of stopping it halfway.
concurrency:
  group: ${prefix || 'website'}-production
  cancel-in-progress: false

${job({
  project,
  settings: `deploy:
    name: Build and deploy to Cloudflare Workers
    environment:
      name: production
      url: ${url}`,
  steps: [
    `- ${pinnedAction('actions/checkout')}
  with:
    persist-credentials: false
    # Help pages show when they were last updated, which the build reads from git's history.
    fetch-depth: 0`,
    ...installSteps(project),
    ...checkAndBuildSteps(project),
    `- ${pinnedAction('cloudflare/wrangler-action')}
  with:
    apiToken: \${{ secrets.CLOUDFLARE_SITES_API_TOKEN }}
    accountId: \${{ secrets.CLOUDFLARE_SITES_ACCOUNT_ID }}
    packageManager: ${project.packageManager}${project.path ? `\n    workingDirectory: ${yaml(project.path)}` : ''}
    command: deploy`,
  ],
})}`,
      name: deploy,
    },
  ];
};
