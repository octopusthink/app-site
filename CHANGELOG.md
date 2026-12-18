# Changelog

Notable changes to `@octopusthink/app-site`. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

This file is written by `npm run changelog` from commit messages. Edit a released version's notes here if they need it: the script leaves them alone.

## [0.2.1] - 2026-12-18

### Fixed

- `app-site actions` updates workflows whose header still says to run `npx app-site actions`, as sites made with 0.1.0 do. Nobody owns the package `app-site`, so the short name could run someone else's code. Run `npx @octopusthink/app-site actions` once in each of those sites to fix their headers ([#7](https://github.com/octopusthink/app-site/pull/7)).

## [0.2.0] - 2026-12-18

### Added

- Dev tools for switching phase while `next dev` runs. A 🐙🛠️ button in the corner of every page opens a panel that switches the site's phase. The dev server saves the choice and restarts in it, and it lasts until `next dev` stops. Phases the site's configuration can't be shown in say why ([#4](https://github.com/octopusthink/app-site/pull/4)).
- A changelog, and GitHub releases with each version's notes ([#5](https://github.com/octopusthink/app-site/pull/5)).

### Fixed

Problems found in a review of the package ([#3](https://github.com/octopusthink/app-site/pull/3)):

- The guides and messages say `npx @octopusthink/app-site` everywhere. Nobody owns the package `app-site`, so the short name could run someone else's code.
- `app-site check` finds redirects that loop or hide pages.
- `app-site actions --replace` only deletes a workflow if every step in it is known to check, build or deploy the site.
- A migration's own commits are listed in `.git-blame-ignore-revs`, not its merge.
- Store and beta links with spaces, empty `phases`, and commands named after an object's built-in properties are refused.
- `package.json` uses the repository's new name, which npm compares with the repository that publishes it.

## [0.1.0] - 2026-12-16

The first release: the website kit that Octopus Think's app sites share, in one package, so a new site takes minutes and an improvement to one reaches them all ([#1](https://github.com/octopusthink/app-site/pull/1)).

### Added

- `defineSite()`, which holds an app's details and the phase of its release: beta, pre-order, launched (with an initial offer) or normal. The phase can be set by hand, or be `date-based` to go by the date when the site is built, and `SITE_PHASE` overrides it for one command.
- Settings, MDX pages and parts of pages that differ by phase. The phase is fixed when a build starts, so a date passing never changes a live site.
- Pages from files in `content/`, in MDX or TSX.
- Help pages with search, structured data and `llms.txt`, built on real MDX.
- Components drawn with design tokens, so each site keeps its own look.
- The `app-site` command, which starts a site, builds and checks it (including the phases still to come), makes its icons, and installs its GitHub Actions workflows and agent instructions. `app-site actions` schedules the deploy workflow for each phase's start.
- Share images that fit text of any length: long words are broken up, and text that still doesn't fit is cut short with a warning.

[0.2.1]: https://github.com/octopusthink/app-site/compare/0.2.0...0.2.1
[0.2.0]: https://github.com/octopusthink/app-site/compare/0.1.0...0.2.0
[0.1.0]: https://github.com/octopusthink/app-site/releases/tag/0.1.0
