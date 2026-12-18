/**
 * The dev server's side of the dev tools panel, which switches the site's phase while `next dev`
 * runs. The phase is fixed when the dev server starts, so a switch saves the new one and restarts
 * it. The saved phase lasts until `next dev` stops: Next.js restarts the server in a new process,
 * but the process that started it stays the same.
 */

import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CONFIG_FILES } from 'next/constants.js';

import { isSitePhase, SITE_PHASES, type SitePhase } from '../phase.ts';
import { type Site, sitePhaseAs } from '../site.ts';
import type { DevToolsRequest, DevToolsState } from './api.ts';

// Next.js can read its configuration more than once, so each message is only shown once.
const shown = new Set<string>();
const log = (message: string) => {
  if (!shown.has(message)) {
    shown.add(message);
    console.log(`app-site: ${message}`);
  }
};

// One file for each site, outside it so that it's never committed.
const stateFile = (root: string) =>
  join(
    tmpdir(),
    'octopusthink-app-site',
    `${createHash('sha256').update(root).digest('hex').slice(0, 16)}.json`,
  );

// `next dev` runs the server in a process of its own, and starts a new one to restart it.
const devSession = () => process.ppid;

const readSavedPhase = (root: string): SitePhase | undefined => {
  try {
    const { phase, session } = JSON.parse(readFileSync(stateFile(root), 'utf8'));
    return session === devSession() && isSitePhase(phase) ? phase : undefined;
  } catch {
    return undefined;
  }
};

const savePhase = (root: string, phase: SitePhase | undefined) => {
  const file = stateFile(root);
  if (phase === undefined) {
    rmSync(file, { force: true });
    return;
  }
  mkdirSync(join(file, '..'), { recursive: true });
  writeFileSync(file, JSON.stringify({ phase, session: devSession() }));
};

/**
 * The site in the phase the dev tools switched it to, if they have. `site` is the one from the
 * site's configuration.
 */
export const devToolsSite = (site: Site, root: string): Site => {
  const phase = readSavedPhase(root);
  if (phase === undefined || phase === site.phase) {
    return site;
  }
  try {
    const switched = sitePhaseAs(site, phase);
    log(`showing the site in the "${phase}" phase, which the dev tools switched it to.`);
    return switched;
  } catch (error) {
    savePhase(root, undefined);
    log(
      `the dev tools had switched the site to the "${phase}" phase, but it can't be shown in it any more, so it's back in "${site.phase}". ${(error as Error).message}`,
    );
    return site;
  }
};

type Context = { configured: Site; root: string; session: string; site: Site };

const problemIn = (configured: Site, phase: SitePhase): string | undefined => {
  try {
    sitePhaseAs(configured, phase);
    return undefined;
  } catch (error) {
    return (error as Error).message;
  }
};

const stateOf = ({ configured, session, site }: Context): DevToolsState => ({
  configured: configured.phase,
  phase: site.phase,
  phases: SITE_PHASES.map((phase) => {
    const problem = problemIn(configured, phase);
    return problem ? { phase, problem } : { phase };
  }),
  session,
});

// Next.js restarts the dev server when its configuration changes.
const restart = (root: string) => {
  const file = CONFIG_FILES.map((name) => join(root, name)).find((path) => existsSync(path));
  if (!file) {
    log(
      `couldn't find the Next.js configuration in ${root}. Restart \`next dev\` to switch phase.`,
    );
    return;
  }
  const now = new Date();
  utimesSync(file, now, now);
};

const readBody = (request: IncomingMessage): Promise<string> =>
  new Promise((resolve, reject) => {
    let body = '';
    request.setEncoding('utf8');
    request.on('data', (chunk: string) => {
      body += chunk;
      if (body.length > 1000) {
        reject(new Error('The request is too long.'));
        request.destroy();
      }
    });
    request.on('end', () => resolve(body));
    request.on('error', reject);
  });

const send = (response: ServerResponse, status: number, body: object) => {
  response.writeHead(status, { 'cache-control': 'no-store', 'content-type': 'application/json' });
  response.end(JSON.stringify(body));
};

const handle = async (context: Context, request: IncomingMessage, response: ServerResponse) => {
  if (request.method === 'GET') {
    send(response, 200, stateOf(context));
    return;
  }
  // Only the panel sends JSON. A form on another website can't, without asking first.
  if (request.method !== 'POST' || request.headers['content-type'] !== 'application/json') {
    send(response, 405, { error: 'Send a GET, or a POST with JSON.' });
    return;
  }

  let phase: DevToolsRequest['phase'];
  try {
    ({ phase } = JSON.parse(await readBody(request)) as DevToolsRequest);
  } catch {
    send(response, 400, { error: 'The request has to be JSON, like {"phase":"beta"}.' });
    return;
  }
  if (phase !== null && !isSitePhase(phase)) {
    send(response, 400, {
      error: `There's no phase called "${phase}". They're ${SITE_PHASES.join(', ')}.`,
    });
    return;
  }

  const { configured, root, site } = context;
  const target = phase ?? configured.phase;
  const problem = problemIn(configured, target);
  if (problem) {
    send(response, 400, { error: problem });
    return;
  }
  savePhase(root, target === configured.phase ? undefined : target);
  if (target === site.phase) {
    send(response, 200, { restarting: false });
    return;
  }
  log(`switching the site to the "${target}" phase, and restarting the dev server.`);
  response.on('finish', () => restart(root));
  send(response, 200, { restarting: true });
};

const STARTED = Symbol.for('@octopusthink/app-site/dev-tools');

type Started = { context: Context; port: Promise<number> };

/**
 * Starts the dev tools' API, once for each dev server, and resolves to its port. Next.js can read
 * its configuration more than once, so this keeps the latest sites it was given.
 */
export const startDevTools = ({
  configured,
  root,
  site,
}: Omit<Context, 'session'>): Promise<number> => {
  const global = globalThis as { [STARTED]?: Started };
  const started = global[STARTED];
  if (started) {
    Object.assign(started.context, { configured, root, site });
    return started.port;
  }

  const context: Context = { configured, root, session: randomUUID(), site };
  const server = createServer((request, response) => {
    handle(context, request, response).catch((error: Error) => {
      send(response, 500, { error: error.message });
    });
  });
  const port = new Promise<number>((resolve, reject) => {
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      resolve(typeof address === 'object' && address ? address.port : 0);
    });
  });
  // It doesn't keep anything running on its own.
  server.unref();
  global[STARTED] = { context, port };
  return port;
};
