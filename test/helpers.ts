import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { defineSite, type SiteOptions } from '../src/site.ts';

export const options: SiteOptions = {
  app: { appStoreUrl: 'https://apps.apple.com/app/id123', platforms: ['iOS'] },
  beta: { joinUrl: 'https://testflight.apple.com/join/ABC' },
  description: 'Tells you when the light is good.',
  email: 'hi@sundial.example',
  name: 'Sundial',
  phase: 'normal',
  tagline: 'Know when the light is good',
  url: 'https://sundial.example',
};

export const site = defineSite(options);

/** Makes a temporary folder with these files in it. */
export const makeFolder = (files: Record<string, string>): string => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'app-site-')));
  for (const [name, content] of Object.entries(files)) {
    mkdirSync(dirname(join(root, name)), { recursive: true });
    writeFileSync(join(root, name), content);
  }
  return root;
};

/** An MDX page, with a title unless the front matter gives one. */
export const mdx = (frontMatter = '', body = 'Some text.') =>
  `---\n${frontMatter.includes('title:') ? '' : 'title: A page\n'}${frontMatter}\n---\n\n${body}\n`;
