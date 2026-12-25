'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState, useSyncExternalStore } from 'react';

import {
  ATTEMPTED_COOKIE,
  attemptRedirect,
  type LocalizedVersion,
  preferredLocale,
  redirectScript,
} from '../locale-redirect.ts';

const subscribe = () => () => {};

/**
 * Sends a visitor to the version of a page that suits them, the first time they open a page that has
 * versions. A localised version has none to send them to, but it uses up their one attempt, so that
 * they can go from it to the original.
 *
 * The page's HTML has a script that does this before anything is drawn. Browsers don't run that after
 * moving between pages, so an effect does. The cookie stops one from repeating the other.
 */
export const LocaleRedirect = ({ versions }: { versions: readonly LocalizedVersion[] }) => {
  const router = useRouter();
  const isHydrating = useSyncExternalStore(
    subscribe,
    () => false,
    () => true,
  );
  const [isFirstPage] = useState(isHydrating);

  useEffect(() => {
    const path = attemptRedirect(preferredLocale, versions, ATTEMPTED_COOKIE);
    if (path) {
      router.replace(path);
    }
  }, [router, versions]);

  return (
    isFirstPage && (
      <script
        // biome-ignore lint/security/noDangerouslySetInnerHtml: It's our own code, and each `<` in its data is escaped.
        dangerouslySetInnerHTML={{ __html: redirectScript(versions) }}
        // The server and the browser have different builds of the same code.
        suppressHydrationWarning
      />
    )
  );
};
