# Components

From `@octopusthink/app-site/components`. These work anywhere, including in client components. Ones that take `site` want the one from `src/lib/site.ts`.

| Component                                            | What it is                                                               |
| ---------------------------------------------------- | ------------------------------------------------------------------------ |
| `<CtaButton site>`                                   | The main button, for the current [phase](phases.md)                      |
| `<AppStoreButton site>`                              | “Download on the App Store”, for the current phase and platform          |
| `<ButtonLink href>`, `<Button>`                      | `variant="solid"` or `"outline"`, and `size="medium"` or `"large"`       |
| `<SmartLink href>`                                   | A Next.js link for the site's pages, and a plain one for everything else |
| `<Container width>`                                  | Centres its content: `"site"` wide, or `"article"` for prose             |
| `<PageTitle>`, `<PageShell>`, `<Header>`, `<Footer>` | See [theming.md](theming.md#the-header-and-footer)                       |
| `<NewsletterSignup>`, `<OtherApps site>`, `<Credit>` | The parts of the footer                                                  |
| `<BetaSection site perks>`, `betaFaqs(site)`         | See [phases.md](phases.md#the-home-page)                                 |
| `<InPhase phase site>`                               | Shows something only in [some phases](phases.md#pages-and-text)          |
| `<Faq items title>`                                  | Questions and answers                                                    |
| `<PriceCard>`, `<LocalPrice prices>`                 | See below                                                                |
| `<RoadmapGrid>`, `<RoadmapCard status title>`        | See below                                                                |
| `<OptimizedImage>`, `<ThemedImage light dark>`       | See [pages.md](pages.md#tsx-pages)                                       |
| `<HelpSearch email>`, `<HelpSearchForm>`             | Search with results, and a box that leads to them                        |
| `<NotFoundHelp>`                                     | A help search box, on a 404 page for a missing help page                 |
| `<StructuredData data>`                              | Schema.org data for search engines                                       |
| `<DevTools>`                                         | The [dev tools](phases.md#trying-another-phase), in `npm run dev`        |

From `@octopusthink/app-site/server`, for server components only: `<HelpHome>` and the other [help components](help.md#a-different-layout), `getContent(site)` for every page on the site, and `pageMetadata()`.

## Prices

Set a price in each currency the app has one for, in `src/lib/site.ts`:

```ts
prices: {
  superPro: { USD: 5, GBP: 5, EUR: 6, JPY: 700, BRL: 24.9 },
},
```

Then show it:

```tsx
export const Pricing = () => (
  <div className="grid gap-6 md:grid-cols-2">
    <PriceCard
      action={<AppStoreButton site={site} />}
      eyebrow="Buy once, love forever"
      features={["Push-to-talk", "Custom shortcuts"]}
      highlighted
      name="Super Pro"
      price={<LocalPrice prices={site.prices.superPro} />}
    />
  </div>
);
```

Visitors see their own currency if it has a price, going by their browser's language. Everyone else sees US dollars, since the App Store charges them an equivalent of that. For a subscription, add the period after the price: `price={<><LocalPrice prices={…} />/month</>}`.

Prices have to match the App Store. Copy them from App Store Connect, not from another page.

`<PriceCard>`'s name is an `h3`, to go under a heading like “Pricing”. Set `as="h2"` if it's right under the page's title.

## Roadmap

```tsx
export const Plans = () => (
  <RoadmapGrid>
    <RoadmapCard status="coming-soon" title="Virtual microphone" version="3.3">
      <p>For devices that can’t be muted.</p>
    </RoadmapCard>
  </RoadmapGrid>
);
```

`status` is `new`, `improved`, `coming-soon` or `coming-later`. With a `version`, the label says “Coming in 3.3” or “New in 3.2”. Titles are `h2`s: set `as="h3"` if the cards are under a heading of their own.
