import { execFile } from 'node:child_process';

/** First Claude Code release that keeps exec-form hook arguments. */
export const CLAUDE_CODE_MIN_VERSION = '2.1.139';

const VERSION_TIMEOUT_MS = 3000;
const CMD_VERSION_ARGS = ['/d', '/s', '/c', 'claude.cmd', '--version'] as const;

type VersionRun = { stdout: string; stderr: string };
type VersionDeps = {
  platform?: NodeJS.Platform;
  run?: (file: string, args: readonly string[]) => Promise<VersionRun>;
};
type ClaudeCodeVersion = { found: false } | { found: true; version: string; ok: boolean };

/**
 * Numeric compare. `2.1.99` is older than `2.1.123`.
 * A string compare gets that pair backwards.
 */
export function compareVersions(left: string, right: string): number {
  const a = left.split('.').map((part) => Number(part));
  const b = right.split('.').map((part) => Number(part));
  const count = Math.max(a.length, b.length);
  for (let i = 0; i < count; i += 1) {
    const av = a[i] ?? 0;
    const bv = b[i] ?? 0;
    if (!Number.isFinite(av) || !Number.isFinite(bv)) return 0;
    if (av !== bv) return av < bv ? -1 : 1;
  }
  return 0;
}

export function olderClaudeMessage(version: string): string {
  const min = CLAUDE_CODE_MIN_VERSION;
  return `Claude Code ${version} is older than ${min}. Seatbelt's hooks need ${min} or later, otherwise they silently do nothing. Update Claude Code (\`claude update\`), then run init again.`;
}

export function missingClaudeNote(): string {
  return `Seatbelt needs Claude Code ${CLAUDE_CODE_MIN_VERSION} or later.`;
}

export function claudeStatusText(result: ClaudeCodeVersion): string {
  if (!result.found) return 'claude code: not found';
  if (result.ok) return `claude code: ${result.version} (ok)`;
  return `claude code: ${result.version} (too old, need ${CLAUDE_CODE_MIN_VERSION})`;
}

function firstVersion(text: string): string | undefined {
  const match = /(\d+)\.(\d+)\.(\d+)/.exec(text);
  if (!match?.[1] || !match[2] || !match[3]) return undefined;
  return `${match[1]}.${match[2]}.${match[3]}`;
}

function isEnoent(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 'ENOENT';
}

function outputOf(error: unknown): string {
  if (typeof error !== 'object' || error === null) return '';
  const stdout = 'stdout' in error ? String(error.stdout ?? '') : '';
  const stderr = 'stderr' in error ? String(error.stderr ?? '') : '';
  return `${stdout}\n${stderr}`;
}

function defaultRun(file: string, args: readonly string[]): Promise<VersionRun> {
  return new Promise((resolve, reject) => {
    execFile(file, [...args], { timeout: VERSION_TIMEOUT_MS, windowsHide: true, encoding: 'utf8' }, (error, stdout, stderr) => {
      if (error) {
        const failure = error as NodeJS.ErrnoException & { stdout?: string; stderr?: string };
        if (failure.stdout === undefined) failure.stdout = stdout;
        if (failure.stderr === undefined) failure.stderr = stderr;
        reject(failure);
        return;
      }
      resolve({ stdout, stderr });
    });
  });
}

async function probe(
  run: NonNullable<VersionDeps['run']>,
  file: string,
  args: readonly string[],
): Promise<{ version?: string; missing: boolean }> {
  try {
    const out = await run(file, args);
    return { version: firstVersion(`${out.stdout}\n${out.stderr}`), missing: false };
  } catch (error) {
    const version = firstVersion(outputOf(error));
    return { version, missing: isEnoent(error) && version === undefined };
  }
}

function present(version: string): ClaudeCodeVersion {
  return { found: true, version, ok: compareVersions(version, CLAUDE_CODE_MIN_VERSION) >= 0 };
}

/**
 * `claude --version` via `execFile` (no shell, 3 s).
 * On Windows, try `claude.exe` first. When that file is absent, run
 * `cmd.exe /d /s /c claude.cmd --version` with these fixed arguments.
 * A missing executable rejects with `code: 'ENOENT'` so tests can inject `run`.
 */
export async function claudeCodeVersion(deps?: VersionDeps): Promise<ClaudeCodeVersion> {
  try {
    const platform = deps?.platform ?? process.platform;
    const run = deps?.run ?? defaultRun;
    if (platform === 'win32') {
      const exe = await probe(run, 'claude.exe', ['--version']);
      if (exe.version) return present(exe.version);
      if (!exe.missing) return { found: false };
      const cmd = await probe(run, 'cmd.exe', CMD_VERSION_ARGS);
      if (cmd.version) return present(cmd.version);
      return { found: false };
    }
    const unix = await probe(run, 'claude', ['--version']);
    if (unix.version) return present(unix.version);
    return { found: false };
  } catch {
    return { found: false };
  }
}
