import type { ReactNode } from 'react';

import type { SitePhase } from '../phase.ts';
import type { Site } from '../site.ts';

/**
 * Shows something only in some phases, like `<InPhase phase="beta" site={site}>`. In an MDX page,
 * write the phases out: text for other phases is taken out before the page is built.
 */
export const InPhase = ({
  children,
  phase,
  site,
}: {
  children: ReactNode;
  phase: SitePhase | readonly SitePhase[];
  site: Pick<Site, 'phase'>;
}) => ([phase].flat().includes(site.phase) ? children : null);
