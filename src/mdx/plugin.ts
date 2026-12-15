import matter from 'gray-matter';
import type { Root } from 'mdast';
import type {} from 'mdast-util-to-hast';

import { headingsOf } from '../content/markdown.ts';
import type { Site } from '../site.ts';

export type PluginOptions = {
  /** Whether pages that aren't published are part of the site. */
  drafts: boolean;
  site: Site;
};

/**
 * The remark plugin that `withAppSite()` adds to the site's MDX setup.
 *
 * - Gives each heading an id made from its text, so people can link to a section of a page.
 * - Empties pages that aren't published. The route doesn't show them, but the bundler reads every
 *   page in ./content, and would put the components a draft imports in the site's JavaScript.
 */
export default function remarkAppSite({ drafts, site }: PluginOptions) {
  return (tree: Root, file: { toString(): string }) => {
    if (!drafts && matter(String(file), {}).data.published === false) {
      tree.children = [];
      return;
    }
    for (const { id, node } of headingsOf(tree, site)) {
      node.data = { ...node.data, hProperties: { ...node.data?.hProperties, id } };
    }
  };
}
