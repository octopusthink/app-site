import { execFileSync } from 'node:child_process';
import { renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { type MdxPage, readContent } from '../src/content/index.ts';
import {
  excerptOf,
  headingsOf,
  parseMdx,
  simplifyMdx,
  toPortableMarkdown,
} from '../src/content/markdown.ts';
import remarkAppSite from '../src/mdx/plugin.ts';
import { defineSite } from '../src/site.ts';
import { makeFolder, mdx, options, site } from './helpers.ts';

const read = (files: Record<string, string>, drafts = false) =>
  readContent(site, { drafts, root: makeFolder(files) });

const errorsIn = (files: Record<string, string>) =>
  read(files)
    .issues.filter(({ severity }) => severity === 'error')
    .map(({ file, message }) => `${file} ${message}`);

describe('URLs', () => {
  it('come from file paths', () => {
    const { content, issues } = read({
      'content/404.tsx': '',
      'content/_components/card.tsx': '',
      'content/help/index.tsx': '',
      'content/help/tags.mdx': mdx(),
      'content/index.tsx': '',
      'content/legal/terms.mdx': mdx(),
      'content/notes.txt': '',
    });
    expect(issues).toEqual([]);
    expect(content.pages.map(({ path }) => path)).toEqual([
      '/',
      '/help',
      '/help/tags',
      '/legal/terms',
    ]);
  });

  it('can’t be the same for two pages, or a page and a route', () => {
    expect(
      errorsIn({
        'content/press.mdx': mdx(),
        'content/press.tsx': '',
        'content/stats.tsx': '',
        'src/app/stats/page.tsx': '',
      }),
    ).toEqual([
      expect.stringMatching(/^content\/press\.tsx has the same URL as content\/press\.mdx/),
      expect.stringMatching(/^content\/stats\.tsx has the same URL as src\/app\/stats\/page\.tsx/),
    ]);
  });
});

describe('front matter', () => {
  it('is checked', () => {
    const { issues } = read({
      'content/a.mdx': '---\ndescription: No title\n---\n\nText.',
      'content/b.mdx': mdx('order: first'),
      'content/c.mdx': mdx('keyword: typo'),
      'content/d.mdx': mdx('parent: help/a'),
      'content/e.mdx': mdx('related: [nowhere]'),
      'content/f.mdx': mdx('phases: []'),
    });
    expect(issues.map(({ message, severity }) => `${severity}: ${message}`)).toEqual([
      'error: needs a `title` in its front matter.',
      "error: has `order` front matter that isn't a number.",
      'warning: has unknown front matter: `keyword`.',
      'error: has an empty list of `phases`, so it would never be on the site. Name some, or take `phases` out to have it in all of them.',
      'error: has a `parent`, which only pages in content/help can have.',
      "error: has /nowhere in its `related` pages, but there's no page there.",
    ]);
  });

  it('turns a date into words, and leaves other text alone', () => {
    const { content } = read({
      'content/a.mdx': mdx('updated: 2026-12-15'),
      'content/b.mdx': mdx('updated: Last week'),
    });
    expect(content.mdx('/a').updated).toBe('15 December 2026');
    expect(content.mdx('/b').updated).toBe('Last week');
  });

  it('hides pages that aren’t published, except in development', () => {
    const files = { 'content/draft.mdx': mdx('published: false') };
    expect(read(files).content.get('/draft')).toBeUndefined();
    expect(read(files, true).content.get('/draft')).toBeDefined();
  });
});

it('says which line of the file isn’t valid MDX', () => {
  const [issue] = read({
    'content/a.mdx': '---\ntitle: A\n---\n\nFine.\n\nBroken <br> here.\n',
  }).issues;
  expect(issue).toMatchObject({ file: 'content/a.mdx', line: 7 });
  expect(issue?.message).toMatch(/isn't valid MDX/);
});

describe('the help pages', () => {
  const help = {
    'content/help/airpods.mdx': mdx('title: AirPods\nparent: /help/using\norder: 20'),
    'content/help/billing/index.mdx': mdx('title: Billing\norder: 2'),
    'content/help/billing/refunds.mdx': mdx('title: Refunds'),
    'content/help/secret.mdx': mdx('title: Secret\nparent: help/using\nhidden: true'),
    'content/help/shortcuts.mdx': mdx('title: Shortcuts\nparent: help/using\norder: 10'),
    'content/help/using.mdx': mdx('title: Using it\norder: 1'),
  };

  it('are listed under their parent, or the page for their folder, in order', () => {
    const { content, issues } = read(help);
    expect(issues).toEqual([]);
    expect(
      content.helpSections.map((section) => [
        section.title,
        content.childrenOf(section).map(({ title }) => title),
      ]),
    ).toEqual([
      ['Using it', ['Shortcuts', 'AirPods']],
      ['Billing', ['Refunds']],
    ]);
    expect(content.ancestorsOf(content.mdx('/help/airpods')).map(({ path }) => path)).toEqual([
      '/help/using',
    ]);
  });

  it('can’t be listed under a page that isn’t there, or under themselves', () => {
    expect(
      errorsIn({
        'content/help/a.mdx': mdx('parent: help/b'),
        'content/help/b.mdx': mdx('parent: help/a'),
        'content/help/c.mdx': mdx('parent: help/a'),
        'content/help/d.mdx': mdx('parent: help/typo'),
      }),
    ).toEqual([
      "content/help/d.mdx has the parent /help/typo, but there's no help page there.",
      'content/help/a.mdx has a `parent` that leads back to itself.',
    ]);
  });

  it('become sections if their parent isn’t published', () => {
    const { content, issues } = read({
      'content/help/a.mdx': mdx('published: false'),
      'content/help/b.mdx': mdx('parent: help/a'),
    });
    expect(issues).toEqual([]);
    expect(content.helpSections.map(({ path }) => path)).toEqual(['/help/b']);
  });
});

describe('the text of a page', () => {
  const simplify = (source: string) => simplifyMdx(parseMdx(source), site);

  it('has the site’s details filled in, and no MDX', () => {
    const source = `import { site } from "@/lib/site";

<Callout tone="info">
  Email **us** at {site.email}{" "}or [read more](/help/more).
</Callout>

{/* A comment */}

## About {site.name}

![A picture](/images/a.png)`;
    expect(
      toPortableMarkdown(simplify(source), site),
    ).toBe(`Email **us** at hi\\@sundial.example or [read more](https://sundial.example/help/more).

### About Sundial

![A picture](https://sundial.example/images/a.png)`);
  });

  it('gives its headings ids, with a number for one that’s repeated', () => {
    const headings = headingsOf(
      parseMdx('## What’s new in {site.name}?\n\n### Fixes\n\n### Fixes'),
      site,
    );
    expect(headings.map(({ id }) => id)).toEqual(['whats-new-in-sundial', 'fixes', 'fixes-1']);
  });

  it('keeps its words apart, and has no stray spaces, where there was MDX', () => {
    const tree = simplify(
      '{" "}Hello<br />there{" "}\n\n{" "}\n\nText {unknown}\n\n## One<br />Two',
    );
    expect(excerptOf(tree)).toBe('Hello there');
    expect(toPortableMarkdown(tree, site)).toBe('Hello\\\nthere\n\nText\n\n### One Two');
    expect(headingsOf(parseMdx('## One<br />Two'), site)[0]).toMatchObject({
      id: 'one-two',
      text: 'One Two',
    });
  });

  it('keeps its blocks apart when there’s a line break between them', () => {
    const tree = simplify('Hello.\n\n<br />\n\n- a\n- b\n\nOctopus<br />\nLondon<br />');
    expect(toPortableMarkdown(tree, site)).toBe('Hello.\n\n- a\n- b\n\nOctopus\\\nLondon');
  });

  it('starts with its description: the first paragraph of prose', () => {
    expect(
      excerptOf(
        simplify(
          '## Hi\n\n- A list\n\n![Image](/a.png)\n\nThe _first_ [link](/x).[^1]\n\n[^1]: Note',
        ),
      ),
    ).toBe('The first link.');
    const long = excerptOf(simplify('word '.repeat(60))) as string;
    expect(long.length).toBeLessThanOrEqual(160);
    expect(long).toMatch(/word…$/);
  });
});

it('leaves unlisted help pages out of the navigation and search, unless all of /help is', () => {
  const files = {
    'content/help/a.mdx': mdx('title: A'),
    'content/help/b.mdx': mdx('title: B'),
    'content/help/c.mdx': mdx('title: C\nparent: help/a\nhidden: true'),
  };
  const visible = (unlisted: string[]) => {
    const { content } = readContent(defineSite({ ...options, unlisted }), {
      root: makeFolder(files),
    });
    return {
      navigation: content.helpSections.map(({ title }) => title),
      search: content.pages.filter((page) => content.isSearchable(page)).map(({ path }) => path),
    };
  };
  // A hidden page under another doesn't stop that one from being an answer.
  expect(visible([])).toEqual({ navigation: ['A', 'B'], search: ['/help/a', '/help/b'] });
  expect(visible(['/help/b'])).toEqual({ navigation: ['A'], search: ['/help/a'] });
  expect(visible(['/help', '/help/b'])).toEqual({ navigation: ['A'], search: ['/help/a'] });
  expect(visible(['/help'])).toEqual({ navigation: ['A', 'B'], search: ['/help/a', '/help/b'] });
});

describe('the MDX plugin', () => {
  const compile = (source: string, drafts: boolean) => {
    const tree = parseMdx(source.replace(/^---[\s\S]*?---/, ''));
    remarkAppSite({ drafts, site })(tree, source);
    return tree.children.length;
  };

  it('keeps a draft’s components out of the site, except in development', () => {
    const draft = mdx(
      'published: false # Soon',
      'import { Secret } from "./secret";\n\n<Secret />',
    );
    expect(compile(draft, false)).toBe(0);
    expect(compile(draft, true)).toBeGreaterThan(0);
    expect(compile(mdx(), false)).toBeGreaterThan(0);
  });
});

describe('phases', () => {
  const launched = defineSite({ ...options, phase: 'launched' });
  const readIn = (files: Record<string, string>, inSite = launched) =>
    readContent(inSite, { root: makeFolder(files) });
  const variants = `<InPhase phase="beta" site={site}>
## How do I get it?

On [TestFlight](/testflight).
</InPhase>

<InPhase phase={['launched', "normal"]} site={site}>
## How do I get it?

On the App Store.
</InPhase>`;

  it('decide which pages there are', () => {
    const files = {
      'content/help/buying.mdx': mdx('phases: [launched, normal]'),
      'content/help/joining.mdx': mdx('phases: [beta]\nrelated: [help/buying]'),
      'content/help/tags.mdx': mdx('related: [help/buying, help/joining]'),
    };
    const { content, issues } = readIn(files);
    expect(issues).toEqual([]);
    expect(content.pages.map(({ path }) => path)).toEqual(['/help/buying', '/help/tags']);
    expect(content.mdx('/help/tags').related).toEqual(['/help/buying']);
  });

  it('decide which text a page has, for search, llms.txt and heading ids', () => {
    const page = readIn({ 'content/help/a.mdx': mdx('', variants) }).content.mdx('/help/a');
    expect(page.headings.map(({ id }) => id)).toEqual(['how-do-i-get-it']);
    expect(page.description).toBe('On the App Store.');
    expect(toPortableMarkdown(page.tree, launched)).not.toContain('TestFlight');
  });

  it('take the same text, and whole pages, out of what’s bundled', () => {
    const bundle = (source: string) => {
      const tree = parseMdx(source.split('---\n')[2] as string);
      remarkAppSite({ drafts: true, site: launched })(tree, source);
      return JSON.stringify(tree);
    };
    expect(bundle(mdx('', variants))).not.toContain('testflight');
    expect(bundle(mdx('', variants))).toContain('"id":"how-do-i-get-it"');
    expect(bundle(mdx('phases: [beta]'))).not.toContain('Some text');
  });

  it.each(['phase="lunched"', 'phase={phases}', 'phase={[]}', ''])(
    'have to be written out, and exist: <InPhase %s>',
    (attribute) => {
      const { issues } = readIn({
        'content/a.mdx': mdx('', `<InPhase ${attribute}>\nText.\n</InPhase>`),
      });
      expect(issues).toMatchObject([
        { line: 6, message: expect.stringContaining('<InPhase> needs a `phase`') },
      ]);
    },
  );

  it('have to exist in front matter', () => {
    const { issues } = readIn({ 'content/a.mdx': mdx('phases: [lunched]') });
    expect(issues).toMatchObject([{ message: expect.stringContaining('"lunched"') }]);
  });
});

describe('page dates', () => {
  it('skip commits that don’t count, and follow a file that moved', () => {
    const root = makeFolder({ 'old.mdx': 'One\nTwo\nThree\n' });
    const commit = (date: string) => {
      const env = { ...process.env, GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date };
      const identity = ['-c', 'user.name=T', '-c', 'user.email=t@example.com'];
      execFileSync('git', ['add', '-A'], { cwd: root });
      execFileSync('git', [...identity, 'commit', '-qm', 'x'], { cwd: root, env });
      return execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
    };
    execFileSync('git', ['init', '-q'], { cwd: root });
    commit('2026-01-01T00:00:00Z');
    renameSync(join(root, 'old.mdx'), join(root, 'new.mdx'));
    commit('2026-02-01T00:00:00Z');
    writeFileSync(join(root, 'new.mdx'), 'One\nTwo\nThree!\n');
    writeFileSync(
      join(root, '.git-blame-ignore-revs'),
      `# Moved\n${commit('2026-03-01T00:00:00Z')}\n`,
    );

    const script = `import { pageDates } from '${join(process.cwd(), 'src/content/dates.ts')}';
      console.log(JSON.stringify(pageDates('new.mdx')));`;
    const output = execFileSync(
      process.execPath,
      ['--no-warnings', '--input-type=module', '-e', script],
      {
        cwd: root,
        encoding: 'utf8',
      },
    );
    expect(JSON.parse(output)).toEqual({
      firstCommitted: expect.stringMatching(/^2026-01-01/),
      lastCommitted: expect.stringMatching(/^2026-02-01/),
    });
  });
});

it('describes a page by its description, or else its text', () => {
  const { content } = read({
    'content/a.mdx': mdx('description: Written.'),
    'content/b.mdx': mdx('', 'From {site.name}.'),
  });
  const description = (path: string) => (content.get(path) as MdxPage).description;
  expect(description('/a')).toBe('Written.');
  expect(description('/b')).toBe('From Sundial.');
});
