/**
 * What builds the site: the route for its pages, the help pages, metadata, and the files for
 * machines. These read ./content, so they only work in server components and routes.
 */
export {
  Content,
  getContent,
  type MdxPage,
  type Page,
  type TsxPage,
} from '../content/index.ts';
export {
  createLlmsFull,
  createLlmsIndex,
  createManifest,
  createRobots,
  createSitemap,
} from './files.ts';
export {
  Breadcrumbs,
  FeedbackCallout,
  HelpArticle,
  HelpHome,
  HelpNavigation,
  LastUpdated,
  OnThisPage,
  type PageLayoutProps,
  RelatedPages,
} from './help.tsx';
export { pageMetadata, rootMetadata } from './metadata.ts';
export { type ContentRouteOptions, createContentRoute, ProseLayout } from './route.tsx';
