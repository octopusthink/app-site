# Beta and normal mode

`mode` in `src/lib/site.ts` says where the app is:

- **`"beta"`**: it isn't on the App Store yet. The main button leads to the home page's beta section, which explains how to join.
- **`"normal"`**: it's launched. The main button leads to the App Store.

```ts
export const site = defineSite({
  mode: 'beta',
  app: {
    platforms: ['iOS', 'watchOS'],
    appStoreUrl: 'https://apps.apple.com/app/id1234567890', // needed in normal mode
  },
  beta: {
    joinUrl: 'https://testflight.apple.com/join/…', // needed in beta mode
    label: 'Get beta access',
    unlisted: ['/press'],
  },
  cta: { label: 'Free download' }, // the main button in normal mode
  // …
});
```

## What changes

|                                    | Beta                              | Normal                            |
| ---------------------------------- | --------------------------------- | --------------------------------- |
| `site.cta` and `<CtaButton>`       | `beta.label`, leading to `/#beta` | `cta.label`, leading to the store |
| `site.isBeta`                      | `true`                            | `false`                           |
| Pages in `beta.unlisted`           | Unlisted                          | Listed                            |
| Links to those pages in navigation | Left out                          | Shown                             |

Because links to unlisted pages are left out by themselves, put every link in `nav` and `footerLinks` from the start. They appear when the page is ready.

A beta site can still be found in search results: only its unlisted pages can't.

## The home page in both modes

Write the home page once, for both:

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

`<BetaSection>` is where the main button leads, so a home page in beta mode needs one. If the site draws its own, give it `id="beta"`.

## Short links

The build adds these to the site's redirects, so the App Store and beta URLs are only written down once:

| Link                                      | Leads to                                     |
| ----------------------------------------- | -------------------------------------------- |
| `/download-on-the-app-store`, `/download` | `app.appStoreUrl`                            |
| `/testflight`                             | `beta.joinUrl`, if it's a TestFlight link    |
| `/join-beta`                              | `beta.joinUrl`, if it isn't, like a download |

To send one somewhere else, add it to `public/_redirects`.

Link to them with `<SmartLink>` or a plain `<a>`, not `next/link`. That would load the App Store in the background as soon as the link is on screen.

## Launching

1. Add `app.appStoreUrl`, if it isn't there.
2. Set `mode` to `"normal"`.
3. Look for copy that only makes sense in a beta, on every page: “free during beta”, “coming soon”, “join”.
4. Check that prices, system requirements and the help pages are right for the version that's launching.
5. Run `npm run lint`, then `npm run preview` and click the main button on the home page and on a help page.

Leave `beta` in the configuration. `/testflight` keeps working for people who have the link, and the beta is there if you need it again.
