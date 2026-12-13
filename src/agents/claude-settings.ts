import os from 'node:os';
import path from 'node:path';
import { isRecord, parseSettings, prettyJson, readText, stableJson } from '../io/json.js';

export interface HookPlan {
  file: string;
  before: string;
  after: string;
  changed: boolean;
  error?: string;
  blackBox?: boolean;
}

export interface ClaudePaths {
  projectRoot: string;
  user: boolean;
  home?: string;
  nodePath: string;
  cliPath: string;
  strict?: boolean;
}

export function claudeSettingsPath(projectRoot: string, user: boolean, home = os.homedir()): string {
  if (user) return path.join(home, '.claude', 'settings.json');
  return path.join(projectRoot, '.claude', 'settings.json');
}

export function hookConfigPaths(projectRoot: string, user: boolean): string[] {
  return [claudeSettingsPath(projectRoot, user)];
}

function hookText(hook: unknown): string {
  if (!isRecord(hook)) return '';
  const bits: string[] = [];
  if (typeof hook.command === 'string') bits.push(hook.command);
  if (Array.isArray(hook.args)) {
    for (const arg of hook.args) if (typeof arg === 'string') bits.push(arg);
  }
  return bits.join('\n');
}

/** True when the hook text contains this CLI path, `@peritumai/seatbelt`, or `peritumai-agent-seatbelt/dist/cli.js`. */
export function isSeatbeltHook(hook: unknown, cliPath: string): boolean {
  const text = hookText(hook).replace(/\\/g, '/');
  if (!text) return false;
  const lower = text.toLowerCase();
  const cli = cliPath.replace(/\\/g, '/').toLowerCase();
  if (cli && lower.includes(cli)) return true;
  if (lower.includes('@peritumai/seatbelt')) return true;
  return lower.includes('/peritumai-agent-seatbelt/dist/cli.js');
}

/** True when the hook text contains `@peritumai/blackbox` or `peritumai-agent-blackbox`. */
export function isBlackBoxHook(hook: unknown): boolean {
  const lower = hookText(hook).replace(/\\/g, '/').toLowerCase();
  return lower.includes('@peritumai/blackbox') || lower.includes('/peritumai-agent-blackbox/');
}

function eachHook(root: Record<string, unknown>, visit: (hook: unknown) => void): void {
  if (!isRecord(root.hooks)) return;
  for (const events of Object.values(root.hooks)) {
    if (!Array.isArray(events)) continue;
    for (const entry of events) {
      if (isRecord(entry) && Array.isArray(entry.hooks)) {
        for (const hook of entry.hooks) visit(hook);
      } else visit(entry);
    }
  }
}

function hasBlackBox(root: Record<string, unknown>): boolean {
  let found = false;
  eachHook(root, (hook) => {
    if (isBlackBoxHook(hook)) found = true;
  });
  return found;
}

function stripSeatbelt(root: Record<string, unknown>, cliPath: string): void {
  if (!isRecord(root.hooks)) return;
  for (const key of Object.keys(root.hooks)) {
    const events = root.hooks[key];
    if (!Array.isArray(events)) continue;
    const next: unknown[] = [];
    for (const entry of events) {
      if (isSeatbeltHook(entry, cliPath)) continue;
      if (isRecord(entry) && Array.isArray(entry.hooks)) {
        const kept = entry.hooks.filter((hook: unknown) => !isSeatbeltHook(hook, cliPath));
        entry.hooks = kept;
        if (kept.length === 0) continue;
      }
      next.push(entry);
    }
    if (next.length === 0) delete root.hooks[key];
    else root.hooks[key] = next;
  }
  if (Object.keys(root.hooks).length === 0) delete root.hooks;
}

/**
 * Shell form for Git Bash. Claude Code 2.1.123 on Windows needed this.
 * `init` does not write it on 2.1.341, which spawns exec form with no shell.
 */
export function windowsHookCommand(nodePath: string, cliPath: string): string {
  const quote = (file: string): string => `"${file.replace(/\\/g, '/').replace(/"/g, '')}"`;
  return `${quote(nodePath)} ${quote(cliPath)} hook claude`;
}

/**
 * Shell form for PowerShell, which runs a command hook when Git Bash is absent.
 * A quoted path is not a command until `&` calls it. `&` is wrong for Git Bash:
 * there it backgrounds the process. Prefer exec form, which uses neither shell.
 */
export function windowsPowerShellHookCommand(nodePath: string, cliPath: string): string {
  return `& ${windowsHookCommand(nodePath, cliPath)}`;
}

/** Exec-form Claude Code hook. `onFailure` is `"block"` only when `strict` is set. `init` writes this object. */
export function claudeHookEntry(nodePath: string, cliPath: string, opts?: { strict?: boolean }): Record<string, unknown> {
  const hook: Record<string, unknown> = {
    type: 'command',
    command: nodePath,
    args: [cliPath, 'hook', 'claude'],
    timeout: 10,
  };
  if (opts?.strict) hook.onFailure = 'block';
  return hook;
}

function addPreTool(root: Record<string, unknown>, hook: Record<string, unknown>): void {
  const hooks = isRecord(root.hooks) ? root.hooks : {};
  root.hooks = hooks;
  const list = Array.isArray(hooks.PreToolUse) ? [...hooks.PreToolUse] : [];
  hooks.PreToolUse = list;
  const star = list.find((item) => isRecord(item) && item.matcher === '*' && Array.isArray(item.hooks));
  if (isRecord(star) && Array.isArray(star.hooks)) {
    star.hooks.push(hook);
    return;
  }
  list.push({ matcher: '*', hooks: [hook] });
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

export function planClaudeInstall(opts: ClaudePaths): HookPlan {
  const file = claudeSettingsPath(opts.projectRoot, opts.user, opts.home);
  const parsed = parseSettings(readText(file), file);
  if (!parsed.ok) return { file, before: '', after: '', changed: false, error: parsed.error };
  if (hasBlackBox(parsed.value)) {
    return { file, before: parsed.raw, after: parsed.raw, changed: false, blackBox: true };
  }
  const next = structuredClone(parsed.value);
  stripSeatbelt(next, opts.cliPath);
  addPreTool(next, claudeHookEntry(opts.nodePath, opts.cliPath, opts.strict ? { strict: true } : undefined));
  return finish(file, parsed.raw, parsed.missing, parsed.value, next);
}

export function planClaudeUninstall(opts: ClaudePaths): HookPlan {
  const file = claudeSettingsPath(opts.projectRoot, opts.user, opts.home);
  const parsed = parseSettings(readText(file), file);
  if (!parsed.ok) return { file, before: '', after: '', changed: false, error: parsed.error };
  if (parsed.missing) return { file, before: '', after: '', changed: false };
  const next = structuredClone(parsed.value);
  stripSeatbelt(next, opts.cliPath);
  return finish(file, parsed.raw, false, parsed.value, next);
}

export function seatbeltInstalled(projectRoot: string, user: boolean, cliPath: string, home = os.homedir()): boolean {
  const file = claudeSettingsPath(projectRoot, user, home);
  const parsed = parseSettings(readText(file), file);
  if (!parsed.ok) return false;
  let found = false;
  eachHook(parsed.value, (hook) => {
    if (isSeatbeltHook(hook, cliPath)) found = true;
  });
  return found;
}
