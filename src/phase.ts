/**
 * Where an app is in its release. A site is built for one phase, and stays in it until it's built
 * again: nothing here runs in a visitor's browser to decide what they see.
 */

/** Every phase, in order. */
export const SITE_PHASES = ['beta', 'pre-order', 'launched', 'normal'] as const;

/**
 * - `beta`: the app isn't on the App Store yet. The site's main button leads to the beta.
 * - `pre-order`: people can order it on the App Store before it's out.
 * - `launched`: it's out, with an initial offer.
 * - `normal`: the initial offer is over.
 */
export type SitePhase = (typeof SITE_PHASES)[number];

/** A phase, or `date-based` to go by the dates in `phases` when the site is built. */
export type PhaseSetting = SitePhase | 'date-based';

/** When each phase starts. There's none for the beta, because it's what comes before the rest. */
export type PhaseDates = Partial<Record<Exclude<SitePhase, 'beta'>, string>>;

export const isSitePhase = (value: unknown): value is SitePhase =>
  SITE_PHASES.includes(value as SitePhase);

const DATE = /^(\d{4}-\d{2}-\d{2})(T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2}))?$/;

const parseDate = (phase: SitePhase, value: string): number => {
  const [, day] = DATE.exec(value) ?? [];
  const time = Date.parse(value);
  // JavaScript reads 31 February as a day in March.
  if (!day || Number.isNaN(time) || new Date(day).toISOString().slice(0, 10) !== day) {
    throw new Error(
      `defineSite: \`phases["${phase}"].startsAt\` must be a date like "2026-12-28", or a date and time with a time zone like "2026-12-28T09:00:00Z", but it's "${value}".`,
    );
  }
  return time;
};

/** The phase to build the site for, and the ones its dates say are still to come. */
export const resolvePhase = (
  setting: PhaseSetting,
  dates: PhaseDates,
  now: number,
): { phase: SitePhase; upcoming: SitePhase[] } => {
  const starts = SITE_PHASES.flatMap((phase) => {
    const date = phase === 'beta' ? undefined : dates[phase];
    return date === undefined ? [] : [{ phase, time: parseDate(phase, date) }];
  });
  for (const [index, { phase, time }] of starts.entries()) {
    const previous = starts[index - 1];
    if (previous && time <= previous.time) {
      throw new Error(
        `defineSite: the "${phase}" phase has to start after the "${previous.phase}" phase.`,
      );
    }
  }

  if (setting !== 'date-based') {
    return { phase: setting, upcoming: [] };
  }
  if (starts.length === 0) {
    throw new Error(
      'defineSite: a date-based site needs the dates of its phases, like `phases: { launched: { startsAt: "2026-12-28" } }`.',
    );
  }
  return {
    phase: starts.findLast(({ time }) => time <= now)?.phase ?? 'beta',
    upcoming: starts.filter(({ time }) => time > now).map(({ phase }) => phase),
  };
};
