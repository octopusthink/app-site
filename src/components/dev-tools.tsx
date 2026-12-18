'use client';

import { useCallback, useEffect, useId, useState } from 'react';

import { DEV_TOOLS_PATH, type DevToolsRequest, type DevToolsState } from '../dev-tools/api.ts';
import type { SitePhase } from '../phase.ts';

const PHASES: Record<SitePhase, { hint: string; label: string }> = {
  beta: { hint: 'Not on the App Store yet', label: 'Beta' },
  'pre-order': { hint: 'Can be ordered before it’s out', label: 'Pre-order' },
  launched: { hint: 'Out, with an initial offer', label: 'Launched' },
  normal: { hint: 'The initial offer is over', label: 'Normal' },
};

// Remembers that the panel was open, so it stays open when the page reloads in another phase.
const OPEN_KEY = 'app-site-dev-tools-open';

const readState = async (): Promise<DevToolsState> => {
  const response = await fetch(DEV_TOOLS_PATH, { cache: 'no-store' });
  if (!response.ok) {
    throw new Error(`The dev server answered ${response.status}.`);
  }
  return response.json();
};

const wait = (milliseconds: number) => new Promise((resolve) => setTimeout(resolve, milliseconds));

// Waits for the dev server to come back after a restart, then reloads the page.
const reloadAfterRestart = async (session: string) => {
  const giveUp = Date.now() + 120_000;
  while (Date.now() < giveUp) {
    await wait(500);
    try {
      if ((await readState()).session !== session) {
        window.location.reload();
        return;
      }
    } catch {
      // It's still restarting.
    }
  }
  throw new Error(
    'The dev server hasn’t restarted. Look for an error where `next dev` is running.',
  );
};

type Status = { error: string } | { restarting: SitePhase } | null;

const Panel = () => {
  const [isOpen, setIsOpen] = useState(false);
  const [state, setState] = useState<DevToolsState | null>(null);
  const [status, setStatus] = useState<Status>(null);
  const panelId = useId();
  const headingId = useId();

  const open = useCallback((value: boolean) => {
    setIsOpen(value);
    sessionStorage.setItem(OPEN_KEY, String(value));
  }, []);

  useEffect(() => {
    setIsOpen(sessionStorage.getItem(OPEN_KEY) === 'true');
  }, []);

  useEffect(() => {
    if (!isOpen) {
      return;
    }
    readState().then(setState, () =>
      setStatus({
        error:
          'Couldn’t reach the dev server. The dev tools need `withAppSite()` in next.config.ts.',
      }),
    );
    const close = (event: KeyboardEvent) => event.key === 'Escape' && open(false);
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, [isOpen, open]);

  const switchTo = async (phase: SitePhase) => {
    if (!state) {
      return;
    }
    setStatus({ restarting: phase });
    try {
      const request: DevToolsRequest = { phase: phase === state.configured ? null : phase };
      const response = await fetch(DEV_TOOLS_PATH, {
        body: JSON.stringify(request),
        headers: { 'content-type': 'application/json' },
        method: 'POST',
      });
      const body = await response.json();
      if (!response.ok) {
        throw new Error(body.error);
      }
      if (body.restarting) {
        await reloadAfterRestart(state.session);
      } else {
        setStatus(null);
      }
    } catch (error) {
      setStatus({ error: (error as Error).message });
    }
  };

  const isRestarting = status !== null && 'restarting' in status;
  const selected = isRestarting ? status.restarting : state?.phase;

  return (
    <div className="fixed right-4 bottom-4 z-50 flex flex-col items-end gap-3 text-sm text-ink">
      {isOpen && (
        <section
          aria-labelledby={headingId}
          className="w-72 rounded-card border bg-page p-4 shadow-xl"
          id={panelId}
        >
          <h2 className="font-display text-base font-bold" id={headingId}>
            Site dev tools
          </h2>
          <fieldset className="mt-3" disabled={!state || isRestarting}>
            <legend className="font-semibold">Phase</legend>
            <p className="mt-1 text-ink-muted">
              Until <code>next dev</code> stops. Switching restarts it.
            </p>
            <ul className="mt-3 flex flex-col gap-2">
              {(state?.phases ?? []).map(({ phase, problem }) => (
                <li key={phase}>
                  <label
                    className={`flex gap-2 rounded-control p-2 ${problem ? 'opacity-60' : 'hover:bg-surface'}`}
                    title={problem}
                  >
                    <input
                      checked={selected === phase}
                      className="mt-1 accent-accent"
                      disabled={problem !== undefined}
                      name="app-site-phase"
                      onChange={() => switchTo(phase)}
                      type="radio"
                    />
                    <span className="flex flex-col">
                      <span className="font-medium">
                        {PHASES[phase].label}
                        {state?.configured === phase && (
                          <span className="font-normal text-ink-muted"> · configured</span>
                        )}
                      </span>
                      <span className="text-ink-muted">{problem ?? PHASES[phase].hint}</span>
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          </fieldset>
          <p aria-live="polite" className="mt-3 empty:hidden">
            {status &&
              ('error' in status
                ? status.error
                : `Restarting in the “${PHASES[status.restarting].label}” phase…`)}
          </p>
        </section>
      )}
      <button
        aria-controls={isOpen ? panelId : undefined}
        aria-expanded={isOpen}
        aria-label="Site dev tools"
        className="flex h-12 items-center justify-center rounded-full px-3 border bg-page text-xl shadow-lg hover:bg-surface"
        onClick={() => open(!isOpen)}
        title={state ? `Site dev tools: ${PHASES[state.phase].label}` : 'Site dev tools'}
        type="button"
      >
        <span aria-hidden="true">🐙🛠️</span>
      </button>
    </div>
  );
};

/**
 * A panel for working on the site, in the corner of every page while `next dev` runs. It switches
 * the site's phase. Put it in the root layout; it's left out of the built site.
 */
export const DevTools = () => (process.env.NODE_ENV === 'development' ? <Panel /> : null);
