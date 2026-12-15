import { spawn } from 'node:child_process';

import { CliError } from './output.ts';

/** Runs a command, showing its output as it goes. Throws if it fails. */
export const run = (command: string, args: string[], cwd: string, env?: NodeJS.ProcessEnv) =>
  new Promise<void>((resolve, reject) => {
    const child = spawn(command, args, { cwd, env: { ...process.env, ...env }, stdio: 'inherit' });
    child.on('error', reject);
    child.on('close', (exitCode, signal) =>
      exitCode === 0
        ? resolve()
        : reject(
            new CliError(
              `\`${[command.split('/').at(-1), ...args].join(' ')}\` ${signal ? `was stopped (${signal})` : `failed (exit code ${exitCode})`}.`,
            ),
          ),
    );
  });
