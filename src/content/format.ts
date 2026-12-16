const dateFormat = new Intl.DateTimeFormat('en-GB', { dateStyle: 'long', timeZone: 'UTC' });

/** A date in words, eg. “3 November 2026”. In UTC, so it doesn't depend on where it's built. */
export const formatDate = (date: Date): string => dateFormat.format(date);
