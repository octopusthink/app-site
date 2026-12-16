/**
 * Reads a page's MDX as Markdown, for everything that needs its text rather than its HTML: the
 * description, the "On this page" list, llms.txt, and the link checker.
 */
import GithubSlugger from 'github-slugger';
import type { Heading, Nodes, Parents, PhrasingContent, Root } from 'mdast';
import type { MdxJsxFlowElement, MdxJsxTextElement } from 'mdast-util-mdx';
import { toString as joinText } from 'mdast-util-to-string';
import remarkGfm from 'remark-gfm';
import remarkMdx from 'remark-mdx';
import remarkParse from 'remark-parse';
import remarkStringify from 'remark-stringify';
import { unified } from 'unified';
import { visit } from 'unist-util-visit';

import { isSitePhase, SITE_PHASES, type SitePhase } from '../phase.ts';
import type { Site } from '../site.ts';

const parser = unified().use(remarkParse).use(remarkGfm).use(remarkMdx);
const stringifier = unified()
  .use(remarkStringify, { bullet: '-', emphasis: '_', rule: '-' })
  // Padding cells to line up columns only makes the file bigger.
  .use(remarkGfm, { tablePipeAlign: false });

/** Parses a page's MDX (without its front matter). Throws if it isn't valid MDX. */
export const parseMdx = (source: string): Root => parser.parse(source);

/** Something that's wrong with a page, and where, in the same shape as a mistake in its MDX. */
const problemAt = (node: Nodes, reason: string) =>
  Object.assign(new Error(reason), { place: node.position?.start, reason });

