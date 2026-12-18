---
name: changelog
description: Update CHANGELOG.md from commit messages, prepare a release's notes, or make a GitHub release for a version of @octopusthink/app-site. Use when asked to update the changelog, write release notes, release a version, or create a GitHub release.
---

# The changelog

`scripts/changelog.ts` writes `CHANGELOG.md` from conventional commits. Run it with `npm run changelog`.

- `feat` goes under Added, `fix` under Fixed, `perf`, `refactor` and `revert` under Changed, `docs` under Documentation, and `build(deps)` or `chore(deps)` under Dependencies. A `!` after the type, or `BREAKING CHANGE:` in the body, puts it under Breaking changes. Other types, and commits that aren't conventional, are left out.
- The list in a commit's body, if it has one, becomes the entry's sub-items.
- Each entry links the pull request that merged it, or its commit.
- Once a version's section is in `CHANGELOG.md` it's kept as it is, so edits by hand last. Only "Unreleased", and the version given with `--next`, are written again. `--rebuild` writes them all again, losing those edits.

## Updating it

1. Run `npm run changelog`.
2. Read the diff. Entries are commit subjects, written for whoever reads the commit. Where one wouldn't make sense to someone using the package, reword it in the file, in British spelling with the serial comma, as `AGENTS.md` asks.
3. Run `npm run lint && npm run typecheck && npm test`, and commit `CHANGELOG.md` with `docs: Update the changelog`.

Don't edit "Unreleased" by hand: the next run replaces it. Fix the wording once the version is released, or in the commit message before merging.

## Releasing a version

`npm version patch|minor|major` runs `npm run version`, which puts the unreleased commits under the new version, dated today, and adds `CHANGELOG.md` to the version's commit. Before `git push --follow-tags`, read that section and edit it if it needs it with `git commit --amend`, then move the tag with `git tag -f -a <version> -m <version>`. Keep `-a`: `--follow-tags` only pushes annotated tags, like the one `npm version` makes, so a plain `git tag -f` leaves the tag behind. Pushing the tag publishes to npm, then makes the GitHub release from the section.

## A GitHub release by hand

For a version that's tagged and in `CHANGELOG.md` but has no release yet:

```bash
node scripts/changelog.ts --notes 1.2.0 > /tmp/notes.md
gh release create 1.2.0 --title 1.2.0 --notes-file /tmp/notes.md --verify-tag
```

Ask before running `gh release create`: it's public, and people watching the repository are told. Check with `gh release view <version>` first that there isn't one already. Add `--prerelease` for versions such as `1.2.0-beta.1`.
