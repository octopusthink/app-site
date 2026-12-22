# @octopusthink/app-site

The shared website kit for [Octopus Think](https://octopusthink.com)’s apps. It has what our sites have in common, so that a new one takes minutes, and an improvement to one reaches them all:

- **Help pages** with search, breadcrumbs, a table of contents and structured data
- **A version for each phase of a release**: beta, pre-order, launched with an initial offer, and normal, chosen by hand or by date
- **Pages from files**, in MDX or TSX, with metadata, link previews, localised versions, a sitemap and `llms.txt`
- **Components** drawn with each site’s own colours and fonts: the header and footer, App Store buttons, newsletter sign-up, prices in local currencies, and a roadmap
- **GitHub Actions** that check pull requests and deploy to Cloudflare’s free plan
- **Instructions for AI coding agents**, and guides for everyone

Sites are static Next.js exports, styled with Tailwind CSS. They can add a Cloudflare Worker if they need one.

## Start a new site

```bash
npx @octopusthink/app-site new
```

It asks what it needs to know. To answer up front, which is how an agent should run it:

```bash
npx @octopusthink/app-site new sundial.app \
  --name "Sundial" --url https://sundial.app --platforms iOS,watchOS \
  --tagline "Know when the light is good" --icon ~/Desktop/icon.png \
  --phase beta --beta-url https://testflight.apple.com/join/ABC123
```

Run it inside an app’s repository, with a folder like `apps/website`, and it fits in with what’s there: the package manager, the workspaces, and the workflows.

Then set up the domain and secrets once: see [Deploying](docs/deploying.md#setting-up-cloudflare).

## Commands

Run these in a site’s folder, with `npx @octopusthink/app-site`. Use the full name: `app-site` alone isn't our package, so npm could download someone else's where ours isn't installed.

| Command      | What it does                                                          |
| ------------ | --------------------------------------------------------------------- |
| `actions`    | Adds the GitHub Actions workflows, or updates them to the latest ones |
| `agents`     | Adds or updates the instructions in `AGENTS.md`                       |
| `build`      | Builds the site into `out/`, with search, and checks every link       |
| `check`      | Looks for mistakes in front matter, redirects and links               |
| `icons`      | Makes the icons and share image from the app’s icon                   |
| `add-worker` | Adds a Cloudflare Worker, for a site that needs an API                |

## Update a site

```bash
npm install @octopusthink/app-site@latest
npx @octopusthink/app-site actions
npx @octopusthink/app-site agents
```

## Guides

- [Pages](docs/pages.md): adding pages, front matter and images
- [Help pages](docs/help.md): sections, search and `llms.txt`
- [Phases of a release](docs/phases.md): beta, pre-order, launch and after
- [How the site looks](docs/theming.md): design tokens, dark mode, and using your own components
- [Components](docs/components.md): what there is, with prices and the roadmap
- [Deploying](docs/deploying.md): workflows, Cloudflare, redirects and Workers
- [Moving an existing site](docs/migrating.md)

## Working on this package

```bash
npm install
npm test              # unit tests
npm run test:e2e      # makes and builds real sites, in .e2e
```

To try a change in a site before it’s released, run `npm pack` here, then `npm install ../app-site/octopusthink-app-site-0.1.0.tgz` there.

### Releasing

npm only lets GitHub Actions publish a package that already exists, so the first version is published by hand: `npm login`, then `npm publish`. Don't tag that one. Then add a [trusted publisher](https://docs.npmjs.com/trusted-publishers) to the package on npm, for this repository, `release.yml` and the environment `npm`, and allow it to run `npm publish`. npm compares the repository with `repository.url` in `package.json`, so change both if it's renamed.

After that, run `npm version patch|minor|major`, which also puts the unreleased changes in [CHANGELOG.md](CHANGELOG.md) under the new version. Read them, then `git push --follow-tags`, and GitHub Actions publishes it and makes a GitHub release with those notes. `npm run changelog` updates the changelog between releases.

Anyone who can push a tag can release, unless the `npm` environment in this repository's settings has required reviewers.

[AGENTS.md](AGENTS.md) explains how the code is laid out.
