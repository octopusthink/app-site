import matter from 'gray-matter';
import type { Root } from 'mdast';
import type {} from 'mdast-util-to-hast';

import { headingsOf, removeOtherPhases } from '../content/markdown.ts';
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
 * - Empties pages that aren't published, or aren't in the site's phase. The route doesn't show them,
 *   but the bundler reads every page in ./content, and would put the components they import in the
 *   site's JavaScript.
 * - Takes out text that's for other phases, so that it can't change the ids of other headings.
 */
export default function remarkAppSite({ drafts, site }: PluginOptions) {
  return (tree: Root, file: { toString(): string }) => {
    const { phases, published } = matter(String(file), {}).data;
    const isOtherPhase = Array.isArray(phases) && !phases.includes(site.phase);
    if (isOtherPhase || (!drafts && published === false)) {
      tree.children = [];
      return;
    }
    removeOtherPhases(tree, site.phase);
    for (const { id, node } of headingsOf(tree, site)) {
      node.data = { ...node.data, hProperties: { ...node.data?.hProperties, id } };
    }
  };
}
