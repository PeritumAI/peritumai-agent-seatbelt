import { readFileSync } from 'node:fs';

/**
 * Content JSON is shipped as files, not inlined by tsup.
 * `src/bundled.ts` and the bundles `dist/index.js` / `dist/cli.js` all sit
 * one directory below the package root, so `../content/<name>` is the file
 * users can read. Callers cache the parsed value per process.
 */
export function contentUrl(name: string): URL {
  return new URL(`../content/${name}`, import.meta.url);
}

export function readContentText(name: string): string {
  return readFileSync(contentUrl(name), 'utf8');
}

export function packageJsonUrl(): URL {
  return new URL('../package.json', import.meta.url);
}
