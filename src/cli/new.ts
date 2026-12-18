/** `app-site new`: starts a new site. */
import { execFileSync } from 'node:child_process';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { basename, dirname, join, relative, resolve, sep } from 'node:path';
import { createInterface } from 'node:readline/promises';

import { applyEdits, modify, parse as parseJsonc } from 'jsonc-parser';
import { parseDocument } from 'yaml';

import { escapeRegExp } from '../escape-regexp.ts';
import { isSitePhase, SITE_PHASES, type SitePhase } from '../phase.ts';
import { defineSite, type Platform } from '../site.ts';
import { installActions, requirePnpmVersion } from './actions.ts';
import { installAgentInstructions } from './agents.ts';
import { APP_ICON, makeIcons, makePlaceholderIcon, requireIcon } from './icons.ts';
import { CliError, code, failure, log, success } from './output.ts';
import { packageJson, packagePath } from './package-info.ts';
import {
  findProject,
  isNodeTooOld,
  type PackageManager,
  type Project,
  readPackageJson,
} from './project.ts';
import { run } from './run.ts';

const PLATFORMS: readonly Platform[] = ['iOS', 'iPadOS', 'macOS', 'tvOS', 'visionOS', 'watchOS'];
const DEFAULT_ACCENT = '#2f56c6';

/** What `app-site new` can be told on the command line. It asks for whatever it needs and isn't. */
export type NewOptions = {
  accent?: string;
  appStoreUrl?: string;
  betaUrl?: string;
  description?: string;
  directory?: string;
  email?: string;
  /** The app's icon, to make the site's icons from. */
  icon?: string;
  install?: boolean;
  name?: string;
  packageManager?: string;
  /** The version of this package to use, for trying one that isn't published. */
  packageSpec?: string;
  phase?: string;
  platforms?: string;
  tagline?: string;
  url?: string;
};

type Answers = {
  accent: string;
  appStoreUrl: string | null;
  betaUrl: string | null;
  description: string;
  directory: string;
  email: string;
  name: string;
  phase: SitePhase;
  platforms: Platform[];
  tagline: string;
  url: string;
};

const parsePlatforms = (value: string): Platform[] =>
  value.split(',').map((name) => {
    const platform = PLATFORMS.find((known) => known.toLowerCase() === name.trim().toLowerCase());
    if (!platform) {
      throw new CliError(`"${name.trim()}" isn't one of ${PLATFORMS.join(', ')}.`);
    }
    return platform;
  });

const parseAccent = (value: string): string => {
  const [, hex] = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(value.trim()) ?? [];
  if (!hex) {
    throw new CliError(`\`--accent\` is a colour like "${DEFAULT_ACCENT}", not "${value}".`);
  }
  return `#${hex}`;
};

const parseUrl = (value: string): string => {
  const url = value.replace(/^(?!https?:\/\/)/, 'https://');
  if (!URL.canParse(url) || !new URL(url).hostname.includes('.')) {
    throw new CliError(`"${value}" isn't a full address, like https://getmicdrop.com.`);
  }
  return url;
};

const parsePhase = (value: string): SitePhase => {
  const phase = value.toLowerCase();
  if (!isSitePhase(phase)) {
    throw new CliError(`The phase is one of ${SITE_PHASES.join(', ')}, not "${value}".`);
  }
  return phase;
};

type Question<T> = {
  /** What the answer is if there isn't one. */
  fallback?: string;
  flag: string;
  given: string | undefined;
  /** Turns the answer into what it means, or throws a `CliError` that says what's wrong with it. */
  parse: (answer: string) => T;
  text: string;
};

const asText = (answer: string) => answer;

