/**
 * What the dev tools panel and the dev server say to each other. Plain data, because the panel
 * runs in the browser.
 */

import type { SitePhase } from '../phase.ts';

/** Where `next dev` serves the dev tools' API. */
export const DEV_TOOLS_PATH = '/__app-site/dev-tools';

export type DevToolsState = {
  /** The phase the site is in now. */
  phase: SitePhase;
  /** The phase it's in without the dev tools: from `phase` in its configuration, or SITE_PHASE. */
  configured: SitePhase;
  /** Every phase, with what stops the site from being shown in it, if anything. */
  phases: { phase: SitePhase; problem?: string }[];
  /** Different each time the dev server starts, so the panel can tell when it's restarted. */
  session: string;
};

/** What the panel sends to change phase. `null` goes back to the configured one. */
export type DevToolsRequest = { phase: SitePhase | null };