// The phases an `<InPhase>` is for. They have to be written out, because this can't run code.
const phasesOf = (node: MdxJsxFlowElement | MdxJsxTextElement): SitePhase[] => {
  const value = node.attributes.find(
    (attribute) => attribute.type === 'mdxJsxAttribute' && attribute.name === 'phase',
  )?.value;
  const expression = typeof value === 'string' ? JSON.stringify(value) : (value?.value ?? '');
  const isWrittenOut = /^\s*\[?(\s*(["'])[^"']*\2\s*,?)+\s*\]?\s*$/.test(expression);
  const phases = isWrittenOut
    ? [...expression.matchAll(/(["'])([^"']*)\1/g)].map(([, , phase]) => phase)
    : [];
  if (phases.length === 0 || !phases.every(isSitePhase)) {
    throw problemAt(
      node,
      `<InPhase> needs a \`phase\`, like phase="beta" or phase={["launched", "normal"]}. The phases are ${SITE_PHASES.join(', ')}.`,
    );
  }
  return phases;
};

/**
 * Takes out every `<InPhase>` that's for another phase, in place. It's gone before anything else
 * reads the page, so its text isn't in search, llms.txt or the description, and its links aren't
 * checked. Throws if it can't tell which phase one is for.
 */
export const removeOtherPhases = (parent: Parents, phase: SitePhase) => {
  parent.children = parent.children.filter((node) => {
    if (
      (node.type === 'mdxJsxFlowElement' || node.type === 'mdxJsxTextElement') &&
      node.name === 'InPhase' &&
      !phasesOf(node).includes(phase)
    ) {
      return false;
    }
    if ('children' in node) {
      removeOtherPhases(node, phase);
    }
    return true;
  }) as typeof parent.children;
};

// The value of an expression like `site.beta.label`, if it's text or a number.
const siteValue = (site: Site, expression: string): string | undefined => {
  const keys = /^\s*site((?:\.\w+)+)\s*$/.exec(expression)?.[1]?.slice(1).split('.');
  const value = keys?.reduce<unknown>(
    (object, key) =>
      object !== null && typeof object === 'object'
        ? (object as Record<string, unknown>)[key]
        : undefined,
    site,
  );
  return typeof value === 'string' || typeof value === 'number' ? String(value) : undefined;
};

// What an expression in the page's text comes out as, where that can be known without running it:
// a setting from the site's configuration, or a plain string like `{" "}`.
const expressionText = (site: Site, expression: string): string =>
  siteValue(site, expression) ?? /^\s*(["'`])([^"'`$\\]*)\1\s*$/.exec(expression)?.[2] ?? '';

/**
 * Turns a page into plain Markdown, in place: imports and exports go, components are replaced by
 * what's inside them, and `{site.name}` by its value.
 */
export const simplifyMdx = (tree: Root, site: Site): Root => {
  const simplify = (parent: Parents) => {
    parent.children = parent.children.flatMap((node): Nodes[] => {
      if ('children' in node) {
        simplify(node as Parents);
      }
      switch (node.type) {
        case 'mdxjsEsm':
          return [];
        case 'mdxFlowExpression':
        case 'mdxTextExpression': {
          const value = expressionText(site, node.value);
          if (!value) {
            return [];
          }
          return node.type === 'mdxTextExpression'
            ? [{ type: 'text', value }]
            : [{ children: [{ type: 'text', value }], type: 'paragraph' }];
        }
        case 'mdxJsxFlowElement':
          return node.children as Nodes[];
        case 'mdxJsxTextElement':
          return node.name === 'br' ? [{ type: 'break' }] : (node.children as Nodes[]);
        default:
          return [node as Nodes];
      }
    }) as typeof parent.children;
  };

  simplify(tree);
  tidySpaces(tree);
  return tree;
};

const isBlank = (node: Nodes | undefined) => node?.type === 'text' && node.value.trim() === '';

// Taking MDX out of a paragraph can leave spaces at its ends, or nothing but spaces.
const tidySpaces = (parent: Parents) => {
  for (const node of parent.children) {
    if (node.type === 'paragraph' || node.type === 'heading') {
      // Join up text that had MDX between it.
      node.children = node.children.reduce<PhrasingContent[]>((children, child) => {
        const last = children.at(-1);
        if (last?.type === 'text' && child.type === 'text') {
          last.value += child.value;
        } else {
          children.push(child);
        }
        return children;
      }, []);
      for (const [index, child] of node.children.entries()) {
        if (child.type === 'text') {
          child.value = child.value.replace(/[ \t]*\n[ \t]*/g, '\n');
          if (node.children[index - 1]?.type === 'break') {
            child.value = child.value.trimStart();
          }
        }
      }
      node.children = node.children.filter((child) => child.type !== 'text' || child.value !== '');
      while (node.children.at(-1)?.type === 'break') {
        node.children.pop();
      }
      const [first] = node.children;
      if (first?.type === 'text') {
        first.value = first.value.trimStart();
      }
      const last = node.children.at(-1);
      if (last?.type === 'text') {
        last.value = last.value.trimEnd();
      }
    } else if ('children' in node) {
      tidySpaces(node);
    }
  }
  parent.children = parent.children.filter(
    (node) => node.type !== 'paragraph' || node.children.some((child) => !isBlank(child)),
  ) as typeof parent.children;
};

// The text in some Markdown, with a space where there's a line break.
const textOf = (nodes: Nodes[]): string => {
  const copy = { children: structuredClone(nodes), type: 'root' } as Root;
  visit(copy, 'break', (_, index, parent) => {
    parent?.children.splice(index as number, 1, { type: 'text', value: ' ' });
  });
  return joinText(copy).replace(/\s+/g, ' ').trim();
};

export type PageHeading = { depth: Heading['depth']; id: string; text: string };

const headingText = (heading: Heading, site: Site): string => {
  const copy: Root = {
    children: [{ children: structuredClone(heading.children), type: 'paragraph' }],
    type: 'root',
  };
  return textOf(simplifyMdx(copy, site).children);
};

/**
 * Every heading on a page, with its id. The MDX plugin uses this to set the ids too, so a link
 * made from this list always matches the page.
 */
export const headingsOf = (tree: Root, site: Site): (PageHeading & { node: Heading })[] => {
  const slugger = new GithubSlugger();
  const headings: (PageHeading & { node: Heading })[] = [];
  visit(tree, 'heading', (node) => {
    const text = headingText(node, site);
    headings.push({ depth: node.depth, id: slugger.slug(text), node, text });
  });
  return headings;
};

const MAX_EXCERPT_LENGTH = 160;

const withoutFootnotes = (nodes: PhrasingContent[]) =>
  nodes.filter((node) => node.type !== 'footnoteReference' && node.type !== 'image');

/**
 * The start of a simplified page's first paragraph, cut to about 160 characters at a word break: a
 * description for search results and link previews. Lists, quotes and tables don't count.
 */
export const excerptOf = (tree: Root): string | null => {
  for (const node of tree.children) {
    if (node.type !== 'paragraph') {
      continue;
    }
    const text = textOf(withoutFootnotes(node.children));
    if (!text) {
      continue;
    }
    if (text.length <= MAX_EXCERPT_LENGTH) {
      return text;
    }
    const cut = text.slice(0, MAX_EXCERPT_LENGTH - 1);
    return `${cut.slice(0, cut.lastIndexOf(' ')).replace(/[,;:.]$/, '')}…`;
  }
  return null;
};

/**
 * A simplified page as Markdown that stands on its own, away from the site: links and images get
 * full URLs, and headings move down a level, since it's shown under a heading with its title.
 */
export const toPortableMarkdown = (tree: Root, site: Site): string => {
  const copy = structuredClone(tree);
  visit(copy, (node) => {
    if ((node.type === 'link' || node.type === 'image' || node.type === 'definition') && node.url) {
      node.url = node.url.startsWith('/') ? `${site.url}${node.url}` : node.url;
    }
    if (node.type === 'heading') {
      node.depth = Math.min(node.depth + 1, 6) as Heading['depth'];
    }
  });
  return stringifier.stringify(copy).trim();
};

/** Whether a page uses components or HTML, rather than only Markdown. */
export const hasComponents = (tree: Root): boolean => {
  let found = false;
  visit(tree, (node) => {
    found ||= node.type === 'mdxJsxFlowElement' || node.type === 'mdxJsxTextElement';
  });
  return found;
};

export type PageLink = { line: number | null; url: string };

/** Every link on a page: Markdown links, and components with a plain `href="…"`. */
export const linksOf = (tree: Root): PageLink[] => {
  const links: PageLink[] = [];
  visit(tree, (node) => {
    const line = node.position?.start.line ?? null;
    if (node.type === 'link' || node.type === 'definition') {
      links.push({ line, url: node.url });
    }
    if (node.type === 'mdxJsxFlowElement' || node.type === 'mdxJsxTextElement') {
      for (const attribute of node.attributes) {
        if (
          attribute.type === 'mdxJsxAttribute' &&
          attribute.name === 'href' &&
          typeof attribute.value === 'string'
        ) {
          links.push({ line, url: attribute.value });
        }
      }
    }
  });
  return links;
};

/** The source of every Markdown image on a page. */
export const imagesOf = (tree: Root): PageLink[] => {
  const images: PageLink[] = [];
  visit(tree, 'image', (node) => {
    images.push({ line: node.position?.start.line ?? null, url: node.url });
  });
  return images;
};
