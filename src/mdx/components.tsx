/** How Markdown in an MDX page is drawn. Type and spacing are `.app-prose` in the stylesheet. */
import type { MDXComponents } from 'mdx/types';
import { Children, type ComponentProps, isValidElement, type ReactElement } from 'react';

import { SmartLink } from '../components/button.tsx';
import { CheckIcon } from '../components/icons.tsx';
import { OptimizedImage, ThemedImage } from '../components/images.tsx';
import { findDarkVersion, isRetina, readImageSize } from './image-size.ts';

const ProseLink = ({ href = '', ...props }: ComponentProps<'a'>) => (
  <SmartLink href={href} {...props} />
);

// A paragraph that's only a link to another page, like “[Apps and devices](/help/…)” under a short
// answer, is drawn as a link to read more, with an arrow.
const Paragraph = ({ children, ...props }: ComponentProps<'p'>) => {
  const parts = Children.toArray(children);
  const [only] = parts;

  if (parts.length === 1 && isValidElement<ComponentProps<'a'>>(only)) {
    const { children: label, href } = only.props;
    if (href?.startsWith('/')) {
      return (
        <p {...props}>
          <SmartLink className="font-medium text-link hover:underline" href={href}>
            {label} <span aria-hidden="true">→</span>
          </SmartLink>
        </p>
      );
    }
  }
  return <p {...props}>{children}</p>;
};

// A section heading with a “#” link to itself, so a section can be linked to, for example from a
// support email. The link shows on hover or keyboard focus. The “#” follows a no-break space, so
// it never wraps onto a line by itself.
const sectionHeading = (Tag: 'h2' | 'h3') =>
  function SectionHeading({ children, className = '', id, ...props }: ComponentProps<'h2'>) {
    // The footnotes' heading is only for screen readers.
    const isLinkable = id && !className.includes('sr-only');
    return (
      <Tag
        {...props}
        // Without this, screen readers would add “Link to this section” to the heading. No heading's
        // own id has a colon in it, so this can't be the same as one.
        aria-labelledby={isLinkable ? `${id}:text` : undefined}
        className={`group ${className}`}
        id={id}
      >
        {isLinkable ? <span id={`${id}:text`}>{children}</span> : children}
        {isLinkable && (
          <a
            aria-label="Link to this section"
            className="text-ink-muted opacity-0 group-hover:opacity-100 hover:text-link focus-visible:opacity-100"
            data-pagefind-ignore
            href={`#${id}`}
          >
            {' #'}
          </a>
        )}
      </Tag>
    );
  };

// Each image in ./public is drawn at its own size, and shrinks to fit.
const ProseImage = async ({ alt = '', src }: ComponentProps<'img'>) => {
  if (typeof src !== 'string' || !src.startsWith('/')) {
    // biome-ignore lint/performance/noImgElement: Next.js can't resize an image from another site.
    return <img alt={alt} src={src} />;
  }

  const scale = isRetina(src) ? 2 : 1;
  const points = (pixels: number) => Math.round(pixels / scale);
  const size = await readImageSize(src);
  const image = { alt, height: points(size.height), width: points(size.width) };

  // Animations are served as they are: resized copies of them come out bigger, not smaller.
  if (size.isAnimated) {
    return <OptimizedImage {...image} placeholder="empty" src={src} unoptimized />;
  }

  const dark = findDarkVersion(src);
  if (dark) {
    const darkSize = await readImageSize(dark);
    return (
      <ThemedImage
        {...image}
        dark={dark}
        darkHeight={points(darkSize.height)}
        darkWidth={points(darkSize.width)}
        light={src}
      />
    );
  }
  return <OptimizedImage {...image} src={src} />;
};

const isImage = (node: unknown): node is ReactElement<ComponentProps<'img'>> =>
  isValidElement<ComponentProps<'img'>>(node) && typeof node.props.src === 'string';

// A list item that starts with an image, like an icon from the app, shows it in place of a bullet.
const ListItem = ({ children, ...props }: ComponentProps<'li'>) => {
  const [first, ...rest] = Children.toArray(children);

  return isImage(first) ? (
    <li {...props} className="-ms-6 flex items-center gap-3">
      <span className="shrink-0">{first}</span>
      <span>{rest}</span>
    </li>
  ) : (
    <li {...props}>{children}</li>
  );
};

// In a comparison table, a cell that's only “✓” shows a check mark, and one that's only “—” is left
// blank. Screen readers hear “Included” or “Not included” instead.
const TableCell = ({ children, ...props }: ComponentProps<'td'>) =>
  children === '✓' || children === '—' ? (
    <td {...props} className="check-cell">
      {children === '✓' && <CheckIcon className="size-5 text-link" />}
      <span className="sr-only">{children === '✓' ? 'Included' : 'Not included'}</span>
    </td>
  ) : (
    <td {...props}>{children}</td>
  );

// The box in a task list, like `- [x] Done`. Nobody can tick it, so it isn't drawn as a form field.
const TaskBox = ({ checked }: ComponentProps<'input'>) => (
  <>
    <span className="sr-only">{checked ? 'Done:' : 'To do:'}</span>
    <span
      aria-hidden="true"
      className="me-1.5 inline-flex size-4 items-center justify-center rounded-xs border-2 border-ink-muted align-[-0.125em]"
    >
      {checked && <CheckIcon />}
    </span>
  </>
);

/** For src/mdx-components.tsx. A site can replace any of these. */
export const mdxComponents: MDXComponents = {
  a: ProseLink,
  h2: sectionHeading('h2'),
  h3: sectionHeading('h3'),
  img: ProseImage,
  // The only fields Markdown makes are in task lists.
  input: TaskBox,
  li: ListItem,
  p: Paragraph,
  // A wide table scrolls sideways on small screens, instead of the whole page.
  table: (props) => (
    <div className="table-scroll">
      <table {...props} />
    </div>
  ),
  td: TableCell,
};
