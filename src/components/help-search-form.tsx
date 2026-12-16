import type { ChangeEvent, SubmitEvent } from 'react';

import { Button } from './button.tsx';
import { SearchIcon } from './icons.tsx';

/**
 * The help search box. On its own it's a plain form that opens the results at /help?q=…, so it
 * works before (or without) JavaScript. `<HelpSearch>` adds the results.
 */
export const HelpSearchForm = ({
  className = '',
  onChange,
  onSubmit,
  value,
}: {
  className?: string;
  onChange?: (event: ChangeEvent<HTMLInputElement>) => void;
  onSubmit?: (event: SubmitEvent<HTMLFormElement>) => void;
  value?: string;
}) => (
  <search className={className}>
    <form action="/help" className="flex gap-2" onSubmit={onSubmit}>
      <label className="relative min-w-0 flex-1">
        <span className="sr-only">Search help</span>
        <SearchIcon className="pointer-events-none absolute top-1/2 left-3.5 size-5 -translate-y-1/2 text-ink-muted" />
        <input
          className="h-11 w-full rounded-control border-2 bg-page ps-11 pe-3 text-base text-ink placeholder:text-ink-muted"
          name="q"
          onChange={onChange}
          placeholder="Search help"
          type="search"
          value={value}
        />
      </label>
      <Button type="submit">Search</Button>
    </form>
  </search>
);
