# How the site looks

There are three places to change it. Start with the first.

1. **Design tokens**, in `src/app/globals.css`. Every shared component is drawn with them.
2. **The header and footer**, in `src/components/page-shell.tsx`.
3. **Any one component**: use your own instead.

## Design tokens

Set a token in the `@theme` block to change it everywhere:

```css
@import "@octopusthink/app-site/styles.css";

@theme {
  --color-accent: #b3261e;
  --font-display: "Bricolage Grotesque", var(--font-sans);
  --radius-card: 0.5rem;
}
```

| Token                                                              | Tailwind class    | What it's for                              |
| ------------------------------------------------------------------ | ----------------- | ------------------------------------------ |
| `--color-accent`                                                   | `bg-accent`       | The brand colour, for buttons              |
| `--color-accent-hover`                                             | `bg-accent-hover` | Made from `accent` unless it's set         |
| `--color-on-accent`                                                | `text-on-accent`  | Text on the brand colour. White by default |
| `--color-link`                                                     | `text-link`       | Links. The brand colour unless it's set    |
| `--color-page`                                                     | `bg-page`         | The page                                   |
| `--color-surface`                                                  | `bg-surface`      | Cards and the footer                       |
| `--color-ink`, `--color-ink-muted`                                 | `text-ink`        | Text, and quieter text                     |
| `--color-line`                                                     | `border-line`     | Borders. Plain `border` uses it too        |
| `--color-status-new`, `-improved`, `-coming-soon`, `-coming-later` | `bg-status-new`   | Roadmap labels, under white text           |
| `--font-sans`, `--font-display`                                    | `font-display`    | Text, and headings and buttons             |
| `--radius-card`, `--radius-control`                                | `rounded-card`    | Cards, and buttons and text fields         |
| `--container-site`, `--container-article`                          | `max-w-site`      | The width of pages, and of prose           |

The shared components also use Tailwind's own text sizes and its `sm`, `md` and `lg` breakpoints, so keep those if the site clears Tailwind's defaults.

Pick an `accent` that's readable under `on-accent`, and on `page` for links: at least 4.5:1.

Add the site's own tokens to the same block, and Tailwind's scale is there for everything else. Text in MDX pages is styled by `.app-prose`, which you can add rules to.

## Dark mode

The site follows the visitor's light or dark mode. In dark mode, six tokens have values of their own, whatever `@theme` says: `page`, `surface`, `ink`, `ink-muted`, `line`, and `link`, which is a lighter accent. To set your own, override them after the import:

```css
@media (prefers-color-scheme: dark) {
  :root {
    --color-page: #0e1d43;
  }
}
```

- `dark:` classes work as usual.
- Add the `dark-scope` class to an element to make it dark in both modes, like a black footer. Add `bg-page text-ink` too, so its own background and text change.
- For a site that's only designed for light mode, put `data-color-scheme="light"` on `<html>` in `src/app/layout.tsx`.

## Fonts

Use `next/font`, which hosts the files with the site:

```tsx
// src/app/layout.tsx
import { Bricolage_Grotesque } from "next/font/google";

const display = Bricolage_Grotesque({
  subsets: ["latin"],
  variable: "--font-bricolage",
});

// Then: <html className={display.variable} …>
```

```css
@theme {
  --font-display: var(--font-bricolage), var(--font-sans);
}
```

## The header and footer

`src/components/page-shell.tsx` wraps every page: the TSX pages, which use it themselves, and the MDX and help pages, which the library draws. To give the site its own, keep the props and change the markup:

```tsx
import {
  Container,
  Footer,
  type PageShellProps,
  PageTitle,
} from "@octopusthink/app-site/components";

import { site } from "@/lib/site";
import { MyHeader } from "./my-header";

export const PageShell = ({
  children,
  title,
  width = "article",
  ...titleProps
}: PageShellProps) => (
  <>
    <a className="sr-only focus:not-sr-only" href="#main:content">
      Skip to content
    </a>
    <MyHeader />
    <main className="flex-1" id="main:content">
      {title && (
        <Container className="pt-16 pb-10" width={width}>
          <PageTitle {...titleProps} title={title} />
        </Container>
      )}
      {children}
    </main>
    <Footer site={site} />
  </>
);
```

Help pages don't pass a `title`: they draw their own. `<NewsletterSignup>`, `<OtherApps>` and `<Credit>` are there to build a footer from.

The main button and the links in `site.nav` can lead to the App Store or the beta. `<CtaButton>` and `<SmartLink>` handle that. Don't use `next/link` for them: see [short links](phases.md#short-links).

## MDX pages

An MDX page's title is drawn by `PageShell`. Below it, the text is in a column as wide as `--container-article`, and styled by `.app-prose`. For another layout, pass `PageLayout` to `createContentRoute()` in `src/app/[[...slug]]/page.tsx`. It gets `children`, `page` and `site`, like [`HelpLayout`](help.md#a-different-layout).

## Replacing a component

- **In a page:** import your own instead of the shared one.
- **In MDX:** add it to `src/mdx-components.tsx`, like `a`, `img` or `h2`.
- **The help layout:** see [help.md](help.md#a-different-layout).

If you'd want the change on our other sites too, make it in `@octopusthink/app-site` instead.

## Icons and the share image

Save the app's icon as `brand/app-icon.png`, square and at least 512 pixels wide (1024 is best), and run `npm run icons`. Run it again if the app's name or tagline changes, since they're on the share image. It makes everything in `public/` that comes from it: the favicon, the Apple touch icon, the web app's icons, and the image in link previews. Commit what it makes.

Two more files are used if they're there:

- `brand/favicon.svg`: a simpler icon for browser tabs. It can have a `prefers-color-scheme` style for dark mode.
- `brand/share-image.png`: a share image that's been designed, at 1200 × 630 or a multiple of it. It's saved at 1200 × 630.

For a share image with its own size, format or alt text, put it in `public/` and say so in `src/lib/site.ts`:

```ts
shareImage: {
  url: "/share.jpg",
  width: 2400,
  height: 1260,
  alt: "The Today screen, with a run score of 9",
},
```
