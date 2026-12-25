# Changelog

Notable changes to `@octopusthink/app-site`. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

This file is written by `npm run changelog` from commit messages. Edit a released version's notes here if they need it: the script leaves them alone.

## [0.3.0] - 2026-12-25

### Added

- Localised versions of pages. Put them in a folder named after the page's file, with `__localized` on the end: `content/press__localized/en-GB.mdx` is `/en-GB/press`. The [guide](https://github.com/octopusthink/app-site/blob/0.3.0/docs/pages.md#localised-versions) has the details ([#8](https://github.com/octopusthink/app-site/pull/8)).
  - Versions can be MDX or TSX, whatever the original is. They're only on the site while their original is, and unlisted when it is.
  - Pages and the sitemap link a page's versions to each other with `hreflang`. The original is the default.
  - Each version has its own language as its `<html lang>`.
  - Versions of help pages have the help layout, but aren't in the help navigation, search, or `llms.txt`.
  - `app-site check` finds versions that have no original, or that aren't named after a locale.
- Visitors are sent to the localised version that best suits their browser's languages, the first time they open a page that has versions ([#8](https://github.com/octopusthink/app-site/pull/8)).
  - It's tried once. The cookie `app-site-locale-redirect-attempted` says so, and is only ever `true`: it says nothing about the visitor's language. If a site's privacy policy says what's stored, mention it there once the site has localised pages.
  - Without cookies there's no redirect, so nobody is redirected repeatedly.
  - Opening a localised version counts as the one attempt, and never redirects.

Sites without localised pages work as they did, and don't set the cookie. Run `npx @octopusthink/app-site agents` after updating, to add this to a site's `AGENTS.md`.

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

[0.3.0]: https://github.com/octopusthink/app-site/compare/0.2.1...0.3.0
[0.2.1]: https://github.com/octopusthink/app-site/compare/0.2.0...0.2.1
[0.2.0]: https://github.com/octopusthink/app-site/compare/0.1.0...0.2.0
[0.1.0]: https://github.com/octopusthink/app-site/releases/tag/0.1.0
