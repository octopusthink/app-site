/** `app-site agents`: writes the site's instructions for AI coding agents. */
import { existsSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { success } from './output.ts';
import { packagePath } from './package-info.ts';
import { requireSite } from './project.ts';

const START = '<!-- app-site:start -->';
const END = '<!-- app-site:end -->';

// Claude Code reads CLAUDE.md, which can include another file. Other agents read AGENTS.md.
const CLAUDE_IMPORT = '@AGENTS.md';

/** Puts the shared instructions into a site's own, replacing the last version of them. */
export const updateInstructions = (existing: string, shared: string): string => {
  const block = `${START}\n${shared.trim()}\n${END}`;
  const start = existing.indexOf(START);
  const end = existing.indexOf(END);
  if (start !== -1 && end > start) {
    return existing.slice(0, start) + block + existing.slice(end + END.length);
  }
  return existing.trim() ? `${block}\n\n${existing.trimStart()}` : `${block}\n`;
};

const readIfExists = (file: string) => (existsSync(file) ? readFileSync(file, 'utf8') : '');

const write = (root: string, name: string, existing: string, content: string) => {
  if (content === existing) {
    success(`${name} is up to date`);
    return;
  }
  writeFileSync(join(root, name), content);
  success(`${existing ? 'Updated' : 'Added'} ${name}`);
};

export const installAgentInstructions = (root: string) => {
  requireSite(root);
  const agentsFile = join(root, 'AGENTS.md');
  const agents = readIfExists(agentsFile);
  const shared = readFileSync(packagePath('templates/AGENTS.md'), 'utf8');
  write(root, 'AGENTS.md', agents, updateInstructions(agents, shared));

  const claudeFile = join(root, 'CLAUDE.md');
  const claude = readIfExists(claudeFile);
  // Some projects link one file to the other.
  const isSameFile =
    existsSync(claudeFile) && realpathSync(claudeFile) === realpathSync(agentsFile);
  if (!isSameFile) {
    const hasImport = claude.split('\n').some((line) => line.trim() === CLAUDE_IMPORT);
    write(
      root,
      'CLAUDE.md',
      claude,
      hasImport ? claude : `${CLAUDE_IMPORT}\n${claude ? `\n${claude}` : ''}`,
    );
  }
};
