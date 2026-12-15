import type { ReactNode } from 'react';

// `versionLabel` replaces `label` when there's a version, eg. “Coming in 3.3”.
const statuses = {
  'coming-later': { className: 'bg-status-coming-later', label: 'Coming later' },
  'coming-soon': {
    className: 'bg-status-coming-soon',
    label: 'Coming soon',
    versionLabel: 'Coming',
  },
  improved: { className: 'bg-status-improved', label: 'Improved' },
  new: { className: 'bg-status-new', label: 'New' },
} as const;

export type RoadmapStatus = keyof typeof statuses;

/** A feature that's on its way, or a change in a past release. */
export const RoadmapCard = ({
  as: Heading = 'h2',
  children,
  status,
  title,
  version,
}: {
  /** The level of the title's heading. Use `h3` if the cards are under a heading of their own. */
  as?: 'h2' | 'h3';
  children: ReactNode;
  status: RoadmapStatus;
  title: string;
  version?: string;
}) => {
  const {
    className,
    label,
    versionLabel = label,
  } = { versionLabel: undefined, ...statuses[status] };

  return (
    <li className="flex flex-col items-start gap-3">
      <span
        className={`rounded-full px-2.5 py-0.5 text-xs font-semibold tracking-wide text-white uppercase ${className}`}
      >
        {version ? `${versionLabel} in ${version}` : label}
      </span>
      <Heading className="font-display text-2xl font-bold tracking-tight">{title}</Heading>
      <div className="app-prose">{children}</div>
    </li>
  );
};

/** Lays out `<RoadmapCard>`s, in two columns on wide screens. */
export const RoadmapGrid = ({ children }: { children: ReactNode }) => (
  <ul className="grid grid-cols-1 gap-x-16 gap-y-12 lg:grid-cols-2">{children}</ul>
);
