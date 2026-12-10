import os from 'node:os';
import path from 'node:path';
import { isRecord, parseSettings, prettyJson, readText, stableJson } from '../io/json.js';
import { isBlackBoxHook, isSeatbeltHook, type HookPlan } from './claude-settings.js';

export interface CursorPaths {
  projectRoot: string;
  user: boolean;
  home?: string;
  nodePath: string;
  cliPath: string;
  strict?: boolean;
}

const INSTALLED: { event: string; matcher?: string }[] = [
  { event: 'beforeShellExecution' },
  { event: 'beforeMCPExecution' },
  { event: 'beforeReadFile' },
  { event: 'preToolUse', matcher: '^(Write|Delete)$' },
];

export function cursorHooksPath(projectRoot: string, user: boolean, home = os.homedir()): string {
  if (user) return path.join(home, '.cursor', 'hooks.json');
  return path.join(projectRoot, '.cursor', 'hooks.json');
}

export function hookConfigPaths(projectRoot: string, user: boolean): string[] {
  return [cursorHooksPath(projectRoot, user)];
}

/**
 * Cursor runs `command` through PowerShell on Windows. A quoted path needs `&`.
 * On macOS and Linux the same quoted string is a normal command, and `&` would background it.
 */
export function cursorHookCommand(nodePath: string, cliPath: string, platform = process.platform): string {
  const quote = (file: string): string => `"${file.replace(/\\/g, '/').replace(/"/g, '')}"`;
  const text = `${quote(nodePath)} ${quote(cliPath)} hook cursor`;
  return platform === 'win32' ? `& ${text}` : text;
}

function hookEntry(command: string, strict: boolean, matcher?: string): Record<string, unknown> {
  const hook: Record<string, unknown> = { command, timeout: 10 };
  if (matcher) hook.matcher = matcher;
  if (strict) hook.failClosed = true;
  return hook;
}

function lists(root: Record<string, unknown>): Record<string, unknown[]> | undefined {
  if (!isRecord(root.hooks)) return undefined;
  const out: Record<string, unknown[]> = {};
  for (const [key, value] of Object.entries(root.hooks)) {
    if (Array.isArray(value)) out[key] = value;
  }
  return out;
}

function hasBlackBox(root: Record<string, unknown>): boolean {
  const hooks = lists(root);
  if (!hooks) return false;
  return Object.values(hooks).some((list) => list.some((hook) => isBlackBoxHook(hook)));
}

function stripSeatbelt(root: Record<string, unknown>, cliPath: string): void {
  const hooks = lists(root);
  if (!hooks || !isRecord(root.hooks)) return;
  for (const key of Object.keys(hooks)) {
    const kept = hooks[key]?.filter((hook) => !isSeatbeltHook(hook, cliPath)) ?? [];
    if (kept.length === 0) delete root.hooks[key];
    else root.hooks[key] = kept;
  }
  if (Object.keys(root.hooks).length === 0) delete root.hooks;
}

function addOurs(root: Record<string, unknown>, command: string, strict: boolean): void {
  const hooks = isRecord(root.hooks) ? root.hooks : {};
  root.hooks = hooks;
  if (root.version === undefined) root.version = 1;
  for (const item of INSTALLED) {
    const current = hooks[item.event];
    const list = Array.isArray(current) ? [...current] : [];
    list.push(hookEntry(command, strict, item.matcher));
    hooks[item.event] = list;
  }
}

function finish(file: string, parsedRaw: string, missing: boolean, before: Record<string, unknown>, after: Record<string, unknown>): HookPlan {
  const changed = stableJson(before) !== stableJson(after);
  return {
    file,
    before: missing ? '' : parsedRaw,
    after: changed ? prettyJson(after) : missing ? '' : parsedRaw,
    changed,
  };
}

export function planCursorInstall(opts: CursorPaths): HookPlan {
  const file = cursorHooksPath(opts.projectRoot, opts.user, opts.home);
  const parsed = parseSettings(readText(file), file, 'Cursor hooks');
  if (!parsed.ok) return { file, before: '', after: '', changed: false, error: parsed.error };
  if (!parsed.missing && parsed.value.version !== undefined && parsed.value.version !== 1) {
    return {
      file,
      before: parsed.raw,
      after: parsed.raw,
      changed: false,
      error: `Seatbelt: ${file} uses hooks version ${String(parsed.value.version)}. Seatbelt writes version 1, so nothing was changed.`,
    };
  }
  if (hasBlackBox(parsed.value)) {
    return { file, before: parsed.raw, after: parsed.raw, changed: false, blackBox: true };
  }
  const next = structuredClone(parsed.value);
  stripSeatbelt(next, opts.cliPath);
  addOurs(next, cursorHookCommand(opts.nodePath, opts.cliPath), opts.strict === true);
  return finish(file, parsed.raw, parsed.missing, parsed.value, next);
}

export function planCursorUninstall(opts: CursorPaths): HookPlan {
  const file = cursorHooksPath(opts.projectRoot, opts.user, opts.home);
  const parsed = parseSettings(readText(file), file, 'Cursor hooks');
  if (!parsed.ok) return { file, before: '', after: '', changed: false, error: parsed.error };
  if (parsed.missing) return { file, before: '', after: '', changed: false };
  const next = structuredClone(parsed.value);
  stripSeatbelt(next, opts.cliPath);
  return finish(file, parsed.raw, false, parsed.value, next);
}

export function cursorInstalled(projectRoot: string, user: boolean, cliPath: string, home = os.homedir()): boolean {
  const file = cursorHooksPath(projectRoot, user, home);
  const parsed = parseSettings(readText(file), file, 'Cursor hooks');
  if (!parsed.ok) return false;
  const hooks = lists(parsed.value);
  if (!hooks) return false;
  return Object.values(hooks).some((list) => list.some((hook) => isSeatbeltHook(hook, cliPath)));
}
