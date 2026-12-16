import type { MDXContent } from 'mdx/types';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import type { ComponentType } from 'react';

import { Container } from '../components/container.tsx';
import type { PageShellProps } from '../components/page-shell.tsx';
import { getContent, type Page } from '../content/index.ts';
import { isUnlisted, type Site } from '../site.ts';
import {
  HelpArticle,
  HelpStructuredData,
  HelpText,
  type PageLayoutProps,
  RelatedPages,
} from './help.tsx';
import { completeMetadata, pageMetadata } from './metadata.ts';

type MdxModule = { default: MDXContent };
type TsxModule = { default: ComponentType; metadata?: Metadata };

type RouteProps = { params: Promise<{ slug?: string[] }> };

export type ContentRouteOptions = {
  /** Loads a page. The `import()` has to be in the site, so the bundler can find its pages. */
  load: {
    mdx: (file: string) => Promise<unknown>;
    tsx: (file: string) => Promise<unknown>;
  };
  /** Wraps every MDX page, to give it the site's header and footer. */
  PageShell: ComponentType<PageShellProps>;
  site: Site;
  /** Replaces the layout of every help page. Defaults to `<HelpArticle>`. */
  HelpLayout?: ComponentType<PageLayoutProps>;
  /** Replaces the layout of every other MDX page, below its title. Defaults to `<ProseLayout>`. */
  PageLayout?: ComponentType<PageLayoutProps>;
};

/** The layout of an MDX page that isn't a help page: a column of text. */
export const ProseLayout = ({ children, page, site }: PageLayoutProps) => (
  <Container className="flex flex-col gap-10" width="article">
    {children}
    <RelatedPages content={getContent(site)} page={page} />
  </Container>
);

/**
 * The route that renders every page in ./content, for src/app/[[...slug]]/page.tsx.
 *
 * - An MDX page is wrapped in the site's `PageShell`, with its title from its front matter. Help
 *   pages get the help layout.
 * - A TSX page works like a Next.js `page.tsx`: a default export, and an optional `metadata`
 *   export. It's rendered as it is, so it wraps itself in `PageShell`.
 */
export const createContentRoute = ({
  HelpLayout = HelpArticle,
  load,
  PageLayout = ProseLayout,
  PageShell,
  site,
}: ContentRouteOptions) => {
  const findPage = async (params: RouteProps['params']): Promise<Page> => {
    const { slug = [] } = await params;
    return getContent(site).get(`/${slug.map(decodeURIComponent).join('/')}`) ?? notFound();
  };

  const loadTsx = async ({ file }: Page): Promise<TsxModule> => {
    const module = (await load.tsx(file)) as TsxModule;
    if (typeof module.default !== 'function') {
      throw new Error(`content/${file}.tsx needs a default export that's a React component.`);
    }
    return module;
  };

  const generateStaticParams = () => getContent(site).pages.map(({ slug }) => ({ slug }));

  const generateMetadata = async ({ params }: RouteProps): Promise<Metadata> => {
    const page = await findPage(params);
    const unlisted = isUnlisted(site, page.path);

    if (page.extension === 'mdx') {
      return { ...pageMetadata(site, page), ...(unlisted && { robots: { index: false } }) };
    }
    const { metadata = {} } = await loadTsx(page);
    return completeMetadata(site, metadata, { isUnlisted: unlisted, path: page.path });
  };

  // biome-ignore lint/correctness/noComponentHookFactories: A site calls this once, as its route loads.
  const ContentPage = async ({ params }: RouteProps) => {
    const page = await findPage(params);

    if (page.extension === 'tsx') {
      const { default: Page } = await loadTsx(page);
      return <Page />;
    }

    const { default: Text } = (await load.mdx(page.file)) as MdxModule;

    if (page.isHelp) {
      return (
        <PageShell width="site">
          <HelpStructuredData page={page} site={site} />
          <HelpLayout page={page} site={site}>
            <HelpText page={page} site={site}>
              <Text />
            </HelpText>
          </HelpLayout>
        </PageShell>
      );
    }

    return (
      <PageShell
        eyebrow={page.eyebrow}
        intro={page.updated && <p className="text-sm">Last updated {page.updated}</p>}
        title={page.title}
      >
        <PageLayout page={page} site={site}>
          <div className="app-prose">
            <Text />
          </div>
        </PageLayout>
      </PageShell>
    );
  };

  return { ContentPage, generateMetadata, generateStaticParams };
};
