'use client';

import { useEffect, useState } from 'react';

import { HelpSearchForm } from './help-search-form.tsx';

/**
 * For the 404 page: a help search box, if the missing page was a help page, since someone there is
 * probably looking for an answer. Every missing page is served the same static file, so the path is
 * only known in the browser.
 */
export const NotFoundHelp = ({ className = '' }: { className?: string }) => {
  const [isHelpPage, setIsHelpPage] = useState(false);

  useEffect(() => {
    setIsHelpPage(/^\/help(\/|$)/.test(window.location.pathname));
  }, []);

  return isHelpPage ? (
    <div className={`flex flex-col gap-4 ${className}`}>
      <p>Looking for an answer? Try searching our help pages:</p>
      <HelpSearchForm />
    </div>
  ) : null;
};
