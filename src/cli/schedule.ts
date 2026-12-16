/** When a date-based site is deployed by itself: as each phase of its release starts. */
import { SITE_PHASES } from '../phase.ts';
import type { Site } from '../site.ts';

export type ScheduledRun = { cron: string; phase: string };

const MINUTE = 60_000;

// GitHub can drop a run when it's busy, which is mostly on the hour, so each phase has a second one.
// If the first one worked, that only deploys the same site again.
const DELAYS = [5 * MINUTE, 65 * MINUTE];

// GitHub reads these in UTC. They can't say which year.
const toCron = (time: number) => {
  const date = new Date(time);
  return `${date.getUTCMinutes()} ${date.getUTCHours()} ${date.getUTCDate()} ${date.getUTCMonth() + 1} *`;
};

/**
 * The runs for a site's phases. The first list is the one to write, without the dates that have
 * passed. The others are what it was before each of those did: still right, only longer.
 */
export const phaseSchedules = (
  site: Site,
  now = Date.now(),
): [ScheduledRun[], ...ScheduledRun[][]] => {
  const starts = site.isDateBased
    ? SITE_PHASES.flatMap((phase) => {
        const date = phase === 'beta' ? undefined : site.phaseDates[phase];
        // Cron has no seconds, so round up: a run can't be before the phase starts.
        return date ? [{ phase, time: Math.ceil(Date.parse(date) / MINUTE) * MINUTE }] : [];
      })
    : [];
  const passed = starts.filter(({ time }) => time + Math.max(...DELAYS) <= now).length;
  const from = (index: number) =>
    starts
      .slice(index)
      .flatMap(({ phase, time }) => DELAYS.map((delay) => ({ cron: toCron(time + delay), phase })));
  return [from(passed), ...Array.from({ length: passed }, (_, index) => from(passed - 1 - index))];
};
