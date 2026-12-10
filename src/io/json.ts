import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function readText(file: string): string | undefined {
  try {
    return readFileSync(file, 'utf8');
  } catch {
    return undefined;
  }
}

export interface ParsedSettings {
  ok: true;
  value: Record<string, unknown>;
  raw: string;
  missing: boolean;
}

export interface SettingsError {
  ok: false;
  error: string;
}

/** Settings files are strict JSON. Comments and trailing commas are refused. */
export function parseSettings(raw: string | undefined, file: string, kind = 'Claude Code settings'): ParsedSettings | SettingsError {
  if (raw === undefined) return { ok: true, value: {}, raw: '', missing: true };
  const text = raw.charCodeAt(0) === 0xfeff ? raw.slice(1) : raw;
  try {
    const value = JSON.parse(text) as unknown;
    if (!isRecord(value)) {
      return {
        ok: false,
        error: `Seatbelt: ${file} is not a JSON object. ${kind} are strict JSON, so nothing was changed.`,
      };
    }
    return { ok: true, value, raw, missing: false };
  } catch {
    return {
      ok: false,
      error: `Seatbelt: ${file} is not strict JSON. Comments and trailing commas are not allowed, so nothing was changed.`,
    };
  }
}

export function prettyJson(value: unknown): string {
  return `${JSON.stringify(value, null, 2)}\n`;
}

export function writeText(file: string, text: string): void {
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, text);
}

export function stableJson(value: unknown): string {
  return JSON.stringify(sortValue(value));
}

function sortValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortValue);
  if (!isRecord(value)) return value;
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(value).sort()) out[key] = sortValue(value[key]);
  return out;
}
