import type { ReactNode } from 'react';

// The widths live here rather than in `className` overrides: two conflicting Tailwind classes on
// one element resolve by their order in the stylesheet, not the order they're written in.
const widths = {
  article: 'max-w-article',
  site: 'max-w-site',
} as const;

export type ContainerProps = {
  children?: ReactNode;
  className?: string;
  id?: string;
  /** `article` for prose, and `site` for everything else. */
  width?: keyof typeof widths;
};

/** Centres its content, with space at the sides on small screens. */
export const Container = ({ children, className = '', id, width = 'site' }: ContainerProps) => (
  <div className={`mx-auto w-full px-5 sm:px-8 ${widths[width]} ${className}`} id={id}>
    {children}
  </div>
);
