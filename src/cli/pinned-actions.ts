import { readFileSync } from 'node:fs';

import { packagePath } from './package-info.ts';

export type ActionName =
  | 'actions/cache'
  | 'actions/checkout'
  | 'actions/setup-node'
  | 'cloudflare/wrangler-action'
  | 'pnpm/action-setup';

const pinned = readFileSync(packagePath('templates/pinned-actions/action.yml'), 'utf8');

/** The line that uses an action, at the commit it's pinned to, eg. `uses: actions/checkout@3d3c… # v7.0.1`. */
export const pinnedAction = (action: ActionName): string => {
  const line = pinned.split('\n').find((text) => text.includes(`uses: ${action}@`));
  if (!line) {
    throw new Error(`${action} isn't in templates/pinned-actions/action.yml.`);
  }
  return line.replace(/^[\s-]*/, '');
};
