# Working on this website

This is one of Octopus Think's app websites. It's built on `@octopusthink/app-site`, which has the parts our sites share: help pages with search, a version for each phase of a release, metadata, the sitemap, `llms.txt`, the build, and the GitHub Actions that deploy it. It's a static Next.js site on Cloudflare's free plan.

Read the guide for a task before you start it. They're in the package's `docs` folder: `node_modules/@octopusthink/app-site/docs/`, here or at the top of the repository.

| To…                                                     | Read            |
| ------------------------------------------------------- | --------------- |
| Add or edit a page, an image on one, or a translation   | `pages.md`      |
| Add, move or reword a help page                         | `help.md`       |
| Change the beta, the main button, or the release phase  | `phases.md`     |
| Change how the site looks, its icons, or a component    | `theming.md`    |
| Use a shared component: pricing, roadmap, FAQ, buttons  | `components.md` |
| Change the deploy, the domain, redirects, or add an API | `deploying.md`  |

## Where things are

- `content/`: every page. A file's path is its URL: `content/help/tags.mdx` is `/help/tags`. A page's localised versions are in a folder beside it: `content/press__localized/en-GB.mdx` is `/en-GB/press`. A visitor is sent to the version that suits their browser's languages once, and a cookie stops it from happening again.
- `src/lib/site.ts`: the app's name, links, release phase and prices. Change these here, and use `site` everywhere else.
- `src/app/globals.css`: colours, fonts and corners, as design tokens.
- `src/components/page-shell.tsx`: the header and footer around every page.
- `public/_redirects` and `public/_headers`: served by Cloudflare.
- `brand/`: the app's icon, which the icons and share image in `public/` are made from. Run `npm run icons` after changing it, or the app's name or tagline.

## Rules

- **Put pages in `content/`.** `src/app/` is only for the files Next.js needs there.
- **Write prose as `.mdx`,** and use `.tsx` for pages with their own layout.
- **Keep the site static.** Server actions, `cookies()`, `redirects()` in the Next.js config, and route handlers that run on each request don't work. If a feature really needs code to run on the server, add a Worker: see `deploying.md`.
- **Link to the App Store and the beta with `<SmartLink>` or `<a>`,** not `next/link`, which loads them in the background.
- **Don't check the phase by hand to choose a link or label.** Use `<CtaButton site={site} />` or `site.cta`. Use `site.isBeta` or `<InPhase>` to show or hide a section.
- **Don't compare dates in a page to decide what to show.** The phase is chosen once, when the site is built. After changing a phase's date in `src/lib/site.ts`, run `npx @octopusthink/app-site actions`.
- **Use the design tokens** (`bg-surface`, `text-ink-muted`, `rounded-card`) and Tailwind's own scale, not one-off values like `text-[17px]`. If a value is needed twice, make it a token.
- **Don't change a page's URL** without adding a redirect from the old one to `public/_redirects`. The apps link to help pages.
- **Don't edit files that say they're made by `@octopusthink/app-site`,** like the workflows. Change the package instead.
- **Don't invent facts.** Privacy policies, prices, system requirements and release dates have to come from the app or from us. Leave a `TODO` and say so if you don't know.

## Writing

- Use British spelling, the serial comma, and curly quotes and apostrophes (’ “ ”) in text people read.
- Write help page titles the way someone would ask: “How do I mute my mic with my AirPods?”

## Before you finish

Run these, and fix what they find:

```bash
npm run typecheck
npm run lint      # also finds mistakes in front matter, redirects and links, by line
npm run build     # also checks every link, icon and image on the built pages
```

`npm run preview` builds the site and serves it like Cloudflare does, at http://localhost:8787. If the repository has a `pnpm-lock.yaml`, use `pnpm` instead of `npm`.
