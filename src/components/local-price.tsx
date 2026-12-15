'use client';

import { useSyncExternalStore } from 'react';

import { formatPrice } from '../prices.ts';
import type { Prices } from '../site.ts';

const subscribe = () => () => {};

/**
 * A price in the visitor's own currency, if it has one set, and in US dollars if not. The page
 * itself always has the US price; the browser swaps it once it loads.
 */
export const LocalPrice = ({ prices }: { prices: Prices }) =>
  formatPrice(
    prices,
    useSyncExternalStore(
      subscribe,
      () => navigator.language,
      () => 'en-US',
    ),
  );
