'use client';

import { useEffect } from 'react';

import { SITE_LANG_ATTRIBUTE } from '../html-lang.ts';

/**
 * Sets `<html lang>` while a page is shown, and puts the site's own language back after it. The
 * site's layout draws `<html>`, which doesn't change between pages, so this is how a localised
 * version says what its language is after a navigation, and under `next dev`. The build writes it
 * into the page's HTML, for everything that doesn't run JavaScript.
 */
export const HtmlLang = ({ lang }: { lang: string }) => {
  useEffect(() => {
    const html = document.documentElement;
    if (!html.hasAttribute(SITE_LANG_ATTRIBUTE)) {
      html.setAttribute(SITE_LANG_ATTRIBUTE, html.lang);
    }
    html.lang = lang;
    return () => {
      html.lang = html.getAttribute(SITE_LANG_ATTRIBUTE) ?? '';
    };
  }, [lang]);
  return null;
};
