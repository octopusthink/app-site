import { getCurrency } from 'locale-currency';

import type { Prices } from './site.ts';

// Countries that have moved to the euro since locale-currency was last updated.
const NEW_EURO_COUNTRIES = new Set(['BG']);

const format = (
  price: number,
  locale: string,
  currency: string,
  currencyDisplay: 'narrowSymbol' | 'symbol',
) =>
  new Intl.NumberFormat(locale, {
    currency,
    currencyDisplay,
    // “$5” rather than “$5.00”, but “$4.50” rather than “$4.5”.
    ...(Number.isInteger(price) && { minimumFractionDigits: 0 }),
    style: 'currency',
  }).format(price);

/**
 * A price for a locale like `en-GB`, eg. “£5”.
 *
 * Only a currency with a price of its own is shown. Anyone else sees US dollars, since the App
 * Store charges them an equivalent: the dollar amount in their currency would be wrong. Where “$”
 * means another dollar, that's written “US$”.
 */
export const formatPrice = (prices: Prices, locale: string): string => {
  try {
    // A browser's language might not have a country, like `ja`, so use the likeliest one.
    const { region } = new Intl.Locale(locale).maximize();
    const currency = region && (NEW_EURO_COUNTRIES.has(region) ? 'EUR' : getCurrency(region));
    const localPrice = currency ? prices[currency] : undefined;

    return currency && localPrice !== undefined
      ? format(localPrice, locale, currency, 'narrowSymbol')
      : format(prices.USD, locale, 'USD', 'symbol');
  } catch {
    // Some browsers give a language that isn't a valid one, like `en-US@posix`.
    return format(prices.USD, 'en-US', 'USD', 'symbol');
  }
};
