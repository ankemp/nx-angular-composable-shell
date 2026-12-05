import * as path from 'path';

/**
 * Returns the default workspace-relative path for a client's generated
 * composition file.
 */
export function defaultCompositionOutputFile(client: string): string {
  return `tmp/composition/${client}/app.composition.ts`;
}

/**
 * Resolves the POSIX library root directory from a `tsconfig.base.json` path
 * entry (e.g. `libs/feature-a/src/index.ts` -> `libs/feature-a`).
 */
export function resolveLibRootFromTsPath(tsPath: string): string {
  return path.posix.dirname(path.posix.dirname(tsPath.replace(/\\/g, '/')));
}
