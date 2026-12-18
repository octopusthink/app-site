// Writes CHANGELOG.md from the repository's conventional commits.
//
//   node scripts/changelog.ts                  Adds new versions and refreshes "Unreleased".
//   node scripts/changelog.ts --next 1.2.0     Puts unreleased commits under 1.2.0, dated today.
//   node scripts/changelog.ts --rebuild        Writes every version again, losing hand edits.
//   node scripts/changelog.ts --check          Fails if CHANGELOG.md is out of date.
//   node scripts/changelog.ts --notes 1.2.0    Prints a version's notes, for a GitHub release.
//
// A version's section is kept as it is once it's in CHANGELOG.md, so it can be edited by hand.
// Only "Unreleased", and the version given with --next, are written again each time.

import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export interface Commit {
  hash: string;
  subject: string;
  body: string;
}

export interface Release {
  version: string;
  /** YYYY-MM-DD, or undefined for unreleased commits. */
  date?: string;
  commits: Commit[];
}

export interface Entry {
  section: Section;
  text: string;
  details: string[];
  pr?: number;
  hash: string;
}

export const SECTIONS = [
  'Breaking changes',
  'Added',
  'Changed',
  'Fixed',
  'Documentation',
  'Dependencies',
] as const;
export type Section = (typeof SECTIONS)[number];

export const UNRELEASED = 'Unreleased';
const VERSION = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;
const HEADER = `# Changelog

Notable changes to \`@octopusthink/app-site\`. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

This file is written by \`npm run changelog\` from commit messages. Edit a released version's notes here if they need it: the script leaves them alone.
`;

/** Reads a conventional commit into a changelog entry, or undefined if it doesn't belong in one. */
export function toEntry(commit: Commit, pr?: number): Entry | undefined {
  const match = /^(\w+)(?:\(([^)]*)\))?(!)?: (.+)$/.exec(commit.subject.trim());
  if (!match) return undefined;
  const [, type = '', scope = '', bang, description = ''] = match;
  const breaking = Boolean(bang) || /^BREAKING[ -]CHANGE:/m.test(commit.body);
  const deps = /^deps(-dev)?$/.test(scope) && (type === 'build' || type === 'chore');

  let section: Section | undefined;
  if (breaking) section = 'Breaking changes';
  else if (deps) section = 'Dependencies';
  else if (type === 'feat') section = 'Added';
  else if (type === 'fix') section = 'Fixed';
  else if (type === 'perf' || type === 'refactor' || type === 'revert') section = 'Changed';
  else if (type === 'docs') section = 'Documentation';
  if (!section) return undefined;

  return {
    section,
    text: capitalise(description.trim()),
    // Dependabot's bodies list links to release notes, which say nothing about this package.
    details: deps ? [] : bullets(commit.body),
    pr,
    hash: commit.hash,
  };
}

/** The top-level list items in a commit body, with their wrapped lines joined. */
export function bullets(body: string): string[] {
  const items: string[] = [];
  let current: string | undefined;
  for (const line of body.split('\n')) {
    if (/^[-*] /.test(line)) {
      if (current !== undefined) items.push(current);
      current = line.slice(2).trim();
    } else if (current !== undefined && /^\s{2,}\S/.test(line)) {
      current += ` ${line.trim()}`;
    } else {
      if (current !== undefined) items.push(current);
      current = undefined;
    }
  }
  if (current !== undefined) items.push(current);
  return items;
}

/** Draws one version's section, with no heading. */
export function renderNotes(entries: Entry[], repo: string): string {
  const parts: string[] = [];
  for (const section of SECTIONS) {
    const inSection = entries.filter((entry) => entry.section === section);
    if (inSection.length === 0) continue;
    const lines = inSection.map((entry) => {
      const link = entry.pr
        ? `([#${entry.pr}](${repo}/pull/${entry.pr}))`
        : `([${entry.hash.slice(0, 7)}](${repo}/commit/${entry.hash}))`;
      const details = entry.details.map((detail) => `\n  - ${detail}`).join('');
      return `- ${entry.text} ${link}${details}`;
    });
    parts.push(`### ${section}\n\n${lines.join('\n')}`);
  }
  return parts.length > 0 ? `${parts.join('\n\n')}\n` : '';
}

