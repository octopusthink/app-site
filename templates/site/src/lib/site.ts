import { defineSite } from "@octopusthink/app-site";

/**
 * The site's configuration. Everything that depends on the app or its launch
 * comes from here: see node_modules/@octopusthink/app-site/docs/modes.md.
 */
export const site = defineSite({
  name: {{json name}},
  url: {{json url}},

  // "beta" until the app is on the App Store, then "normal".
  mode: {{json mode}},

  tagline: {{json tagline}},
  description: {{json description}},
  email: {{json email}},

  app: {
    platforms: {{json platforms}},
{{appStoreUrl}}
  },

{{beta}}

  nav: [
    { href: "/help", label: "Help" },
    { href: "/roadmap", label: "Roadmap" },
  ],
  footerLinks: [
    { href: "/help", label: "Help" },
    { href: "/roadmap", label: "Roadmap" },
    { href: "/privacy", label: "Privacy" },
    { href: "/terms", label: "Terms" },
  ],

  // Pages that work, but aren't ready to be found.
  unlisted: [],
});
