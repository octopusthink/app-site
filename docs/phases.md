# Phases of a release

`phase` in `src/lib/site.ts` says where the app is in its release. The site is built for that phase, and looks the same until the next deploy.

- **`"beta"`**: it isn't on the App Store yet. The main button leads to the home page's beta section, which explains how to join.
- **`"pre-order"`**: people can order it on the App Store before it's out.
- **`"launched"`**: it's out, with an initial offer.
- **`"normal"`**: the initial offer is over.

```ts
export const site = defineSite({
  phase: "beta",
  app: {
    platforms: ["iOS", "watchOS"],
    appStoreUrl: "https://apps.apple.com/app/id1234567890", // needed in every phase but the beta
  },
  beta: {
    joinUrl: "https://testflight.apple.com/join/…", // needed in the beta
    label: "Get beta access",
    unlisted: ["/press"],
  },
  cta: { label: "Free download" }, // the main button once the app is out
  // …
});
```

An app without an initial offer goes straight to `"normal"`.

## Going by the date

Set `phase` to `"date-based"`, and say when each phase starts:

```ts
phase: "date-based",
phases: {
  "pre-order": { startsAt: "2026-12-01" },
  launched: { startsAt: "2026-12-28T09:00:00Z" },
  normal: { startsAt: "2027-01-11T12:00:00Z" },
},
```

Each build uses the latest phase that has started. Before the first one, that's the beta. Leave out a phase to skip it.

A date and time needs its time zone, like `Z` for UTC or `-05:00`. A date alone starts at midnight UTC.

The site only changes when it's deployed, so the deploy workflow has to know the dates too. Update it after changing `phase` or a date, and commit the result:

```bash
npx @octopusthink/app-site actions
```

