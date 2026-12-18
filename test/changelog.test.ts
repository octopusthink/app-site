import { describe, expect, it } from 'vitest';

import {
  bullets,
  notesFor,
  parseSections,
  type Release,
  renderChangelog,
  toEntry,
  UNRELEASED,
} from '../scripts/changelog.ts';

const repo = 'https://github.com/octopusthink/app-site';
const commit = (hash: string, subject: string, body = '') => ({ hash, subject, body });

describe('changelog entries', () => {
  it('are sorted into sections by commit type', () => {
    expect(toEntry(commit('a', 'feat: Add a thing'))?.section).toBe('Added');
    expect(toEntry(commit('a', 'fix(cli): Fix a thing'))?.section).toBe('Fixed');
    expect(toEntry(commit('a', 'refactor: Move a thing'))?.section).toBe('Changed');
    expect(toEntry(commit('a', 'docs: Explain a thing'))?.section).toBe('Documentation');
    expect(toEntry(commit('a', 'build(deps-dev): Bump a thing'))?.section).toBe('Dependencies');
    expect(toEntry(commit('a', 'feat!: Remove a thing'))?.section).toBe('Breaking changes');
    expect(
      toEntry(commit('a', 'fix: Rename a thing', 'BREAKING CHANGE: it has a new name'))?.section,
    ).toBe('Breaking changes');
  });

  it('leave out commits that don’t change the package', () => {
    expect(toEntry(commit('a', 'first commit'))).toBeUndefined();
    expect(toEntry(commit('a', 'chore: Tidy up'))).toBeUndefined();
    expect(toEntry(commit('a', 'ci: Run on Node 24'))).toBeUndefined();
    expect(toEntry(commit('a', 'test: Cover a thing'))).toBeUndefined();
  });

  it('take the list in a commit’s body, joining wrapped lines', () => {
    expect(bullets('Intro.\n\n- One that\n  wraps.\n- Two.\n\nCo-Authored-By: Someone')).toEqual([
      'One that wraps.',
      'Two.',
    ]);
    const dependabot = toEntry(commit('a', 'build(deps): Bump x', '- [Release notes](url)'));
    expect(dependabot?.details).toEqual([]);
  });
});

describe('the changelog', () => {
  const releases: Release[] = [
    { version: UNRELEASED, commits: [commit('c'.repeat(40), 'fix: Fix it')] },
    { version: '0.2.0', date: '2026-02-01', commits: [commit('b', 'feat: Add more')] },
    { version: '0.1.0', date: '2026-01-01', commits: [commit('a', 'feat: Add it')] },
  ];

  it('links pull requests, or commits without one, and compares versions', () => {
    const text = renderChangelog(releases, new Map([['b', 7]]), repo, new Map(), new Set());
    expect(text).toContain(`- Fix it ([ccccccc](${repo}/commit/${'c'.repeat(40)}))`);
    expect(text).toContain(
      `## [0.2.0] - 2026-02-01\n\n### Added\n\n- Add more ([#7](${repo}/pull/7))`,
    );
    expect(text).toContain(`[Unreleased]: ${repo}/compare/0.2.0...HEAD`);
    expect(text).toContain(`[0.2.0]: ${repo}/compare/0.1.0...0.2.0`);
    expect(text).toContain(`[0.1.0]: ${repo}/releases/tag/0.1.0`);
  });

  it('keeps released versions’ hand edits, and refreshes the rest', () => {
    const first = renderChangelog(releases, new Map(), repo, new Map(), new Set());
    const edited = first.replace('- Add it', '- Add it, edited by hand').replace('Fix it', 'Old');
    const again = renderChangelog(
      releases,
      new Map(),
      repo,
      parseSections(edited),
      new Set([UNRELEASED]),
    );
    expect(again).toContain('- Add it, edited by hand');
    expect(again).toContain('- Fix it');
    expect(again).not.toContain('Old');
    expect(renderChangelog(releases, new Map(), repo, parseSections(again), new Set())).toBe(again);
  });

  it('leaves out an empty Unreleased section', () => {
    const text = renderChangelog(
      [{ version: UNRELEASED, commits: [commit('d', 'chore: Tidy')] }, ...releases.slice(1)],
      new Map(),
      repo,
      new Map(),
      new Set(),
    );
    expect(text).not.toContain('Unreleased');
  });

  it('gives one version’s notes without its heading', () => {
    const text = renderChangelog(releases, new Map(), repo, new Map(), new Set());
    expect(notesFor(text, '0.1.0')).toBe(`### Added\n\n- Add it ([a](${repo}/commit/a))\n`);
    expect(notesFor(text, '9.9.9')).toBeUndefined();
  });
});
