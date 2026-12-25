# Pages

Every page is a file in `content/`, and its path is its URL. There's nothing else to wire up: pages are added to the sitemap by themselves.

| File                               | URL                     |
| ---------------------------------- | ----------------------- |
| `content/index.tsx`                | `/`                     |
| `content/press.tsx`                | `/press`                |
| `content/privacy.mdx`              | `/privacy`              |
| `content/help/index.tsx`           | `/help`                 |
| `content/help/getting-started.mdx` | `/help/getting-started` |
| `content/404.tsx`                  | any unknown URL         |

- Files and folders that start with `_` aren't pages. Use that for components shared between pages, like `content/_components/`. Their code is still part of the site, so keep a component for something secret in `src/components/`, and import it only from a draft.
- Two files can't have the same URL. The build stops and names them both.
- Every page shares one JavaScript bundle, so load a big client component with `next/dynamic`.

## MDX pages

Use MDX for prose. The page is wrapped in the site's header and footer, with its title at the top. Pages in `content/help/` get the help layout instead: see [help.md](help.md).

```mdx
---
title: Privacy policy
description: What we collect, which is nothing.
eyebrow: Legal
updated: 2026-12-15
---

import { site } from "@/lib/site";

{site.name} collects **no data** about you.
```

| Front matter  | What it's for                                                                                                                        |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `title`       | The page's heading, and its title in browsers and search results. Required.                                                          |
| `description` | For search results and link previews. Without one, it's the start of the page's first paragraph.                                     |
| `shortTitle`  | For navigation and breadcrumbs, if `title` is long.                                                                                  |
| `eyebrow`     | A small label above the title.                                                                                                       |
| `updated`     | When the page last changed: a date, or any text. Help pages show the date of their last commit if this isn't set. Other pages don't. |
| `related`     | Paths of other MDX pages to link to at the end.                                                                                      |
| `published`   | `false` for a draft. Only `npm run dev` shows it, after a reload if it's new.                                                                             |
| `phases`      | The [phases](phases.md#pages-and-text) the page is part of the site in, like `[beta]`. All of them, without this.                     |

Help pages have a few more. `app-site check` warns about anything it doesn't know, so a typo doesn't go unnoticed.

### What Markdown can do

- **Tables, footnotes, strikethrough and task lists** work as they do on GitHub. In a comparison table, a cell that's only `✓` becomes a check mark, and one that's only `—` is left blank.
- **A link on a line by itself** to another page is drawn as a link to read more, with an arrow.
- **`##` and `###` headings** can be linked to. The id comes from the text: `## How do I mute?` is `#how-do-i-mute`.
- **`` `⇧⌘M` ``** is drawn like a key.
- **Components** work anywhere, after an `import`. To use one in every page without importing it, add it to `src/mdx-components.tsx`.

MDX is stricter than Markdown: write `\{` for a curly bracket, `\<` for a less-than sign, and `<br />` rather than `<br>`.

`{site.name}` and the like also work in headings' ids, in `llms.txt`, and in a description that's taken from the page's text. They don't work in front matter. Anything else in curly brackets is left out of `llms.txt` and descriptions.

## Images in MDX

Put images in `public/images/` and link to them from the root:

```mdx
![The Mic Drop menu, with “Copy diagnostics” highlighted](/images/screenshots/menu@2x.png)
```

- The size is read from the file, so don't set one.
- Name a Retina screenshot `…@2x.png`, and it's shown at half its pixel size, as it looks on screen.
- Save a dark mode version beside it as `…-dark@2x.png`, or `…-dark.png`, and visitors in dark mode see that instead.
- Animated WebP and GIF files are served as they are.
- A list item that starts with an image shows the image in place of its bullet.

`npm run build` makes smaller WebP copies of each image in `public/images/`, and browsers pick the one that fits.

## TSX pages

Use TSX for a page with its own layout. It works like a Next.js `page.tsx`: a default export, and an optional `metadata` export. It isn't wrapped in anything, so wrap it in `PageShell` for the header and footer.

```tsx
import { Container } from "@octopusthink/app-site/components";
import type { Metadata } from "next";

import { PageShell } from "@/components/page-shell";

export const metadata: Metadata = {
  title: "Press",
  description: "Screenshots, icons and facts for writing about the app.",
};

export default function PressPage() {
  return (
    <PageShell intro={<p>Hello!</p>} title="Press kit" width="site">
      <Container>…</Container>
    </PageShell>
  );
}
```

The canonical URL and link previews are filled in from `title` and `description`. Anything else in `metadata` is added to them, so this is all it takes to give a page its own share image:

```ts
openGraph: { images: ["/images/press-share.png"] },
```

For an image in a component, use `<OptimizedImage>`, or `<ThemedImage>` for one with a dark version, from `@octopusthink/app-site/components`. A plain `next/image` works, but always loads the full-size original.

## Localised versions

A page can have versions for other languages or regions. Put them in a folder named after the page's file, with `__localized` on the end, and name each after its locale. The locale comes first in its URL:

| File                                   | URL             |
| -------------------------------------- | --------------- |
| `content/press.mdx`                    | `/press`        |
| `content/press__localized/en-GB.mdx`   | `/en-GB/press`  |
| `content/press__localized/fr.tsx`      | `/fr/press`     |
| `content/index__localized/de.tsx`      | `/de`           |
| `content/help/index__localized/fr.tsx` | `/fr/help`      |
| `content/help/tags__localized/fr.mdx`  | `/fr/help/tags` |

- A locale is written the standard way: `en-GB`, `fr`, `pt-BR`, `zh-Hant`. `app-site check` says if one isn't.
- Each version is a page of its own, in MDX or TSX, whatever the original is. It needs its own front matter or `metadata`, with its own title. Its text isn't filled in from the original's, so a version can leave out a section or add one.
- The original has to be there too, and a version is only on the site while its original is: when it's published, and in this phase. The 404 page can't have versions.
- Search engines are told which pages are versions of each other, with `hreflang` links in each page and in the sitemap. The original is the one for everyone else. A version is unlisted when its original is.
- A version's `<html>` has its language as its `lang`, in the built page and after moving between pages. Its header, footer, and anything else the layout draws, stay as they are.
- Visitors are [sent to the version that suits them](#which-version-visitors-see), once.
- A version of a help page has the help layout, with the same breadcrumbs as its original, but it isn't in the help navigation, search or `llms.txt`.
- Files that start with `_` in the folder aren't pages, so `content/press__localized/_strings.ts` can hold what the versions share.

### Which version visitors see

The first time someone opens a page that has versions, like `/press`, they're sent to the one that best suits the languages their browser asks for, in their order. The first language that the page has decides it:

| Their languages | The page has            | They see                                                    |
| --------------- | ----------------------- | ----------------------------------------------------------- |
| `fr-CA`, `en`   | `/press`, `fr`          | `/fr/press`. French comes first, wherever it's from         |
| `ja`, `fr`      | `/press`, `fr`          | `/fr/press`, because there's no Japanese                    |
| `en-US`, `fr`   | `/press`, `en-GB`, `fr` | `/press`, because `en` is closer to `en-US` than `en-GB` is |
| `ja`            | `/press`, `fr`          | `/press`, the original, because nothing matches             |

This happens once. After that only the URL decides which version they see, so an ordinary link is all it takes to switch language.

- **A cookie says that it's been tried,** `app-site-locale-redirect-attempted=true`, for up to 400 days. Safari deletes it after seven days without a visit. It has nothing in it about the visitor's language. Mention it in the site's privacy policy if that says what's stored.
- **Without cookies there's no redirect,** so nobody can be redirected again and again.
- It counts as tried even if they're already on the best version, or none matches. Opening a localised version, like `/fr/press`, counts too, and never redirects.
- The original's language is the `lang` of `<html>` in `src/app/layout.tsx`, so make sure it's right.
- It never leads to an unlisted version.
- The page does this itself, before it's drawn, since there's no server to. Without JavaScript, visitors stay on the original.

To try it again in development, delete the cookie. Every site on `localhost` shares it.

## Pages that aren't ready

List a page in `unlisted` in `src/lib/site.ts`. It still works for anyone with the link, but it's left out of the sitemap, navigation, help search and `llms.txt`, and search engines are told to skip it. This covers the pages below its URL too: `/help` covers `/help/tags`. It doesn't cover pages that are only listed under it with `parent`. To hide pages only until the app launches, use `beta.unlisted`: see [phases.md](phases.md).
