import type { Metadata } from 'next';

import type { Site } from '../site.ts';

type PageMetadataOptions = {
  description?: string | null;
  /** The page's other versions by locale, with `x-default` for the original. See `languagesOf()`. */
  languages?: Record<string, string>;
  /** The page's locale, if it's a localised version. */
  locale?: string | null;
  /** The page's URL, eg. `/press`. */
  path: string;
  /** The page's title. The site's name is added to it, unless it's `absolute`. */
  title: string | { absolute: string };
};

/**
 * Metadata for a page: its title, description and canonical URL, for search results and for link
 * previews.
 *
 * Next.js replaces the layout's `openGraph` and `twitter` objects rather than merging them, so
 * this repeats the site's name and share image. Without it, every page's link preview would be the
 * home page's.
 */
export const pageMetadata = (
  site: Site,
  { description, languages, locale, path, title }: PageMetadataOptions,
): Metadata => {
  // Link previews don't get the layout's title template, so apply it here.
  const fullTitle = typeof title === 'string' ? `${title} · ${site.name}` : title.absolute;
  const socialDescription = description ?? site.socialDescription;

  return {
    alternates: { canonical: path, ...(languages && { languages }) },
    description: description ?? site.description,
    openGraph: {
      description: socialDescription,
      images: [site.shareImage],
      ...(locale && { locale: locale.replaceAll('-', '_') }),
      siteName: site.name,
      title: fullTitle,
      type: 'website',
      url: path,
    },
    title,
    twitter: {
      card: 'summary_large_image',
      description: socialDescription,
      images: [site.shareImage],
      title: fullTitle,
    },
  };
};

/**
 * The `hreflang` links between a page and its localised versions, by locale. The original is
 * `x-default`, the version for everyone else. `undefined` if the page has no other versions.
 */
export const languagesOf = (
  versions: readonly { locale: string | null; path: string }[],
): Record<string, string> | undefined =>
  versions.length > 1
    ? Object.fromEntries(versions.map(({ locale, path }) => [locale ?? 'x-default', path]))
    : undefined;

const noIndex = (robots: Metadata['robots']): Metadata['robots'] =>
  typeof robots === 'string' ? `noindex, ${robots}` : { ...robots, index: false };

/**
 * A TSX page's own metadata, with what it leaves out filled in. Its link preview's details are
 * merged with ours, so that a page can change only its image, say, and keep the rest.
 */
export const completeMetadata = (
  site: Site,
  own: Metadata,
  {
    isUnlisted,
    languages,
    locale,
    path,
  }: { isUnlisted: boolean } & Pick<PageMetadataOptions, 'languages' | 'locale' | 'path'>,
): Metadata => {
  const { description, openGraph, title, twitter } = own;
  const hasTitle = typeof title === 'string' || (title && 'absolute' in title && title.absolute);
  const base = pageMetadata(site, {
    description,
    languages,
    locale,
    path,
    title: hasTitle
      ? (title as string | { absolute: string })
      : { absolute: `${site.name} · ${site.tagline}` },
  });

  return {
    ...base,
    ...own,
    alternates: { ...base.alternates, ...own.alternates },
    openGraph: { ...base.openGraph, ...openGraph } as Metadata['openGraph'],
    twitter: {
      ...base.twitter,
      // A card on Twitter says the same as everywhere else, unless it's told not to.
      ...(openGraph?.title && { title: openGraph.title }),
      ...(openGraph?.description && { description: openGraph.description }),
      ...(openGraph?.images && { images: openGraph.images }),
      ...twitter,
    } as Metadata['twitter'],
    ...(isUnlisted && { robots: noIndex(own.robots) }),
  };
};

/** Metadata for the root layout: what every page starts from. */
export const rootMetadata = (site: Site): Metadata => {
  const title = `${site.name} · ${site.tagline}`;
  const { alternates: _, ...metadata } = pageMetadata(site, {
    path: '/',
    title: { absolute: title },
  });

  return {
    ...metadata,
    // The name under the icon on a Home Screen. It opens in the browser, like any other site.
    appleWebApp: { capable: false, title: site.name },
    icons: {
      apple: '/apple-touch-icon.png',
      icon: [
        { sizes: '48x48', url: '/favicon.ico' },
        { sizes: 'any', type: 'image/svg+xml', url: '/favicon.svg' },
      ],
    },
    metadataBase: new URL(site.url),
    title: { default: title, template: `%s · ${site.name}` },
  };
};