const ask = async (options: NewOptions): Promise<Answers> => {
  const terminal =
    process.stdin.isTTY && process.stdout.isTTY
      ? createInterface({ input: process.stdin, output: process.stdout })
      : null;

  // Uses the flag if there is one, then asks. Without a terminal, uses the fallback or stops.
  const answer = async <T>({ fallback, flag, given, parse, text }: Question<T>): Promise<T> => {
    if (given !== undefined) {
      if (!given.trim()) {
        throw new CliError(`${flag} can't be empty.`);
      }
      return parse(given.trim());
    }
    if (!terminal) {
      if (fallback === undefined) {
        throw new CliError(
          `\`app-site new\` needs ${code(flag)}. Run it with ${code('--help')} for the rest.`,
        );
      }
      return parse(fallback);
    }
    for (;;) {
      const reply = await terminal.question(`${text}${fallback ? ` (${fallback})` : ''} `);
      try {
        if (reply.trim() || fallback) {
          return parse(reply.trim() || (fallback as string));
        }
      } catch (error) {
        if (!(error instanceof CliError)) {
          throw error;
        }
        failure(error.message);
      }
    }
  };

  try {
    const name = await answer({
      flag: '--name',
      given: options.name,
      parse: asText,
      text: 'What’s the app called?',
    });
    const url = await answer({
      flag: '--url',
      given: options.url,
      parse: (value) => parseUrl(value).replace(/\/+$/, ''),
      text: 'What’s the site’s address, like https://getmicdrop.com?',
    });
    const domain = new URL(url).host;
    const tagline = await answer({
      fallback: 'TODO: what the app is, in a few words',
      flag: '--tagline',
      given: options.tagline,
      parse: asText,
      text: 'What is it, in a few words?',
    });
    const phase = await answer({
      fallback: 'beta',
      flag: '--phase',
      given: options.phase,
      parse: parsePhase,
      text: 'Where is it in its release? beta/pre-order/launched/normal',
    });
    // Only the one for the site's phase is needed, but the other is used if it's given.
    const betaUrl =
      phase === 'beta' || options.betaUrl
        ? await answer({
            flag: '--beta-url',
            given: options.betaUrl,
            parse: parseUrl,
            text: 'Where do people join the beta, like https://testflight.apple.com/join/…?',
          })
        : null;
    const appStoreUrl =
      phase !== 'beta' || options.appStoreUrl
        ? await answer({
            flag: '--app-store-url',
            given: options.appStoreUrl,
            parse: parseUrl,
            text: 'What’s its App Store page, like https://apps.apple.com/app/…?',
          })
        : null;
    const platforms = await answer({
      fallback: 'iOS',
      flag: '--platforms',
      given: options.platforms,
      parse: parsePlatforms,
      text: `What does it run on, with commas between them? ${PLATFORMS.join(', ')}`,
    });
    const email = await answer({
      fallback: `hi@${domain}`,
      flag: '--email',
      given: options.email,
      parse: asText,
      text: 'Where can people email for help?',
    });
    const directory = await answer({
      fallback: domain,
      flag: 'a folder',
      given: options.directory,
      parse: asText,
      text: 'Which folder should the site go in?',
    });

    return {
      accent: parseAccent(options.accent ?? DEFAULT_ACCENT),
      appStoreUrl,
      betaUrl,
      description:
        options.description?.trim() || 'TODO: what the app does for people, in a sentence or two.',
      directory,
      email,
      name,
      phase,
      platforms,
      tagline,
      url,
    };
  } catch (error) {
    // Ctrl+C or Ctrl+D.
    throw (error as Error).name === 'AbortError'
      ? new CliError('Stopped. Nothing was made.')
      : error;
  } finally {
    terminal?.close();
  }
};

/** Fills in a template: `{{name}}` with text, and `{{json name}}` with it as a JavaScript value. */
export const fillTemplate = (template: string, values: Record<string, unknown>): string =>
  template.replace(/\{\{(json )?(\w+)\}\}/g, (_, json, key: string) => {
    if (!(key in values)) {
      throw new Error(`There's no value for {{${key}}} in a template.`);
    }
    return json ? JSON.stringify(values[key]).replaceAll('","', '", "') : String(values[key]);
  });

const copyTemplate = (from: string, to: string, values: Record<string, unknown>) => {
  for (const entry of readdirSync(from, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) {
      continue;
    }
    const source = join(entry.parentPath, entry.name);
    // npm leaves .gitignore files out of packages, so the template's has another name.
    const target = join(to, relative(from, source).replace(/_gitignore$/, '.gitignore'));
    mkdirSync(dirname(target), { recursive: true });
    const isPage = target.endsWith('.mdx');
    if (isPage) {
      copyFileSync(source, target);
    } else {
      writeFileSync(target, fillTemplate(readFileSync(source, 'utf8'), values));
    }
  }
};