export function heading(version: string, date?: string): string {
  return date ? `## [${version}] - ${date}` : `## [${version}]`;
}

/** Splits a changelog into its version sections, keyed by version, each starting with its heading. */
export function parseSections(changelog: string): Map<string, string> {
  const sections = new Map<string, string>();
  const parts = changelog.split(/^(?=## \[)/m).slice(1);
  for (const part of parts) {
    const version = /^## \[([^\]]+)\]/.exec(part)?.[1];
    if (!version) continue;
    // Drop the link definitions at the end of the file, which are written again.
    const text = part.replace(/^\[[^\]]+\]: .*$/gm, '').trimEnd();
    sections.set(version, `${text}\n`);
  }
  return sections;
}

/** Writes the whole changelog. Releases are newest first, and "Unreleased" may be among them. */
export function renderChangelog(
  releases: Release[],
  prs: Map<string, number>,
  repo: string,
  existing: Map<string, string>,
  regenerate: Set<string>,
): string {
  const sections: string[] = [];
  for (const release of releases) {
    const kept = existing.get(release.version);
    if (kept && !regenerate.has(release.version)) {
      sections.push(kept);
      continue;
    }
    const entries = release.commits
      .map((commit) => toEntry(commit, prs.get(commit.hash)))
      .filter((entry) => entry !== undefined);
    const notes = renderNotes(entries, repo);
    if (release.version === UNRELEASED && !notes) continue;
    sections.push(`${heading(release.version, release.date)}\n\n${notes || 'Nothing to note.\n'}`);
  }

  const versions = releases.map((release) => release.version);
  const links = versions
    .filter((version) => sections.some((section) => section.startsWith(`## [${version}]`)))
    .map((version) => {
      const previous = versions[versions.indexOf(version) + 1];
      const to = version === UNRELEASED ? 'HEAD' : version;
      const url = previous
        ? `${repo}/compare/${previous}...${to}`
        : `${repo}/releases/tag/${version}`;
      return `[${version}]: ${url}`;
    });

  return `${HEADER}\n${sections.join('\n')}\n${links.join('\n')}\n`;
}

/** Finds a version's notes in a changelog, without its heading. */
export function notesFor(changelog: string, version: string): string | undefined {
  const section = parseSections(changelog).get(version);
  return section?.replace(/^## .*\n+/, '');
}

function capitalise(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

// Everything below reads the repository.

function git(cwd: string, ...args: string[]): string {
  return execFileSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
}

const FIELD = '\x1f';
const RECORD = '\x1e';

function commitsIn(cwd: string, range: string): Commit[] {
  const log = git(cwd, 'log', '--no-merges', `--format=%H${FIELD}%s${FIELD}%b${RECORD}`, range);
  return log
    .split(RECORD)
    .map((record) => record.replace(/^\n/, ''))
    .filter(Boolean)
    .map((record) => {
      const [hash = '', subject = '', body = ''] = record.split(FIELD);
      return { hash, subject, body };
    });
}

/** Maps each commit to the pull request whose merge brought it in. */
function pullRequests(cwd: string): Map<string, number> {
  const prs = new Map<string, number>();
  const merges = git(cwd, 'log', '--merges', '--reverse', `--format=%H %P${FIELD}%s`, 'HEAD');
  for (const line of merges.split('\n').filter(Boolean)) {
    const [hashes = '', subject = ''] = line.split(FIELD);
    const pr = /^Merge pull request #(\d+)/.exec(subject)?.[1];
    const [, first, second] = hashes.split(' ');
    if (!pr || !first || !second) continue;
    for (const hash of git(cwd, 'rev-list', `${first}..${second}`).split('\n').filter(Boolean)) {
      if (!prs.has(hash)) prs.set(hash, Number(pr));
    }
  }
  return prs;
}

function compareVersions(a: string, b: string): number {
  const parse = (version: string) => {
    const [core = '', pre] = version.split(/-(.*)/s);
    return { numbers: core.split('.').map(Number), pre };
  };
  const left = parse(a);
  const right = parse(b);
  for (let i = 0; i < 3; i++) {
    const difference = (left.numbers[i] ?? 0) - (right.numbers[i] ?? 0);
    if (difference !== 0) return difference;
  }
  if (left.pre === right.pre) return 0;
  if (left.pre === undefined) return 1;
  if (right.pre === undefined) return -1;
  return left.pre.localeCompare(right.pre, 'en', { numeric: true });
}

/** The repository's releases, newest first, with unreleased commits at the top. */
function readReleases(cwd: string, next?: string): Release[] {
  const tags = git(cwd, 'tag', '--merged', 'HEAD')
    .split('\n')
    .filter((tag) => VERSION.test(tag))
    .sort(compareVersions);

  const releases: Release[] = [];
  let previous: string | undefined;
  for (const tag of tags) {
    releases.push({
      version: tag,
      date: git(cwd, 'log', '-1', '--format=%cs', tag).trim(),
      commits: commitsIn(cwd, previous ? `${previous}..${tag}` : tag),
    });
    previous = tag;
  }
  releases.push({
    version: next ?? UNRELEASED,
    date: next ? new Date().toISOString().slice(0, 10) : undefined,
    commits: commitsIn(cwd, previous ? `${previous}..HEAD` : 'HEAD'),
  });
  return releases.reverse();
}

function repositoryUrl(cwd: string): string {
  const pkg = JSON.parse(readFileSync(join(cwd, 'package.json'), 'utf8'));
  const url: string = typeof pkg.repository === 'string' ? pkg.repository : pkg.repository?.url;
  return url.replace(/^git\+/, '').replace(/\.git$/, '');
}

function fail(message: string): never {
  console.error(`changelog: ${message}`);
  process.exit(1);
}

function main(argv: string[]): void {
  const cwd = process.cwd();
  const file = join(cwd, 'CHANGELOG.md');
  const option = (name: string) => {
    const index = argv.indexOf(name);
    if (index === -1) return undefined;
    const value = argv[index + 1];
    if (!value || value.startsWith('--')) fail(`${name} needs a version, such as ${name} 1.2.0.`);
    return value;
  };
  const known = new Set(['--next', '--notes', '--rebuild', '--check']);
  const unknown = argv.find((arg) => arg.startsWith('--') && !known.has(arg));
  if (unknown) fail(`${unknown} isn't an option. Use --next, --notes, --rebuild or --check.`);

  const notes = option('--notes');
  if (notes) {
    if (!existsSync(file)) fail('there is no CHANGELOG.md here. Run `npm run changelog` first.');
    const text = notesFor(readFileSync(file, 'utf8'), notes);
    if (text === undefined) {
      fail(
        `CHANGELOG.md has no section for ${notes}. Run \`npm run changelog\` and check the tag exists.`,
      );
    }
    process.stdout.write(text);
    return;
  }

  const next = option('--next');
  if (next && !VERSION.test(next)) fail(`--next ${next} isn't a version like 1.2.0.`);
  if (next && git(cwd, 'tag', '--list', next).trim()) {
    fail(`${next} is already tagged, so its commits are listed under it. Leave out --next.`);
  }

  const releases = readReleases(cwd, next);
  const before = existsSync(file) ? readFileSync(file, 'utf8') : '';
  const existing = argv.includes('--rebuild') ? new Map() : parseSections(before);
  const regenerate = new Set([UNRELEASED, ...(next ? [next] : [])]);
  const after = renderChangelog(
    releases,
    pullRequests(cwd),
    repositoryUrl(cwd),
    existing,
    regenerate,
  );

  if (argv.includes('--check')) {
    if (after !== before)
      fail('CHANGELOG.md is out of date. Run `npm run changelog` and commit it.');
    return;
  }
  writeFileSync(file, after);
  console.log(`Wrote CHANGELOG.md: ${releases.map((release) => release.version).join(', ')}.`);
}

if (import.meta.url === `file://${process.argv[1]}`) main(process.argv.slice(2));
