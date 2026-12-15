import type { Site } from './site.ts';

export type OctopusApp = { description: string; name: string; url: string };

/**
 * Octopus Think's apps. Each site's footer links to the others, so adding an app here adds it to
 * every site the next time they update this package.
 */
export const octopusApps: readonly OctopusApp[] = [
  {
    description: 'Mute your microphone in any Mac app, from the menu bar or with a shortcut.',
    name: 'Mic Drop',
    url: 'https://getmicdrop.com',
  },
  {
    description: 'Time tracking in your Mac’s menu bar, for freelancers and small businesses.',
    name: 'Turnip',
    url: 'https://turniptimer.com',
  },
  {
    description: 'Find the best time to run, whatever the weather.',
    name: 'Tortoise Forecast',
    url: 'https://tortoise.run',
  },
];

/** Every app but the one this site is for. */
export const otherApps = (site: Pick<Site, 'url'>): OctopusApp[] =>
  octopusApps.filter(({ url }) => url !== site.url);
