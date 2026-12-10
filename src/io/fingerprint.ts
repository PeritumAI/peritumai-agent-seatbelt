import { createHash } from 'node:crypto';
import path from 'node:path';
import { isRecord, parseSettings, readText, writeText } from './json.js';

export function fingerprintPath(projectRoot: string): string {
  return path.join(projectRoot, '.seatbelt', 'fingerprint');
}

export function sha256Text(text: string): string {
  return createHash('sha256').update(text).digest('hex');
}

export interface Fingerprint {
  files: Record<string, string>;
}

export function readFingerprint(projectRoot: string): Fingerprint | undefined {
  const raw = readText(fingerprintPath(projectRoot));
  if (raw === undefined) return undefined;
  const parsed = parseSettings(raw, fingerprintPath(projectRoot));
  if (!parsed.ok || !isRecord(parsed.value.files)) return undefined;
  const files: Record<string, string> = {};
  for (const [file, hash] of Object.entries(parsed.value.files)) {
    if (typeof hash === 'string') files[file] = hash;
  }
  return { files };
}

export function rememberFile(projectRoot: string, file: string, contents: string): void {
  const current = readFingerprint(projectRoot) ?? { files: {} };
  current.files[file] = sha256Text(contents);
  writeText(fingerprintPath(projectRoot), `${JSON.stringify({ files: current.files }, null, 2)}\n`);
}
