import ExportedImage from 'next-image-export-optimizer';
import type { ComponentProps } from 'react';

export type OptimizedImageProps = ComponentProps<typeof ExportedImage>;

// The build makes WebP copies of these, but next-image-export-optimizer asks for AVIF ones.
const isResizable = (src: OptimizedImageProps['src']) =>
  typeof src === 'string' && src.startsWith('/images/') && !/\.(avif|svg)$/i.test(src);

// Cloudflare redirects a URL with an `@` in it, like `foo@2x.png`, to one with `%40`.
const encodeSource = (src: OptimizedImageProps['src']) =>
  typeof src === 'string' && src.startsWith('/') ? src.replaceAll('@', '%40') : src;

/**
 * An image from public/images. `app-site build` makes smaller WebP copies of it, and browsers
 * pick the one that fits.
 *
 * `next dev` shows the original, since the copies are only made by a build: otherwise an edited
 * image would keep showing its old version. So do images outside public/images.
 */
export const OptimizedImage = (props: OptimizedImageProps) => {
  const unoptimized = process.env.NODE_ENV === 'development' || !isResizable(props.src);

  return (
    <ExportedImage
      unoptimized={unoptimized}
      // The blurred placeholder is one of the copies.
      {...(unoptimized && { placeholder: 'empty' as const })}
      {...props}
      src={encodeSource(props.src)}
    />
  );
};

export type ThemedImageProps = Omit<OptimizedImageProps, 'src'> & {
  /** The image for dark mode. */
  dark: string;
  /** The dark image's size, if it isn't the same as the light one's. */
  darkHeight?: number;
  darkWidth?: number;
  /** The image for light mode. */
  light: string;
};

/** Shows one of two images, to match the visitor's light or dark mode. */
export const ThemedImage = ({
  className = '',
  dark,
  darkHeight,
  darkWidth,
  light,
  ...props
}: ThemedImageProps) => (
  <>
    <OptimizedImage {...props} className={`dark:hidden ${className}`} src={light} />
    <OptimizedImage
      {...props}
      className={`hidden dark:block ${className}`}
      height={darkHeight ?? props.height}
      src={dark}
      width={darkWidth ?? props.width}
    />
  </>
);
