/** `app-site icons`: makes the site's icons and share image from the app's icon. */
import { copyFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import sharp, { type Sharp } from 'sharp';

import type { Site } from '../site.ts';
import { CliError, success, warn } from './output.ts';
import { loadSite } from './project.ts';

export const APP_ICON = 'brand/app-icon.png';
const FAVICON = 'brand/favicon.svg';
const SHARE_IMAGE = 'brand/share-image.png';

const MIN_ICON_SIZE = 512;
const SHARE_WIDTH = 1200;
const SHARE_HEIGHT = 630;

const toPng = (image: Sharp) => image.png({ compressionLevel: 9 });

// The colour just inside the icon's top edge, in the middle: its background, for most app icons.
const readBackground = async (icon: string): Promise<{ b: number; g: number; r: number }> => {
  const { height, width } = await sharp(icon).metadata();
  const [r = 0, g = 0, b = 0] = await sharp(icon)
    .extract({
      height: 1,
      left: Math.floor(width / 2),
      top: Math.floor(height * 0.025),
      width: 1,
    })
    .flatten({ background: '#ffffff' })
    .toColourspace('srgb')
    .raw()
    .toBuffer();
  return { b, g, r };
};

// An .ico file holding PNGs, for browsers and tools that ask for /favicon.ico.
// https://en.wikipedia.org/wiki/ICO_(file_format)
const toIco = (images: { png: Buffer; size: number }[]) => {
  const HEADER_SIZE = 6;
  const ENTRY_SIZE = 16;
  const header = Buffer.alloc(HEADER_SIZE + ENTRY_SIZE * images.length);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);

  let offset = header.length;
  for (const [index, { png, size }] of images.entries()) {
    const entry = HEADER_SIZE + ENTRY_SIZE * index;
    header.writeUInt8(size, entry);
    header.writeUInt8(size, entry + 1);
    header.writeUInt16LE(1, entry + 4);
    header.writeUInt16LE(32, entry + 6);
    header.writeUInt32LE(png.length, entry + 8);
    header.writeUInt32LE(offset, entry + 12);
    offset += png.length;
  }
  return Buffer.concat([header, ...images.map(({ png }) => png)]);
};

const escapeMarkup = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

type TextStyle = {
  colour: string;
  isBold?: boolean;
  size: number;
  width: number;
  /** `word-char` breaks a word that's too long for a line by itself. */
  wrap?: 'word' | 'word-char';
};

const drawText = async (
  text: string,
  { colour, isBold = false, size, width, wrap = 'word' }: TextStyle,
) => {
  const { data, info } = await sharp({
    text: {
      dpi: 72,
      font: `Helvetica Neue, Helvetica, Arial, sans-serif ${size}`,
      rgba: true,
      text: `<span foreground="${colour}" weight="${isBold ? 'bold' : 'normal'}">${escapeMarkup(text)}</span>`,
      width,
      wrap,
    },
  })
    .png()
    .toBuffer({ resolveWithObject: true });
  return { height: info.height, input: data, width: info.width };
};

const MIN_TEXT_SIZE = 20;

// Draws text at the biggest size, up to `size`, that fits in the width and height. How much fits
// depends on the computer's fonts, so text that's too long is cut short rather than refused.
const fitText = async (text: string, style: TextStyle, maxHeight: number) => {
  for (let { size } = style; size >= MIN_TEXT_SIZE; size = Math.floor(size * 0.85)) {
    const drawn = await drawText(text, { ...style, size });
    if (drawn.height <= maxHeight && drawn.width <= style.width) {
      return drawn;
    }
  }

  const smallest: TextStyle = { ...style, size: MIN_TEXT_SIZE, wrap: 'word-char' };
  let drawn = await drawText(text, smallest);
  if (drawn.height > maxHeight) {
    warn(`“${text.slice(0, 40)}…” is too long to fit on the share image, so it's cut short there.`);
  }
  for (let { length } = text; drawn.height > maxHeight; ) {
    // As much of it as there's room for, going by how far it went over.
    length = Math.floor(length * (maxHeight / drawn.height) * 0.95);
    drawn = await drawText(`${text.slice(0, length).trimEnd()}…`, smallest);
  }
  return drawn;
};

