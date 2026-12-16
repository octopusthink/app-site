# Help pages

Every MDX page in `content/help/` is a help page. It gets breadcrumbs, a sidebar with every help topic, a search box, a list of its sections if it has three or more, and an invitation to email us. It's also in search and in `llms.txt`.

```mdx
---
title: How do I mute my mic with my AirPods?
shortTitle: AirPods Press to Mute
description: Press your AirPods’ stem to mute and unmute yourself in any app.
parent: help/using-mic-drop
order: 30
keywords:
  - headphones
  - stem
---

Press the stem of either AirPod…
```

| Front matter | What it's for                                                                                                           |
| ------------ | ----------------------------------------------------------------------------------------------------------------------- |
| `parent`     | The page it's listed under. A page without one is a section, at the top level.                                          |
| `order`      | Lower comes first. Pages with the same order are sorted by title. Leave gaps (10, 20, 30) to add pages between.         |
| `keywords`   | Other words people might search for, like “hotkey” for a page about shortcuts. They aren't shown.                       |
| `hidden`     | `true` to leave it out of navigation, search and `llms.txt`. It's for pages that are only linked to, like from the app. |

The [front matter every page has](pages.md#mdx-pages) works too.

## Sections

Two or three levels work best: sections, and the pages in them. There are two ways to say where a page goes:

- **With `parent`.** URLs stay flat, so a page keeps its URL when it moves to another section. Our sites do this.
- **With folders.** `content/help/billing/refunds.mdx` is listed under `content/help/billing.mdx`, or `content/help/billing/index.mdx`.

A section page sums up the pages in it. Searches should lead to the page with the answer instead, so a page that has others under it isn't in search.

## /help

`content/help/index.tsx` is the help home page. `<HelpHome>` draws its search box and sections, and takes:

- `commonQuestions`: the pages to list first, as `[{ path: "/help/push-to-talk", label: "How does push-to-talk work?" }]`. `label` is only needed if the page's title isn't a question.
- `icons`: an icon for each section, as `{ "/help/getting-started": <RocketIcon /> }`.

A search can be linked to, for example from the app: `https://getmicdrop.com/help?q=airpods`.

## Search

[Pagefind](https://pagefind.app) makes the search index after the site is built, so search doesn't work in `npm run dev`. Use `npm run preview`.

## “Last updated”

The date under a help page is when its file was last committed. Set `updated` to show something else. After a commit that changes pages without changing what they say, like a reformat, add its full hash to `.git-blame-ignore-revs` at the top of the repository, and it won't count. For a pull request that was merged with a merge commit, that's the hash of each commit in it, not of the merge. GitHub's blame view skips the commits in that file too. A page that hasn't been committed has no date, and nor does any page in a shallow clone, like a pull request's build.

## llms.txt

`/llms.txt` lists the help pages with their descriptions, and `/llms-full.txt` has their full text, for AI tools. A section with pages under it is only a heading in them, so don't put an answer only on a section page. Both are made from the same files. Components are replaced by the text inside them, so if a component draws text from its props, say it in words too.

## A different layout

To replace the layout of every help page, pass `HelpLayout` to `createContentRoute()` in `src/app/[[...slug]]/page.tsx`:

```tsx
import {
  Breadcrumbs,
  FeedbackCallout,
  getContent,
  HelpNavigation,
  LastUpdated,
  type PageLayoutProps,
} from "@octopusthink/app-site/server";

export const HelpLayout = ({ children, page, site }: PageLayoutProps) => {
  const content = getContent(site);

  return (
    <div className="mx-auto grid max-w-site gap-12 lg:grid-cols-[1fr_16rem]">
      <article>
        <Breadcrumbs content={content} page={page} />
        <h1>{page.title}</h1>
        {children}
        <LastUpdated page={page} />
        <FeedbackCallout site={site} topic={page.title} />
      </article>
      <nav aria-label="Help topics">
        <HelpNavigation content={content} current={page.path} />
      </nav>
    </div>
  );
};
```

`children` is the page's text, styled by `.app-prose` and marked up for search. The structured data is added for you. `<OnThisPage page={page} />` and `<RelatedPages content={content} page={page} />` are there too, and `<HelpSearchForm>` is in `@octopusthink/app-site/components`. The sidebar needs a way to get to it on phones.
