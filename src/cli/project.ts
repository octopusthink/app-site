/** Works out where a site is, and how the repository around it is set up. */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

import type { SitePhase } from '../phase.ts';
import type { Site } from '../site.ts';
import { CliError } from './output.ts';

export type PackageManager = 'npm' | 'pnpm';

const LOCKFILES: Record<PackageManager, string> = {
  npm: 'package-lock.json',
  pnpm: 'pnpm-lock.yaml',
};

const UNSUPPORTED_LOCKFILES = ['yarn.lock', 'bun.lock', 'bun.lockb'];

export type Project = {
  /** The site's folder. */
  root: string;
  /** The repository's folder, or the site's if it isn't in one. */
  repoRoot: string;
  /** Where the site is in the repository, eg. `apps/website`. Empty if it's the whole repository. */
  path: string;
  packageManager: PackageManager;
  /** Whether a lockfile or package.json said which package manager to use. */
  hasPackageManager: boolean;
  lockfile: string;
  /** Where dependencies are installed from: the folder with the lockfile, in the repository. */
  installPath: string;
  /** The file that says which version of Node to use, in the repository. */
  nodeVersionFile: string | null;
  /** Whether it's in a git repository. */
  isInRepository: boolean;
  /** The branch that's deployed. */
  defaultBranch: string;
};

