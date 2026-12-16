#!/usr/bin/env node
import { parseArgs } from 'node:util';

import { CliError, failure } from './output.ts';
import { packageJson } from './package-info.ts';

const HELP = `app-site ${packageJson.version}: the shared website kit for Octopus Think's apps

Usage: npx ${packageJson.name} <command>

  new [folder]     Start a new site. Asks for whatever isn't given:
                     --name "Mic Drop"  --url https://getmicdrop.com
                     --phase beta|pre-order|launched|normal
                     --beta-url https://testflight.apple.com/join/…
                     --app-store-url https://apps.apple.com/app/…
                     --platforms iOS,macOS  --tagline "…"  --description "…"
                     --email hi@…  --accent "#2f56c6"  --icon icon.png
                     --package-manager npm|pnpm  --no-install

  actions          Add or update the GitHub Actions workflows that deploy it
                     --check     Only say whether they're up to date
                     --force     Overwrite workflows that have been edited
                     --replace   Delete another workflow that deploys the site
  agents           Add or update the instructions for AI coding agents

  build            Build the site into ./out, with its images and search
  check            Look for mistakes in front matter, redirects and links
  icons            Make the icons and share image from brand/app-icon.png
  add-worker       Add a Cloudflare Worker, for a site that needs an API

Every command but \`new\` runs in the website's folder.`;

const { positionals, values } = (() => {
  try {
    return parseArgs({
      allowNegative: true,
      allowPositionals: true,
      options: {
        accent: { type: 'string' },
        'app-store-url': { type: 'string' },
        'beta-url': { type: 'string' },
        check: { type: 'boolean' },
        description: { type: 'string' },
        email: { type: 'string' },
        force: { type: 'boolean' },
        help: { short: 'h', type: 'boolean' },
        icon: { type: 'string' },
        install: { type: 'boolean' },
        name: { type: 'string' },
        'package-manager': { type: 'string' },
        'package-spec': { type: 'string' },
        phase: { type: 'string' },
        platforms: { type: 'string' },
        replace: { type: 'boolean' },
        tagline: { type: 'string' },
        url: { type: 'string' },
        version: { short: 'v', type: 'boolean' },
      },
    });
  } catch (error) {
    failure((error as Error).message);
    process.exit(1);
  }
})();

const [command, directory] = positionals;
const root = process.cwd();

// Each command is loaded when it's needed, since some of them load a lot.
const commands: Record<string, () => Promise<unknown>> = {
  actions: async () => {
    const { installActions } = await import('./actions.ts');
    const { check, force, replace } = values;
    return installActions({ check, force, replace, root });
  },
  'add-worker': async () => (await import('./worker.ts')).addWorker(root),
  agents: async () => (await import('./agents.ts')).installAgentInstructions(root),
  build: async () => (await import('./build.ts')).build(root),
  check: async () => (await import('./check.ts')).check(root),
  icons: async () => (await import('./icons.ts')).icons(root),
  new: async () =>
    (await import('./new.ts')).createSite({
      ...values,
      appStoreUrl: values['app-store-url'],
      betaUrl: values['beta-url'],
      directory,
      packageManager: values['package-manager'],
      packageSpec: values['package-spec'],
    }),
};

if (values.version) {
  console.log(packageJson.version);
} else if (values.help || !command) {
  console.log(HELP);
} else if (!Object.hasOwn(commands, command)) {
  failure(`There's no command called "${command}".\n\n${HELP}`);
  process.exitCode = 1;
} else {
  try {
    if ((await commands[command]?.()) === false) {
      process.exitCode = 1;
    }
  } catch (error) {
    failure(error instanceof CliError ? error.message : String((error as Error).stack ?? error));
    process.exitCode = 1;
  }
}
