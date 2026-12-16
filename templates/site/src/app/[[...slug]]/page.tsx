import { createContentRoute } from "@octopusthink/app-site/server";

import { PageShell } from "@/components/page-shell";
import { site } from "@/lib/site";

// Renders every page in ./content. A file's path is its URL.
const route = createContentRoute({
  load: {
    mdx: (file) => import(`@content/${file}.mdx`),
    tsx: (file) => import(`@content/${file}.tsx`),
  },
  PageShell,
  site,
});

// Every other URL is a 404.
export const dynamicParams = false;

export const { generateMetadata, generateStaticParams } = route;

export default route.ContentPage;
