# Working on @octopusthink/app-site

This package is what Octopus Think's app websites share. Read README.md for what it does. A change here reaches every site, so keep it general: nothing about one app's look or copy belongs here.

## Layout

- `src/index.ts`, `src/site.ts`: `defineSite()`. Plain data, with no React and no Node APIs, because client components, `next.config.ts` and the command line all import it.
- `src/phase.ts`: which phase of its release a site is built for. It's worked out once, then passed to the rest of the build as `SITE_PHASE`.
- `src/locale-redirect.ts`: which version of a page suits a visitor. Its functions are also put into pages as source code, so they can only use their arguments.
- `src/content/`: reads `content/` into pages, and their MDX into Markdown.
- `src/components/`: safe anywhere, including in client components. Never import `src/content/` from here.
- `src/server/`: the route, help pages, metadata and generated files. These read the file system.
- `src/mdx/`: how Markdown is drawn, and the remark plugin for heading ids.
- `src/next.ts`: the Next.js configuration.
- `src/dev-tools/`: the dev server's side of the dev tools panel (`src/components/dev-tools.tsx`), which switches phase while `next dev` runs. `api.ts` is shared with the panel, so it's plain data.
- `src/cli/`: the `app-site` command.
- `styles/app-site.css`: the design tokens, dark mode and `.app-prose`.
- `config/`: the Biome and TypeScript settings that sites extend.
- `templates/site/`: a new site. `{{name}}` is filled in by `src/cli/new.ts`. `.mdx` files are copied as they are.
- `templates/AGENTS.md`: the instructions each site gets. `templates/pinned-actions/`: the versions of the actions in sites' workflows.
- `docs/`: guides, which are published in the package so that agents can read them from a site.
- `scripts/changelog.ts`: writes `CHANGELOG.md` from commit messages. It isn't published. `.claude/skills/changelog/` says how to use it, and how to release.

## Rules

- Import with the file's extension: `./site.ts`. TypeScript rewrites it.
- Node and Turbopack each load some of these files themselves. `src/next.ts`, `src/mdx/plugin.ts` and `src/cli/` run in Node, so they can't import `next/…` without its `.js`. Everything else is bundled by the site.
- Dependencies of the package aren't visible to a site that uses pnpm. Name a plugin or loader by its full path.
- TypeScript moves comments in a dynamic `import()` with a variable in it, which breaks `webpackIgnore`. Use a plain string.
- Draw components with the design tokens only. Anything a site might want to change is a token or a prop.
- Code in the guides is for sites, so write it their way: double quotes, and complete enough to paste.
- When behaviour changes, change its guide in `docs/` too, and `templates/AGENTS.md` if it changes what agents should do.
- Messages from the command line say what's wrong, where, and what to do about it.
- Use British spelling and the serial comma.
- Write commit messages as conventional commits (`feat:`, `fix:`, `docs:` …). Their subjects become `CHANGELOG.md`'s entries, and a list in the body its sub-items.

## Before you finish

```bash
npm run lint && npm run typecheck && npm test
npm run test:e2e      # takes a few minutes. Run it for changes to templates, the build, or anything Next.js loads
```
