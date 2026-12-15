import { existsSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';

export type ImageSize = { height: number; isAnimated: boolean; width: number };

const publicFile = (src: string) => join(process.cwd(), 'public', decodeURIComponent(src));

/** The size of an image in ./public, or of each frame of an animation. */
export const readImageSize = async (src: string): Promise<ImageSize> => {
  if (!existsSync(publicFile(src))) {
    throw new Error(`A page shows the image ${src}, but there's no public${src}.`);
  }
  const { height, pageHeight, pages = 1, width } = await sharp(publicFile(src)).metadata();
  return { height: pageHeight ?? height, isAnimated: pages > 1, width };
};

/**
 * An image's dark mode version, if it has one: `foo-dark@2x.png` for `foo@2x.png`, or
 * `foo-dark.png` for `foo.png`.
 */
export const findDarkVersion = (src: string): string | null => {
  const dark = src.replace(/(@2x)?(\.[a-z]+)$/i, '-dark$1$2');
  return dark !== src && existsSync(publicFile(dark)) ? dark : null;
};

/** A Retina screenshot, named `foo@2x.png`, has two pixels for every point on screen. */
export const isRetina = (src: string): boolean => /@2x\.[a-z]+$/i.test(src);
