/** Finds the workflows in a repository that already deploy a site. */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, posix } from 'node:path';
import { parse } from 'yaml';

type Step = {
  run?: string;
  uses?: string;
  with?: { command?: string; workingDirectory?: string };
  'working-directory'?: string;
};

type Defaults = { run?: { 'working-directory'?: string } };
type Job = { defaults?: Defaults; needs?: string | string[]; steps?: Step[]; uses?: string };
type Workflow = {
  defaults?: Defaults;
  jobs?: Record<string, Job>;
  on?: string | string[] | Record<string, unknown>;
};

export type SiteFolder = {
  /** The site's name in its package.json, which a command can use instead of its folder. */
  name?: string;
  /** The site's folder in the repository. Empty if it's the whole repository. */
  path: string;
};

const cleanFolder = (folder = '') => {
  const cleaned = posix.normalize(folder.trim().replace(/^["']|["']$/g, '') || '.');
  return cleaned.replace(/\/$/, '').replace(/^\.$/, '');
};

const DEPLOY_COMMAND =
  /\bwrangler(@\S+)?\s+(\S+\s+)*?deploy\b|\b(npm|pnpm|yarn)\s+(.*\s)?deploy(?![\w:-])/;
const FOLDER_FLAG = /\s(?:--workspace|-w|--filter|-F|--prefix|-C|--dir|--cwd)(?:=|\s+)(\S+)/;
const CONFIG_FLAG = /\s(?:--config|-c)(?:=|\s+)(\S+)/;
const INSTALL_COMMAND = /^\s*(npm (ci|i|install)|pnpm (i|install)|corepack enable)\b[^&|;]*$/;

// Actions that only get things ready. Any other might be the point of the workflow.
const SETUP_ACTION = /^(actions|pnpm)\//;

type Command = { folder: string; isDeploy: boolean; isInstall: boolean };

// Each command in a step, and the folder it's about.
const commandsIn = (step: Step, defaultFolder: string, site: SiteFolder): Command[] => {
  const isWrangler = step.uses?.startsWith('cloudflare/wrangler-action@');
  const script = isWrangler ? `wrangler ${step.with?.command ?? 'deploy'}` : (step.run ?? '');
  let current = cleanFolder(
    isWrangler ? step.with?.workingDirectory : (step['working-directory'] ?? defaultFolder),
  );

  return script
    .split(/\n|&&|;/)
    .filter((text) => text.trim() && !text.trim().startsWith('#'))
    .flatMap((text) => {
      const [, target] = /^\s*cd\s+(.+)/.exec(text) ?? [];
      if (target) {
        current = cleanFolder(posix.join(current || '.', cleanFolder(target) || '.'));
        return [];
      }
      const [, flag] = FOLDER_FLAG.exec(text) ?? [];
      const [, config] = CONFIG_FLAG.exec(text) ?? [];
      const named = cleanFolder(flag);
      const inCurrent = (path: string) => cleanFolder(posix.join(current || '.', path));
      return [
        {
          folder: named
            ? named === site.name
              ? site.path
              : inCurrent(named)
            : config
              ? inCurrent(posix.dirname(cleanFolder(config)))
              : current,
          isDeploy: DEPLOY_COMMAND.test(text) && !text.includes('--dry-run'),
          isInstall: INSTALL_COMMAND.test(text),
        },
      ];
    });
};

const triggersOf = ({ on }: Workflow): string[] =>
  typeof on === 'string' ? [on] : Array.isArray(on) ? on : Object.keys(on ?? {});

const DEPLOY_TRIGGERS = ['push', 'workflow_dispatch'];

export type OtherDeploy = {
  /**
   * Whether deploying this site is all the workflow does, so that nothing else is lost with it. If
   * there's any doubt, it isn't.
   */
  isOnlyThis: boolean;
  /** The jobs that deploy the site. */
  jobs: string[];
  name: string;
};

/** The workflows in a folder that deploy a site, except for the ones named in `ours`. */
export const findOtherDeploys = (
  folder: string,
  site: SiteFolder,
  ours: readonly string[],
): OtherDeploy[] =>
  (existsSync(folder) ? readdirSync(folder) : []).flatMap((name) => {
    if (!/\.ya?ml$/.test(name) || ours.includes(name)) {
      return [];
    }
    let workflow: Workflow | null;
    try {
      workflow = parse(readFileSync(join(folder, name), 'utf8')) as Workflow | null;
    } catch {
      return [];
    }
    if (!workflow?.jobs) {
      return [];
    }

    const jobs = Object.entries(workflow.jobs).map(([id, job]) => {
      const defaults = job.defaults?.run ?? workflow.defaults?.run;
      const steps = (job.steps ?? []).map((step) => ({
        commands: commandsIn(step, defaults?.['working-directory'] ?? '', site),
        isSetup: SETUP_ACTION.test(step.uses ?? ''),
      }));
      return {
        deploysSite: steps.some(({ commands }) =>
          commands.some(({ folder: path, isDeploy }) => isDeploy && path === site.path),
        ),
        id,
        isOnlyThis:
          !job.uses &&
          steps.every(
            ({ commands, isSetup }) =>
              isSetup ||
              (commands.length > 0 &&
                commands.every((command) => command.isInstall || command.folder === site.path)),
          ),
      };
    });

    const deploying = jobs.filter(({ deploysSite }) => deploysSite);
    // A job that only runs for the deploy, like its tests, is part of it.
    const related = new Set(deploying.map(({ id }) => id));
    for (const id of related) {
      for (const needed of [workflow.jobs[id]?.needs ?? []].flat()) {
        related.add(needed);
      }
    }
    return deploying.length === 0
      ? []
      : [
          {
            isOnlyThis:
              jobs.every(({ id, isOnlyThis }) => isOnlyThis && related.has(id)) &&
              triggersOf(workflow).every((trigger) => DEPLOY_TRIGGERS.includes(trigger)),
            jobs: deploying.map(({ id }) => id),
            name,
          },
        ];
  });