const git = (cwd: string, ...args: string[]) => {
  try {
    return execFileSync('git', args, {
      cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    return null;
  }
};

// The folders from `from` up to and including `to`.
const foldersUpTo = (from: string, to: string) => {
  const folders = [from];
  for (let folder = from; folder !== to && folder !== dirname(folder); ) {
    folder = dirname(folder);
    folders.push(folder);
  }
  return folders;
};

const toPosix = (path: string) => path.split(sep).join('/');

export type PackageJson = {
  'app-site'?: { workflowPaths?: string[] };
  name?: string;
  packageManager?: string;
  workspaces?: string[] | { packages?: string[] };
};

export const readPackageJson = (folder: string): PackageJson | null => {
  const file = join(folder, 'package.json');
  return existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as PackageJson) : null;
};

// The repository's main branch. Git only knows which one that is after a clone or a fetch, so a new
// repository goes by the usual names.
const findDefaultBranch = (root: string): string => {
  const remoteHead = git(root, 'symbolic-ref', '--short', 'refs/remotes/origin/HEAD');
  if (remoteHead) {
    return remoteHead.replace(/^origin\//, '');
  }
  const branches = (git(root, 'branch', '--all', '--format=%(refname:lstrip=-1)') ?? '').split(
    '\n',
  );
  const usual = ['main', 'master'].find((name) => branches.includes(name));
  // Without any commits there are no branches yet, only the name of the first one.
  return usual ?? (git(root, 'symbolic-ref', '--short', 'HEAD') || 'main');
};

const MIN_NODE = { major: 22, minor: 18 };

/** Whether a repository's Node version can't run this. One like `lts/*` is taken to be fine. */
export const isNodeTooOld = ({ nodeVersionFile, repoRoot }: Project): boolean => {
  if (!nodeVersionFile) {
    return false;
  }
  const version = readFileSync(join(repoRoot, nodeVersionFile), 'utf8').trim();
  const [, major, minor] = /^v?(\d+)(?:\.(\d+))?/.exec(version) ?? [];
  return (
    major !== undefined &&
    (Number(major) < MIN_NODE.major ||
      (Number(major) === MIN_NODE.major && Number(minor ?? MIN_NODE.minor) < MIN_NODE.minor))
  );
};

export const findProject = (root: string): Project => {
  // Git resolves links in its path, so ask it for the site's place in the repository instead of
  // comparing the two.
  const prefix = git(root, 'rev-parse', '--show-prefix');
  const path = prefix?.replace(/\/$/, '') ?? '';
  const repoRoot = path ? path.split('/').reduce((folder) => dirname(folder), root) : root;

  const folders = foldersUpTo(root, repoRoot);
  const findUp = (name: string) => folders.find((folder) => existsSync(join(folder, name)));

  const unsupported = UNSUPPORTED_LOCKFILES.find(findUp);
  if (unsupported) {
    throw new CliError(`This works with npm and pnpm, but there's a ${unsupported} here.`);
  }

  const managers: PackageManager[] = ['npm', 'pnpm'];
  // The nearest lockfile, in case a site has its own inside a bigger project.
  const [nearest] = managers
    .map((packageManager) => ({ folder: findUp(LOCKFILES[packageManager]), packageManager }))
    .filter((found): found is { folder: string; packageManager: PackageManager } => !!found.folder)
    .toSorted((a, b) => folders.indexOf(a.folder) - folders.indexOf(b.folder));
  const declared =
    folders.map((folder) => readPackageJson(folder)?.packageManager?.split('@')[0]).find(Boolean) ??
    (findUp('pnpm-workspace.yaml') && 'pnpm');
  const packageManager = nearest?.packageManager ?? (declared === 'pnpm' ? 'pnpm' : 'npm');

  const nodeVersionFolder = folders.find((folder) =>
    ['.nvmrc', '.node-version'].some((name) => existsSync(join(folder, name))),
  );
  const nodeVersionFile =
    nodeVersionFolder &&
    join(
      nodeVersionFolder,
      existsSync(join(nodeVersionFolder, '.nvmrc')) ? '.nvmrc' : '.node-version',
    );

  return {
    defaultBranch: findDefaultBranch(root),
    hasPackageManager: Boolean(nearest ?? declared),
    installPath: toPosix(relative(repoRoot, nearest?.folder ?? root)),
    isInRepository: prefix !== null,
    lockfile: LOCKFILES[packageManager],
    nodeVersionFile: nodeVersionFile ? toPosix(relative(repoRoot, nodeVersionFile)) : null,
    packageManager,
    path,
    repoRoot,
    root,
  };
};

const SITE_FILE = 'src/lib/site.ts';

/** Stops unless this is a site's folder. */
export const requireSite = (root: string) => {
  if (!existsSync(join(root, SITE_FILE))) {
    throw new CliError(`There's no ${SITE_FILE} here. Run this from the website's folder.`);
  }
};

// Node can read a site's TypeScript configuration as it is, but warns that it's experimental, and
// that the site's package.json doesn't say it's an ES module. Neither matters here.
const ignoreLoadingWarnings = () => {
  const emitWarning = process.emitWarning.bind(process) as (...args: unknown[]) => void;
  process.emitWarning = ((warning: string | Error, ...rest: unknown[]) => {
    if (!/Type Stripping|Module type of/.test(String(warning))) {
      emitWarning(warning, ...rest);
    }
  }) as typeof process.emitWarning;
};

/** A site's configuration, from src/lib/site.ts, for the phase it's in or for another one. */
export const loadSite = async (root: string, phase?: SitePhase): Promise<Site> => {
  requireSite(root);
  const file = join(root, SITE_FILE);

  ignoreLoadingWarnings();
  const url = pathToFileURL(file);
  const environment = process.env.SITE_PHASE;
  if (phase) {
    // Node only runs a file once, unless its URL is different.
    url.searchParams.set('phase', phase);
    process.env.SITE_PHASE = phase;
  }
  let module: { site?: Site };
  try {
    module = (await import(url.href)) as { site?: Site };
  } catch (error) {
    throw new CliError(
      `Couldn't read ${SITE_FILE}: ${(error as Error).message}\nIt can only import packages, not other files in the site.`,
    );
  } finally {
    if (environment === undefined) {
      delete process.env.SITE_PHASE;
    } else {
      process.env.SITE_PHASE = environment;
    }
  }
  if (!module.site) {
    throw new CliError(`${SITE_FILE} needs to export \`site\`, made with defineSite().`);
  }
  return module.site;
};
