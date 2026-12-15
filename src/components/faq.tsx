import type { ReactNode } from 'react';

import { Container } from './container.tsx';

export type FaqItem = { answer: ReactNode; question: string };

/** Questions and answers, in two columns on wide screens. */
export const Faq = ({
  items,
  title = 'Questions?',
}: {
  items: readonly FaqItem[];
  title?: ReactNode;
}) => (
  <section className="py-16 sm:py-24">
    <Container>
      <h2 className="font-display text-3xl font-bold tracking-tight">{title}</h2>
      {/* Columns rather than a grid, so a long answer doesn't leave a gap under a short one. */}
      <dl className="mt-6 gap-x-16 md:columns-2">
        {items.map(({ answer, question }) => (
          <div className="flex break-inside-avoid flex-col gap-2 py-5" key={question}>
            <dt className="font-display text-xl font-semibold">{question}</dt>
            <dd className="leading-relaxed text-ink-muted">{answer}</dd>
          </div>
        ))}
      </dl>
    </Container>
  </section>
);
