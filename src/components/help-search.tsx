'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';

import { HelpSearchForm } from './help-search-form.tsx';

// `meta` comes from the data-pagefind-meta attributes on help pages.
type SearchResult = { meta: { description?: string; title?: string }; url: string };

// The parts of Pagefind's browser API this uses: https://pagefind.app/docs/api/
type Pagefind = {
  debouncedSearch: (
    query: string,
    options?: object,
    debounceTimeoutMs?: number,
  ) => Promise<{ results: { data: () => Promise<SearchResult> }[] } | null>;
  init: () => Promise<void>;
};

const MAX_RESULTS = 10;

// `app-site build` writes the search index after `next build`, so it doesn't exist under
// `next dev`. It's loaded from the site as it runs, so the bundler must leave it alone.
let pagefind: Promise<Pagefind> | undefined;
const loadPagefind = () => {
  // @ts-expect-error: TypeScript can't find it either.
  pagefind ??= import(/* webpackIgnore: true */ '/pagefind/pagefind.js')
    .then(async (module: Pagefind) => {
      await module.init();
      return module;
    })
    .catch((error) => {
      pagefind = undefined;
      throw error;
    });
  return pagefind;
};

/**
 * Searches the help pages as you type. The query lives in the URL (/help?q=…), so a search can be
 * linked to, for example from the app.
 */
export const HelpSearch = ({ className = '', email }: { className?: string; email: string }) => {
  // `null` until the query has been read from the URL.
  const [query, setQuery] = useState<string | null>(null);
  // The last search that finished, which might be for an earlier query than the one in the box.
  const [search, setSearch] = useState<{ query: string; results: SearchResult[] } | null>(null);
  const [isUnavailable, setIsUnavailable] = useState(false);

  useEffect(() => {
    setQuery(new URLSearchParams(window.location.search).get('q') ?? '');
  }, []);

  useEffect(() => {
    if (query === null) {
      return;
    }

    const url = new URL(window.location.href);
    if (query) {
      url.searchParams.set('q', query);
    } else {
      url.searchParams.delete('q');
    }
    window.history.replaceState(null, '', url);

    if (!query.trim()) {
      setSearch(null);
      return;
    }

    let isCurrent = true;
    loadPagefind()
      .then((index) => index.debouncedSearch(query, {}, 200))
      .then(async (found) => {
        // `null` means a newer search replaced this one.
        if (!found) {
          return;
        }
        const results = await Promise.all(
          found.results.slice(0, MAX_RESULTS).map((result) => result.data()),
        );
        if (isCurrent) {
          setSearch({ query, results });
          setIsUnavailable(false);
        }
      })
      .catch(() => {
        if (isCurrent) {
          setIsUnavailable(true);
        }
      });

    return () => {
      isCurrent = false;
    };
  }, [query]);

  const emailLink = (
    <a className="text-link underline underline-offset-3" href={`mailto:${email}`}>
      email us
    </a>
  );

  return (
    <div className={`flex flex-col gap-6 ${className}`}>
      <HelpSearchForm
        onChange={(event) => setQuery(event.target.value)}
        onSubmit={(event) => event.preventDefault()}
        value={query ?? ''}
      />

      <div aria-live="polite" className="flex flex-col gap-6 empty:hidden">
        {isUnavailable &&
          (process.env.NODE_ENV === 'development' ? (
            <p>
              Search only works in a build. Run the <code>preview</code> script to try it.
            </p>
          ) : (
            <p>Search isn’t working right now. Browse the help topics below, or {emailLink}.</p>
          ))}

        {!isUnavailable && search?.results.length === 0 && search.query === query && (
          <p>
            No results for “{query}”. Try different words, or {emailLink} and we’ll help you out.
          </p>
        )}

        {!isUnavailable && !!search?.results.length && (
          <ol className="flex flex-col gap-5">
            {search.results.map(({ meta, url }) => (
              <li className="flex flex-col gap-1" key={url}>
                <Link
                  className="text-lg font-semibold text-link underline underline-offset-3"
                  // Pagefind gives each page's file, and the site serves them without the .html.
                  href={url.replace(/\.html$/, '')}
                >
                  {meta.title}
                </Link>
                {meta.description && <p className="text-ink-muted">{meta.description}</p>}
              </li>
            ))}
          </ol>
        )}
      </div>
    </div>
  );
};
