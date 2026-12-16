import { mdxComponents } from "@octopusthink/app-site/mdx";
import type { MDXComponents } from "mdx/types";

// How Markdown in MDX pages is drawn. Next.js needs this file to be here. Add a
// component below to replace one of the shared ones, or to use it in pages
// without importing it.
export const useMDXComponents = (components: MDXComponents): MDXComponents => ({
  ...mdxComponents,
  ...components,
});
