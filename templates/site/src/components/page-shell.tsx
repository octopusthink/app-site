import {
  type PageShellProps,
  PageShell as SharedPageShell,
} from "@octopusthink/app-site/components";

import { site } from "@/lib/site";
import { Logo } from "./logo";

/**
 * The header and footer around every page, including the help pages. To give
 * the site its own, replace <SharedPageShell> with your own markup and keep the
 * props.
 */
export const PageShell = (props: PageShellProps) => (
  <SharedPageShell {...props} logo={<Logo />} site={site} />
);