const sitePackageJson = ({
  description,
  name,
  packageManager,
  packageSpec,
  pinPackageManager,
}: {
  description: string;
  name: string;
  packageManager: PackageManager;
  packageSpec: string;
  pinPackageManager: string | null;
}) => {
  const { devDependencies, peerDependencies } = packageJson;
  const version = (dependency: string) =>
    devDependencies[dependency] ?? peerDependencies[dependency];
  const script = (name: string) => `${packageManager} run ${name}`;
  const versions = (dependencies: string[]) =>
    Object.fromEntries(dependencies.map((dependency) => [dependency, version(dependency)]));

  return {
    name,
    version: '0.1.0',
    private: true,
    description,
    author: 'Octopus Think Ltd.',
    ...(pinPackageManager && { packageManager: pinPackageManager }),
    engines: { node: '>=22.18' },
    scripts: {
      build: 'app-site build',
      deploy: `${script('build')} && wrangler deploy`,
      dev: 'next dev',
      format: 'biome check --write .',
      icons: 'app-site icons',
      lint: 'biome check . && app-site check',
      preview: `${script('build')} && wrangler dev`,
      typecheck: 'next typegen && tsc --noEmit',
    },
    dependencies: {
      [packageJson.name]: packageSpec,
      ...versions(['next', 'react', 'react-dom']),
    },
    devDependencies: versions([
      '@biomejs/biome',
      '@tailwindcss/postcss',
      '@types/mdx',
      '@types/node',
      '@types/react',
      '@types/react-dom',
      'tailwindcss',
      'typescript',
      'wrangler',
    ]),
  };
};

const toPackageManager = (value: string): PackageManager => {
  if (value !== 'npm' && value !== 'pnpm') {
    throw new CliError(`This works with npm and pnpm, not ${value}.`);
  }
  return value;
};

// Whether this was started by pnpm, which says so like "pnpm/10.2.0 npm/? node/v22.18.0 …".
const isRunByPnpm = () => process.env.npm_config_user_agent?.startsWith('pnpm/') ?? false;

// The version of pnpm that's installed, for GitHub Actions to use the same one.
const pnpmVersion = () => {
  try {
    return execFileSync('pnpm', ['--version'], { encoding: 'utf8' }).trim();
  } catch {
    throw new CliError('pnpm needs to be installed first: https://pnpm.io/installation.');
  }
};

const PNPM_WORKSPACE_FILE = 'pnpm-workspace.yaml';

const readPnpmWorkspace = (folder: string) => {
  const file = join(folder, PNPM_WORKSPACE_FILE);
  return parseDocument(existsSync(file) ? readFileSync(file, 'utf8') : '');
};

// pnpm only runs the install scripts of packages it's told to, and stops if it isn't told about one.
// Wrangler needs these two. Keeps what's in the file, including a decision about either of them.
const allowInstallScripts = (folder: string) => {
  const file = join(folder, PNPM_WORKSPACE_FILE);
  const existing = existsSync(file) ? readFileSync(file, 'utf8') : '';
  const workspace = parseDocument(existing);
  const missing = ['esbuild', 'workerd'].filter((name) => !workspace.hasIn(['allowBuilds', name]));
  if (missing.length === 0) {
    return;
  }

  if (workspace.has('allowBuilds')) {
    if (!workspace.get('allowBuilds')) {
      workspace.set('allowBuilds', workspace.createNode({}));
    }
    for (const name of missing) {
      workspace.setIn(['allowBuilds', name], true);
    }
    writeFileSync(file, workspace.toString({ flowCollectionPadding: false, lineWidth: 0 }));
  } else {
    // Adding to the end leaves the rest of the file as it was written.
    const start = existing.trim() ? `${existing.trimEnd()}\n\n` : '';
    const lines = missing.map((name) => `  ${name}: true\n`).join('');
    writeFileSync(
      file,
      `${start}# The packages that can run a script when they're installed.\nallowBuilds:\n${lines}`,
    );
  }
  success(`Let ${missing.join(' and ')} run their install scripts, in ${PNPM_WORKSPACE_FILE}`);
};

// `{apps,packages}/*` as `apps/*` and `packages/*`.
const expandBraces = (pattern: string): string[] => {
  const [, before, choices, after] = /^(.*?)\{([^{}]*)\}(.*)$/.exec(pattern) ?? [];
  return choices === undefined
    ? [pattern]
    : choices.split(',').flatMap((choice) => expandBraces(`${before}${choice}${after}`));
};

