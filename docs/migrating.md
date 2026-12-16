# Moving an existing site

For a Next.js site of ours that has its own copy of all this. Do it on a branch, and compare the old and new builds before merging.

To see what the files below look like, make a new site somewhere else with `npx @octopusthink/app-site new`. This calls it the new site.

## 1. Install the package

```bash
npm install @octopusthink/app-site@latest next@latest react@latest react-dom@latest
npm install --save-dev tailwindcss@latest @tailwindcss/postcss@latest @types/mdx
```

Then remove what it brings with it, if the site doesn't use them directly: `gray-matter`, `markdown-to-jsx`, `next-image-export-optimizer`, `pagefind`, `locale-currency`, `sharp`, `@next/mdx`, `@mdx-js/loader`, `@mdx-js/react` and the `remark-` packages.

## 2. Configuration

- **`src/lib/site.ts`**: use `defineSite()`. Keep settings of the site's own in a separate export in the same file. It can only import packages, because the command line reads it too. If it has launch stages of its own, use [`phase`](phases.md) for those.
- **`next.config.ts`**: `export default withAppSite(site)`. Pass anything the site adds as the second argument.
- **`package.json`**: set the `build` script to `app-site build`, and `lint` to `biome check . && app-site check`. Delete `scripts/check-redirects.mjs`.
- **`tsconfig.json`**: add `"@content/*": ["./content/*"]` to `paths`.
- **`biome.json`**: if it leaves out `content`, take that out, because React pages live there now.
- **`.gitignore`**: copy the new site's lines for resized images.

## 3. Pages

A page's URL is its file's path, so move each file to match its URL:

- **Markdown pages**: if `slug` isn't the same as the path, move the file. Then remove `slug` and `tags`.
- **`children`**: remove it. Each page names its `parent` instead.
- **`tags: [hidden]`** becomes `hidden: true`. **`tags: [feature]`** becomes `eyebrow: Feature`. **`helpPages`** becomes `related`.
- **`src/app/press/page.tsx`** becomes `content/press.tsx`. A dynamic route, or one with its own layout, can stay in `src/app/`.
- **`src/app/not-found.tsx`** becomes `content/404.tsx`.

Pages are now real MDX, so `<br>`, a bare `<` or `{`, and `<!-- comments -->` need changing. `app-site check` finds most of them, with a line number. The build finds the rest, like `{name}` where there's no `name`.

Copy these from the new site, in place of the old ones:

- `src/app/[[...slug]]/page.tsx`, `src/app/not-found.tsx`, `src/app/sitemap.ts`, `src/app/robots.ts`, and the `llms.txt` and `llms-full.txt` folders
- `src/app/manifest.ts`. Delete `public/site.webmanifest`
- `src/mdx-components.tsx`. If the site has its own, keep `...mdxComponents` in it: without those, images have no sizes or dark versions, and headings have no links

In `src/app/layout.tsx`, use `rootMetadata(site)`.

## 4. Icons

`rootMetadata()` looks for the icons and share image that [`app-site icons`](theming.md#icons-and-the-share-image) makes in `public/`. Save the app's icon as `brand/app-icon.png`, and a favicon that's an SVG as `brand/favicon.svg`. Run `npx @octopusthink/app-site icons`, then delete the old ones, including `icon`, `apple-icon` and `opengraph-image` files in `src/app/`. To keep the share image as it is, put it in `public/` and set `shareImage`.

## 5. The look

In `src/app/globals.css`, import `@octopusthink/app-site/styles.css` in place of `tailwindcss`, and set its [tokens](theming.md#design-tokens). Then:

- **If the site clears Tailwind's colours** with `--color-*: initial`, that clears these too, so set all of them.
- **If the site has a dark mode**, set `page`, `surface`, `ink`, `ink-muted`, `line` and `link` again in its dark rules, even if they point at tokens that already change.
- **If it doesn't**, put `data-color-scheme="light"` on `<html>` in `src/app/layout.tsx`. Otherwise these turn dark by themselves, and the rest of the site won't.
- **If it scrolls smoothly**, put `data-scroll-behavior="smooth"` on `<html>`.
- **For its Markdown styles**, use the class `.app-prose`. Set `--container-article` and `--container-site` to the widths the site uses.

Make `src/components/page-shell.tsx` from the site's own header and footer. If it has its own layouts for help pages or other MDX pages, pass them as [`HelpLayout`](help.md#a-different-layout) and [`PageLayout`](theming.md#mdx-pages). Replace its other components when it suits you: nothing depends on them.

Use `<SmartLink>` in place of `next/link` for `site.cta`, `site.nav` and `site.footerLinks`, because they can lead to the App Store.

## 6. Workflows and instructions

If the old workflows run for changes outside the site's folder, list those files in [`workflowPaths`](deploying.md#the-workflows) first. If they have steps of their own, move those into the site's `build`, `lint` or `typecheck` scripts. Then:

```bash
npx @octopusthink/app-site actions --force --replace
npx @octopusthink/app-site agents
```

`--force` overwrites old workflows that have the same names as the new ones, and `--replace` deletes another that does nothing but deploy the site. Check the diff. An old CI workflow with a different name is yours to delete.

## 7. Compare

Build the old and new versions, and check that nothing was lost:

- the same URLs, in `sitemap.xml` and as files in `out/`
- the same redirects, in `out/_redirects`
- the same heading ids in the help pages, since the apps and support emails link to them
- the same titles, descriptions and share images. Titles are always “Page · App”, so a site that used another separator or suffix will see those change

Help pages show when they were last committed, and this changes all of them. Once it's merged, add its commits to `.git-blame-ignore-revs` at the top of the repository, so that they don't count. Do it before anything else is merged, on an up-to-date main branch, in the site's folder:

```bash
git log --no-merges --format=%H "HEAD^1..HEAD" -- content >> "$(git rev-parse --show-toplevel)/.git-blame-ignore-revs"
```

That lists the commits that changed the pages, whether the pull request was merged or squashed. The merge commit itself isn't one of them, so adding that does nothing. If the pull request was rebased onto the main branch, list its commits by hand.
