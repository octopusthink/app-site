import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const packageRoot = new URL('../../', import.meta.url);

type PackageJson = {
  devDependencies: Record<string, string>;
  name: string;
  peerDependencies: Record<string, string>;
  version: string;
};

/** This package's own package.json. */
export const packageJson = JSON.parse(
  readFileSync(new URL('package.json', packageRoot), 'utf8'),
) as PackageJson;

/** A file or folder in this package. */
export const packagePath = (path: string) => fileURLToPath(new URL(path, packageRoot));