/** Whether a folder is one of a project's workspaces, by patterns like `apps/*` and `!apps/old`. */
export const matchesWorkspaces = (patterns: readonly string[], path: string): boolean => {
  const matches = (pattern: string) =>
    new RegExp(
      `^${pattern
        .replace(/^\.\//, '')
        .replace(/\/$/, '')
        .split(/(\*\*|\*)/)
        .map((part) => (part === '**' ? '.*' : part === '*' ? '[^/]*' : escapeRegExp(part)))
        .join('')}$`,
    ).test(path);
  const expanded = patterns.flatMap(expandBraces);
  const excluded = expanded.filter((pattern) => pattern.startsWith('!'));
  return (
    expanded.some((pattern) => !pattern.startsWith('!') && matches(pattern)) &&
    !excluded.some((pattern) => matches(pattern.slice(1)))
  );
};

const isWorkspace = ({ packageManager, path, repoRoot }: Project) => {
  const workspaces = readPackageJson(repoRoot)?.workspaces;
  const patterns =
    packageManager === 'pnpm'
      ? readPnpmWorkspace(repoRoot).toJS()?.packages
      : Array.isArray(workspaces)
        ? workspaces
        : workspaces?.packages;
  return path !== '' && matchesWorkspaces((patterns ?? []).map(String), path);
};

// The Biome settings of the project around the site, if it has any.
const findOuterBiome = ({ path, repoRoot }: Project): string | undefined =>
  path
    .split('/')
    .filter(Boolean)
    .flatMap((_, index, parts) =>
      ['biome.json', 'biome.jsonc'].map((name) => join(repoRoot, ...parts.slice(0, index), name)),
    )
    .reverse()
    .find((file) => existsSync(file));

// The site has Biome settings of its own, which the project's Biome might not be able to read: it
// could be an older version, or be run without the site's packages installed. So it skips the site.
const skipInBiome = (file: string, root: string) => {
  const path = relative(dirname(file), root).split(sep).join('/');
  const config = readFileSync(file, 'utf8');
  const { $schema = '', files = {}, organizeImports } = parseJsonc(config) ?? {};
  // Biome 1 lists what to skip in a setting of its own.
  const isVersion1 =
    organizeImports !== undefined || Boolean(files.ignore) || /\/schemas\/1\./.test($schema);
  const [setting, value] = isVersion1
    ? ['ignore', [...(files.ignore ?? []), path]]
    : ['includes', [...(files.includes ?? ['**']), `!${path}`]];
  const edits = modify(config, ['files', setting], value, {
    formattingOptions: { insertSpaces: !/^\t/m.test(config), tabSize: 2 },
  });
  writeFileSync(file, applyEdits(config, edits));
  success(`Made the project's ${basename(file)} skip ${path}, which has settings of its own`);
};

// The nearest folder that exists, to look for a repository from.
const existingParent = (folder: string): string =>
  existsSync(folder) ? folder : existingParent(dirname(folder));