// The app's icon, name and tagline, on the icon's own colour.
const drawShareImage = async (icon: string, site: Site) => {
  const ICON_SIZE = 340;
  const MARGIN = 90;
  const GAP = 24;
  const background = await readBackground(icon);
  // Whether the background is light enough for black text, by how bright it looks.
  const isLight = background.r * 0.299 + background.g * 0.587 + background.b * 0.114 > 150;
  const colour = isLight ? '#111111' : '#ffffff';
  const left = MARGIN + ICON_SIZE + 64;
  const textWidth = SHARE_WIDTH - left - MARGIN;

  const style = { colour, width: textWidth };
  const lines = [await fitText(site.name, { ...style, isBold: true, size: 76 }, 240)];
  // A tagline that's still a TODO would be left behind here once it's written.
  if (!site.tagline.includes('TODO')) {
    lines.push(await fitText(site.tagline, { ...style, size: 38 }, 220));
  }
  const height = lines.reduce((sum, line) => sum + line.height, GAP * (lines.length - 1));
  let top = Math.round((SHARE_HEIGHT - height) / 2);
  const text = lines.map((line) => {
    const layer = { input: line.input, left, top };
    top += line.height + GAP;
    return layer;
  });

  return sharp({
    create: { background, channels: 3, height: SHARE_HEIGHT, width: SHARE_WIDTH },
  }).composite([
    {
      input: await toPng(sharp(icon).resize(ICON_SIZE, ICON_SIZE)).toBuffer(),
      left: MARGIN,
      top: Math.round((SHARE_HEIGHT - ICON_SIZE) / 2),
    },
    ...text,
  ]);
};

// A share image that was designed for the site, at 1200 × 630 or a multiple of it.
const readShareImage = async (file: string) => {
  const { height, width } = await sharp(file).metadata();
  if (width < SHARE_WIDTH || width * SHARE_HEIGHT !== height * SHARE_WIDTH) {
    throw new CliError(
      `${SHARE_IMAGE} is ${width} × ${height}. It needs to be ${SHARE_WIDTH} × ${SHARE_HEIGHT}, or a multiple of it.`,
    );
  }
  return sharp(file).resize(SHARE_WIDTH, SHARE_HEIGHT).flatten({ background: '#ffffff' });
};

/** Stops unless a file is an icon that's big enough. `name` is what to call it. */
export const requireIcon = async (file: string, name: string) => {
  if (!existsSync(file)) {
    throw new CliError(`There's no ${name}. Save the app's icon there, at 1024 × 1024.`);
  }
  const { height, width } = await sharp(file)
    .metadata()
    .catch(() => {
      throw new CliError(`${name} isn't an image that this can read.`);
    });
  if (width !== height || width < MIN_ICON_SIZE) {
    throw new CliError(
      `${name} is ${width} × ${height}. It needs to be square, and at least ${MIN_ICON_SIZE} pixels wide.`,
    );
  }
};

/** Makes the site's icons in ./public. They're committed, so this only runs when one changes. */
export const makeIcons = async (root: string, site: Site) => {
  const icon = join(root, APP_ICON);
  await requireIcon(icon, APP_ICON);

  const output = (name: string) => join(root, 'public', name);
  mkdirSync(output(''), { recursive: true });
  const resize = (size: number) => toPng(sharp(icon).resize(size, size));

  // iOS draws see-through corners in black, so fill them in with the icon's own background.
  await toPng(
    sharp(icon)
      .resize(180, 180)
      .flatten({ background: await readBackground(icon) }),
  ).toFile(output('apple-touch-icon.png'));
  await resize(192).toFile(output('icon-192.png'));
  await resize(512).toFile(output('icon-512.png'));

  if (existsSync(join(root, FAVICON))) {
    copyFileSync(join(root, FAVICON), output('favicon.svg'));
  } else {
    const png = (await resize(96).toBuffer()).toString('base64');
    writeFileSync(
      output('favicon.svg'),
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><image width="96" height="96" href="data:image/png;base64,${png}"/></svg>\n`,
    );
  }
  const faviconSource = (size: number) =>
    existsSync(join(root, FAVICON))
      ? toPng(sharp(join(root, FAVICON), { density: 300 }).resize(size, size))
      : resize(size);
  writeFileSync(
    output('favicon.ico'),
    toIco(
      await Promise.all(
        [16, 32, 48].map(async (size) => ({ png: await faviconSource(size).toBuffer(), size })),
      ),
    ),
  );

  const shareImage = existsSync(join(root, SHARE_IMAGE))
    ? await readShareImage(join(root, SHARE_IMAGE))
    : await drawShareImage(icon, site);
  await toPng(shareImage).toFile(output('opengraph-image.png'));

  success('Made the icons and share image in ./public');
};

/** A stand-in for an app's icon, until there's a real one: its first letter on the brand colour. */
export const makePlaceholderIcon = async (file: string, name: string, accent: string) => {
  const SIZE = 1024;
  const letter = [...name][0]?.toUpperCase() ?? '';
  const text = await drawText(letter, { colour: '#ffffff', isBold: true, size: 560, width: SIZE });
  const square = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${SIZE}" height="${SIZE}"><rect width="${SIZE}" height="${SIZE}" rx="230" fill="${accent}"/></svg>`,
  );
  await toPng(sharp(square).composite([{ gravity: 'centre', input: text.input }])).toFile(file);
};

export const icons = async (root: string) => makeIcons(root, await loadSite(root));