GitHub Actions then deploys the site [as each phase starts](deploying.md#on-the-dates-of-a-release). `npm run lint` fails if the dates in the workflow are different.

The dates are also in `site.phaseDates`, for text like “Out on 28 December”.

## Trying another phase

While `npm run dev` runs, click 🐙🛠️ in the bottom corner of any page to open the dev tools, and pick a phase. The dev server restarts in that phase, and the page reloads. It stays in that phase until you stop `npm run dev`, then goes back to the configured one. Phases the site can't be shown in, like one that needs `app.appStoreUrl` when there isn't one yet, say why.

The dev tools are in the root layout, `src/app/layout.tsx`, and aren't part of the built site. If a site doesn't have them yet, add them at the end of `<body>`:

```tsx
import { DevTools } from "@octopusthink/app-site/components";

// …
<body className="flex min-h-screen flex-col">
  {children}
  <DevTools />
</body>;
```

To choose the phase from the command line instead, set `SITE_PHASE`, whatever the configuration says. It works with every command:

```bash
SITE_PHASE=launched npm run dev
SITE_PHASE=launched npm run preview
```

It works with `npm run deploy` too, so only set it there if you mean to.

The phase is fixed when a command starts, so restart `npm run dev` after changing `phase` or a date. The dev tools go over `SITE_PHASE` until `npm run dev` stops.

## What changes

|                              | Beta                              | Pre-order                  | Launched and normal               |
| ---------------------------- | --------------------------------- | -------------------------- | --------------------------------- |
| `site.cta` and `<CtaButton>` | `beta.label`, leading to `/#beta` | “Pre-order”, to the store  | `cta.label`, leading to the store |
| `<AppStoreButton>`           | “Download on the…”                | “Pre-order on the…”        | “Download on the…”                |
| `site.isBeta`                | `true`                            | `false`                    | `false`                           |
| Pages in `beta.unlisted`     | Unlisted, and not in navigation   | Listed                     | Listed                            |

`launched` and `normal` are the same until you say what's different about the offer.

Because links to unlisted pages are left out by themselves, put every link in `nav` and `footerLinks` from the start. They appear when the page is ready.

A beta site can still be found in search results: only its unlisted pages can't.

### Settings

Settings in `phases` replace the site's own in that phase, whether or not the site goes by the date:

```ts
prices: { pro: { USD: 30 } },
phases: {
  "pre-order": { cta: { label: "Pre-order for $10" }, prices: { pro: { USD: 10 } } },
  launched: { prices: { pro: { USD: 10 } } },
},
```

These can change: `cta`, `description`, `footerLinks`, `nav`, `newsletter`, `prices`, `shareImage`, `socialDescription`, `tagline` and `unlisted`. Each is replaced as a whole, apart from `cta`.

### Pages and text

An MDX page with `phases` in its front matter is only part of the site in those phases:

```yaml
phases: [beta, pre-order]
```

For part of a page, use `<InPhase>`. It works in MDX and TSX:

```mdx
import { InPhase } from "@octopusthink/app-site/components";

import { site } from "@/lib/site";

<InPhase phase={["pre-order", "launched"]} site={site}>

Get it before 11 January, and every feature is yours for free.

</InPhase>
```

In MDX, write the phases out like this, rather than with a variable. What's for other phases is taken out before the page is built, so it isn't in search, `llms.txt` or the description either. Link to a page that's only in some phases from inside an `<InPhase>`, or the link is broken in the others.

In TSX, `site.phase` picks between several versions. TypeScript says if one is missing:

```tsx
import type { SitePhase } from "@octopusthink/app-site";

const headline: Record<SitePhase, string> = {
  beta: "Help us test",
  "pre-order": "Out on 28 December",
  launched: "Free until 11 January",
  normal: "Try it free for 30 days",
};

<h2>{headline[site.phase]}</h2>;
```

Anything in a client component is in the site's JavaScript, whatever the phase. That includes `src/lib/site.ts` if one imports it. Keep a secret, like a price you haven't announced, out of both until it's public.

## The home page

Write the home page once, for every phase:

```tsx
import {
  BetaSection,
  betaFaqs,
  CtaButton,
  Faq,
} from "@octopusthink/app-site/components";

import { PageShell } from "@/components/page-shell";
import { site } from "@/lib/site";

export default function HomePage() {
  return (
    <PageShell>
      <CtaButton site={site} size="large" />

      {site.isBeta && (
        <>
          <BetaSection
            perks={["Try new features first", "Have a say in what we build"]}
            site={site}
          />
          <Faq items={betaFaqs(site)} />
        </>
      )}
    </PageShell>
  );
}
```

`betaFaqs()` covers how to join and how to send feedback. Add questions that depend on the app, like what the beta costs: `items={[{ question: "Is it free?", answer: "…" }, ...betaFaqs(site)]}`.

`<BetaSection>` is where the main button leads, so a home page in the beta needs one. If the site draws its own, give it `id="beta"`.

## Short links

The build adds these to the site's redirects, so the App Store and beta URLs are only written down once:

| Link                                      | Leads to                                     |
| ----------------------------------------- | -------------------------------------------- |
| `/download-on-the-app-store`, `/download` | `app.appStoreUrl`                            |
| `/testflight`                             | `beta.joinUrl`, if it's a TestFlight link    |
| `/join-beta`                              | `beta.joinUrl`, if it isn't, like a download |

To send one somewhere else, add it to `public/_redirects`. A page can't have one of these as its URL.

Link to them with `<SmartLink>` or a plain `<a>`, not `next/link`. That would load the App Store in the background as soon as the link is on screen.

## Moving to the next phase

1. Add `app.appStoreUrl`, if it isn't there, and check that it opens.
2. Set `phase`, or its date. For a date-based site, run `npx @octopusthink/app-site actions`.
3. Look for copy that only makes sense in an earlier phase, on every page: “free during beta”, “coming soon”, “join”, “pre-order”.
4. Check that prices, system requirements and the help pages are right for the version that's coming.
5. Run `npm run lint`. For a date-based site, it checks the phases that are still to come as well as the current one.
6. Run `SITE_PHASE=… npm run preview` for each phase that's coming, and click the main button on the home page and on a help page. The build checks every link in that phase.

Leave `beta` in the configuration. `/testflight` keeps working for people who have the link, and the beta is there if you need it again.
