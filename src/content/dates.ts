import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export type PageDates = {
  /** When the page's file was first committed (ISO 8601), if known. */
  firstCommitted: string | null;
  /** When the page's file was last committed (ISO 8601), if known. */
  lastCommitted: string | null;
};

const NO_DATES: PageDates = { firstCommitted: null, lastCommitted: null };

const git = (args: string[]) =>
  execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });

// A shallow clone (like a default CI checkout) would give every page the latest commit's date.
const hasFullHistory = () => {
  try {
    return git(['rev-parse', '--is-shallow-repository']).trim() === 'false';
  } catch {
    return false;
  }
};

// Commits that changed files without changing what they say, like a reformat. Git and GitHub skip
// the ones in this file when they show who last changed a line.
const readIgnoredCommits = (): ReadonlySet<string> => {
  const file = join(git(['rev-parse', '--show-toplevel']).trim(), '.git-blame-ignore-revs');
  return new Set(existsSync(file) ? readFileSync(file, 'utf8').match(/^[0-9a-f]{40}/gm) : []);
};

let fullHistory: boolean | undefined;
let ignoredCommits: ReadonlySet<string> | undefined;

// Dates only change with a commit, so each file's are looked up once.
const cache = new Map<string, PageDates>();

/**
 * When a file was first and last committed, following renames. A file that hasn't been committed
 * has neither, and nor does any file without git's full history.
 *
 * Commits listed in the repository's `.git-blame-ignore-revs` don't count, unless there are no others.
 */
export const pageDates = (file: string): PageDates => {
  fullHistory ??= hasFullHistory();
  if (!fullHistory) {
    return NO_DATES;
  }

  let dates = cache.get(file);
  if (!dates) {
    try {
      ignoredCommits ??= readIgnoredCommits();
      const ignored = ignoredCommits;
      const commits = git(['log', '--follow', '--format=%H %aI', '--', file])
        .split('\n')
        .filter(Boolean)
        .map((line) => line.split(' ') as [commit: string, date: string]);
      const counted = commits.filter(([commit]) => !ignored.has(commit));
      const all = (counted.length > 0 ? counted : commits).map(([, date]) => date);
      dates = { firstCommitted: all.at(-1) ?? null, lastCommitted: all.at(0) ?? null };
    } catch {
      dates = NO_DATES;
    }
    cache.set(file, dates);
  }
  return dates;
};
