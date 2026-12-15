/**
 * What a plain `next/image` uses: the original image, at any width. Next.js can't resize images on
 * a static site. `<OptimizedImage>` can, because `app-site build` makes the copies it needs.
 */
export default function imageLoader({ src, width }: { src: string; width: number }): string {
  // In development, Next.js warns about a loader that doesn't use the width.
  return process.env.NODE_ENV === 'development' ? `${src}?w=${width}` : src;
}
