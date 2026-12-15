import type { ReactNode } from 'react';

import { CheckIcon } from './icons.tsx';

/** One way to buy the app: its name, price, and what you get. */
export const PriceCard = ({
  action,
  as: Heading = 'h3',
  eyebrow,
  features,
  highlighted = false,
  name,
  price,
}: {
  /** The button at the bottom. */
  action?: ReactNode;
  /** The level of the name's heading. Use `h2` if the cards are right under the page's title. */
  as?: 'h2' | 'h3';
  eyebrow?: ReactNode;
  features: readonly string[];
  highlighted?: boolean;
  name: string;
  /** Usually a `<LocalPrice>`. */
  price: ReactNode;
}) => (
  <div
    className={`flex flex-col gap-6 rounded-card border-2 bg-surface p-8 ${highlighted ? 'border-accent' : 'border-transparent'}`}
  >
    <div>
      {eyebrow && <p className="text-sm font-semibold text-ink-muted">{eyebrow}</p>}
      <div className="flex items-baseline justify-between gap-4">
        <Heading className="font-display text-3xl font-bold tracking-tight">{name}</Heading>
        <p className="font-display text-3xl font-bold">{price}</p>
      </div>
    </div>
    <ul className="flex flex-col gap-2">
      {features.map((feature) => (
        <li className="flex items-start gap-2" key={feature}>
          <CheckIcon className="mt-0.5 size-5 text-link" />
          {feature}
        </li>
      ))}
    </ul>
    {action && <div className="mt-auto">{action}</div>}
  </div>
);
