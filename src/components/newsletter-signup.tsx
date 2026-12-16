import { Button } from './button.tsx';

export type NewsletterSignupProps = {
  appName: string;
  className?: string;
  signupUrl: string;
  /** Records which site people signed up on. */
  tag: string;
};

/**
 * The sign-up for the newsletter all our apps share. It's a plain HTML form on purpose: Buttondown
 * sometimes needs people to finish a CAPTCHA or fix their address on its own page, which sending it
 * with `fetch` would skip.
 */
export const NewsletterSignup = ({
  appName,
  className = '',
  signupUrl,
  tag,
}: NewsletterSignupProps) => (
  <form action={signupUrl} className={`flex flex-col gap-4 ${className}`} method="post">
    <label
      className="font-display text-2xl font-bold tracking-tight text-ink"
      htmlFor="newsletter-email"
    >
      App updates, every once in a while
    </label>
    <div className="flex flex-col gap-3 sm:flex-row">
      <input
        autoComplete="email"
        className="h-11 min-w-0 flex-1 rounded-control border-2 bg-page px-4 text-base text-ink placeholder:text-ink-muted"
        id="newsletter-email"
        name="email"
        placeholder="you@example.com"
        required
        type="email"
      />
      <input name="tag" type="hidden" value={tag} />
      <Button type="submit">Subscribe</Button>
    </div>
    <p>
      News about {appName} and our other apps. Unsubscribe any time, and we’ll never share your
      email.
    </p>
  </form>
);
