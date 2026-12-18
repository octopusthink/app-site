/** `app-site add-worker`: adds a Worker to a static site, for when it needs to run code. */
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { applyEdits, type JSONPath, modify, parse } from 'jsonc-parser';

import { CliError, code, log, success } from './output.ts';
import { packagePath } from './package-info.ts';

const WORKER = 'worker/index.ts';

// What a new site's wrangler.jsonc says before and after it has a Worker.
const STATIC_COMMENT =
  /^ *\/\/ There's no Worker code:.*\n *\/\/ Run `(?:npx @octopusthink\/)?app-site add-worker`.*\n/m;
const WORKER_COMMENT = `  // Cloudflare serves ./out directly, which is free, and only runs the Worker for
  // the URLs in \`run_worker_first\`.
`;

/** Points a site's wrangler.jsonc at its Worker, keeping its comments. */
export const addWorkerConfig = (config: string): string => {
  const edits: [JSONPath, unknown][] = [
    [['main'], WORKER],
    [['assets', 'binding'], 'ASSETS'],
    // Only these URLs run the Worker. Everything else is still served for free.
    [['assets', 'run_worker_first'], ['/api/*']],
  ];
  return (
    edits
      .reduce(
        (text, [path, value]) =>
          applyEdits(
            text,
            modify(text, path, value, { formattingOptions: { insertSpaces: true, tabSize: 2 } }),
          ),
        config,
      )
      // On one line, as the site's formatter wants it.
      .replace(/("run_worker_first": )\[\s*("[^"]*")\s*\]/, '$1[$2]')
      .replace(STATIC_COMMENT, WORKER_COMMENT)
  );
};

export const addWorker = (root: string) => {
  const configFile = join(root, 'wrangler.jsonc');
  if (!existsSync(configFile)) {
    throw new CliError("There's no wrangler.jsonc here. Run this from the website's folder.");
  }
  const config = readFileSync(configFile, 'utf8');
  const { main } = parse(config) as { main?: string };
  if (main || existsSync(join(root, WORKER))) {
    throw new CliError(`The site already has a Worker: ${main ?? WORKER}.`);
  }

  mkdirSync(join(root, 'worker'), { recursive: true });
  copyFileSync(packagePath(`templates/${WORKER}`), join(root, WORKER));
  writeFileSync(configFile, addWorkerConfig(config));

  success(`Added ${WORKER}, which answers requests to /api/*`);
  success('Updated wrangler.jsonc');
  log(`\nTry it with the ${code('preview')} script: http://localhost:8787/api/hello`);
};
