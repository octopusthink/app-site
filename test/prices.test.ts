import { expect, it } from 'vitest';

import { formatPrice } from '../src/prices.ts';

const prices = { BRL: 24.9, EUR: 6, GBP: 5, JPY: 700, USD: 5 };

it.each([
  ['en-GB', '£5'],
  ['en-US', '$5'],
  ['de-DE', '6 €'],
  ['bg-BG', '6 €'],
  ['ja-JP', '￥700'],
  ['pt-BR', 'R$ 24,90'],
  // Sweden has no price of its own here, and “5 kr” would be wrong.
  ['sv-SE', '5 US$'],
  ['en-CA', 'US$5'],
  // A language without a country, as Chrome gives for Japanese.
  ['ja', '￥700'],
  ['pt', 'R$ 24,90'],
  // Not a valid language. Linux can give one like it.
  ['en-US@posix', '$5'],
  ['', '$5'],
])('shows %s visitors %s', (locale, price) => {
  expect(formatPrice(prices, locale).replace(/\s/g, ' ')).toBe(price);
});
