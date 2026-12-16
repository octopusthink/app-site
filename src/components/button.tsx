import Link from 'next/link';
import type { ComponentProps, ReactNode } from 'react';

import { APP_STORE_LINK, SHORT_LINKS, type Site } from '../site.ts';
import { AppleIcon } from './icons.tsx';

const variants = {
  outline: 'border-line text-ink hover:bg-surface',
  solid: 'border-transparent bg-accent text-on-accent hover:bg-accent-hover',
} as const;

const sizes = {
  large: 'h-12 px-7 text-lg',
  medium: 'h-11 px-5 text-base',
} as const;

type ButtonStyle = {
  className?: string;
  size?: keyof typeof sizes;
  variant?: keyof typeof variants;
};

const buttonClass = ({ className = '', size = 'medium', variant = 'solid' }: ButtonStyle) =>
  `inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 rounded-control border-2 font-display font-semibold whitespace-nowrap transition-colors ${sizes[size]} ${variants[variant]} ${className}`;

// Next.js's <Link> is only for this site's own pages. Short links lead off the site, which it would
// follow as soon as they're on screen. It also ignores a click on a #section that's already in the
// URL, so it wouldn't scroll there a second time.
const isOwnPage = (href: string) =>
  href.startsWith('/') && !href.includes('#') && !SHORT_LINKS.includes(href);

export type SmartLinkProps = Omit<ComponentProps<'a'>, 'href'> & { href: string };

/** A link to anywhere: client-side navigation for the site's own pages, and a plain link if not. */
export const SmartLink = ({ href, ...props }: SmartLinkProps) =>
  isOwnPage(href) && !props.download ? (
    <Link href={href} {...props} />
  ) : (
    <a href={href} {...props} />
  );

export type ButtonLinkProps = SmartLinkProps & ButtonStyle;

/** A link that looks like a button. */
export const ButtonLink = ({ className, size, variant, ...props }: ButtonLinkProps) => (
  <SmartLink {...props} className={buttonClass({ className, size, variant })} />
);

export type ButtonProps = ComponentProps<'button'> & ButtonStyle;

/** A button, for forms. */
export const Button = ({ className, size, type = 'button', variant, ...props }: ButtonProps) => (
  <button {...props} className={buttonClass({ className, size, variant })} type={type} />
);

/**
 * The site's main button. It leads to the beta, then to the App Store, so a page that uses it doesn't
 * change when the app launches.
 */
export const CtaButton = ({
  children,
  site,
  ...props
}: Omit<ButtonLinkProps, 'href'> & { children?: ReactNode; site: Site }) => (
  <ButtonLink {...props} href={site.cta.href}>
    {children ?? site.cta.label}
  </ButtonLink>
);

/**
 * The black “Download on the App Store” button, or “Pre-order” in that phase. For a Mac app, it says
 * “Mac App Store”.
 */
export const AppStoreButton = ({
  className = '',
  href = APP_STORE_LINK,
  site,
}: {
  className?: string;
  href?: string;
  site: Pick<Site, 'app' | 'phase'>;
}) => {
  const isMacOnly = site.app.platforms.every((platform) => platform === 'macOS');
  const store = isMacOnly ? 'Mac App Store' : 'App Store';
  const action = site.phase === 'pre-order' ? 'Pre-order' : 'Download';

  return (
    <a
      aria-label={`${action} on the ${store}`}
      className={`inline-flex items-center gap-2 rounded-control bg-black px-3.5 py-2 text-white transition-colors hover:bg-black/80 dark:bg-white dark:text-black dark:hover:bg-white/80 ${className}`}
      href={href}
    >
      <AppleIcon className="-mt-1 size-7" />
      <span className="flex flex-col items-start gap-0.5">
        <span className="text-xs leading-none">{action} on the</span>
        <span className="text-lg leading-none font-semibold tracking-tight">{store}</span>
      </span>
    </a>
  );
};