export const createSite = async (options: NewOptions) => {
  // Everything that could be wrong is checked before any files are written.
  const answers = await ask(options);
  const root = resolve(answers.directory);
  if (existsSync(root) && readdirSync(root).some((name) => name !== '.git')) {
    throw new CliError(`${answers.directory} isn't empty.`);
  }
  if (options.icon) {
    await requireIcon(resolve(options.icon), options.icon);
  }
  const { appStoreUrl, betaUrl } = answers;
  const site = (() => {
    try {
      return defineSite({
        app: {
          platforms: answers.platforms as [Platform, ...Platform[]],
          ...(appStoreUrl && { appStoreUrl }),
        },
        ...(betaUrl && { beta: { joinUrl: betaUrl } }),
        description: answers.description,
        email: answers.email,
        name: answers.name,
        phase: answers.phase,
        tagline: answers.tagline,
        url: answers.url,
      });
    } catch (error) {
      throw new CliError((error as Error).message);
    }
  })();

  // A site inside another project uses the same package manager.
  const surroundings = findProject(existingParent(root));
  const packageManager = toPackageManager(
    options.packageManager ??
      (surroundings.isInRepository && surroundings.hasPackageManager
        ? surroundings.packageManager
        : isRunByPnpm()
          ? 'pnpm'
          : 'npm'),
  );
  const path = surroundings.isInRepository
    ? relative(surroundings.repoRoot, root).split(sep).join('/')
    : '';
  const project: Project = { ...surroundings, packageManager, path, root };
  const isInWorkspace = isWorkspace(project);
  if (isInWorkspace) {
    requirePnpmVersion({ ...project, installPath: '' });
  }
  // In a bigger project, it's the project's package.json that says.
  const pinPackageManager =
    packageManager === 'pnpm' && !isInWorkspace ? `pnpm@${pnpmVersion()}` : null;

  const workerName = site.domain.replace(/[^a-z0-9]+/gi, '-').toLowerCase();
  mkdirSync(root, { recursive: true });
  copyTemplate(packagePath('templates/site'), root, {
    ...answers,
    appStoreUrl: appStoreUrl
      ? `    appStoreUrl: ${JSON.stringify(appStoreUrl)},`
      : '    // Add `appStoreUrl` when the app has an App Store page.',
    beta: betaUrl
      ? `  // The beta. It's safe to leave this here after launch.\n  beta: {\n    joinUrl: ${JSON.stringify(betaUrl)},\n  },`
      : '  // To run a beta, add `beta: { joinUrl: "…" }` and set `phase` to "beta".',
    date: new Date().toISOString().slice(0, 10),
    branch: project.isInRepository ? project.defaultBranch : 'main',
    domain: site.domain,
    pm: packageManager,
    updateCommand: packageManager === 'pnpm' ? 'pnpm add' : 'npm install',
    workerName,
  });

  writeFileSync(
    join(root, 'package.json'),
    `${JSON.stringify(
      sitePackageJson({
        description: `Website for ${answers.name}`,
        name: workerName,
        packageManager,
        packageSpec: options.packageSpec ?? `^${packageJson.version}`,
        pinPackageManager,
      }),
      null,
      2,
    )}\n`,
  );

  mkdirSync(join(root, 'brand'));
  const icon = join(root, APP_ICON);
  if (options.icon) {
    copyFileSync(resolve(options.icon), icon);
  } else {
    await makePlaceholderIcon(icon, answers.name, answers.accent);
  }
  await makeIcons(root, site);

  if (!project.nodeVersionFile || isNodeTooOld(project)) {
    writeFileSync(join(root, '.nvmrc'), '22\n');
  }
  const installRoot = isInWorkspace ? project.repoRoot : root;
  if (packageManager === 'pnpm') {
    allowInstallScripts(installRoot);
  }
  const outerBiome = findOuterBiome(project);
  if (outerBiome) {
    skipInBiome(outerBiome, root);
  }
  installAgentInstructions(root);
  success(`Made ${basename(root)}. Its email address is ${answers.email}.`);

  const runScript = (name: string) => `${packageManager} run ${name}`;
  // A new workspace is never in the lockfile, which pnpm won't change by itself where CI is set.
  const install = packageManager === 'pnpm' ? ['install', '--no-frozen-lockfile'] : ['install'];
  const steps = [
    `cd ${JSON.stringify(relative(process.cwd(), root) || '.').replace(/^"([\w./-]+)"$/, '$1')}`,
    `${packageManager} ${install.join(' ')}`,
    runScript('format'),
    'npx @octopusthink/app-site actions',
  ];
  const list = (commands: string[]) => commands.map((command) => `  ${code(command)}`).join('\n');

  if (options.install === false) {
    log(`\nTo finish, run:\n${list(steps)}`);
  } else {
    try {
      await run(packageManager, install, installRoot);
      await run(packageManager, ['run', 'format'], root);
    } catch (error) {
      throw new CliError(
        `${(error as Error).message}\n\nThe site's files are all there. To finish, fix that, then run:\n${list(steps)}`,
      );
    }
    try {
      // This needs the site's dependencies, to read its configuration.
      await installActions({ root });
    } catch (error) {
      throw new CliError(
        `${(error as Error).message}\n\nThe site is ready, apart from its workflows. To add them, run:\n${list(
          [
            steps[0] as string,
            `npx @octopusthink/app-site actions${/--(force|replace)/.exec((error as Error).message)?.[0].replace(/^/, ' ') ?? ''}`,
          ],
        )}`,
      );
    }
    log(`\nTo see it, run:\n${list([steps[0] as string, runScript('dev')])}`);
  }
  log(`\n${code(runScript('lint'))} lists every TODO that's left to fill in.`);
};
