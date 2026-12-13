import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cli = path.join(root, 'dist', 'cli.js');
const calls = 200;
const dir = mkdtempSync(path.join(tmpdir(), 'seatbelt-bench-'));
mkdirSync(path.join(dir, '.git'));
writeFileSync(path.join(dir, '.git', 'HEAD'), 'ref: refs/heads/main\n');

const fixtures = [
  { hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command: 'ls -la' }, cwd: dir, session_id: 'bench' },
  { hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command: 'rm -rf ../x' }, cwd: dir, session_id: 'bench' },
  { hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command: 'git push --force origin main' }, cwd: dir, session_id: 'bench' },
  { hook_event_name: 'PreToolUse', tool_name: 'Read', tool_input: { file_path: path.join(dir, '.env') }, cwd: dir, session_id: 'bench' },
  { hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command: 'echo hi' }, cwd: dir, session_id: 'bench' },
  { hook_event_name: 'SessionStart', source: 'startup', cwd: dir, session_id: 'bench' },
];

function percentile(samples, p) {
  const sorted = [...samples].sort((a, b) => a - b);
  const index = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return sorted[Math.max(0, index)];
}

function report(label, samples) {
  const median = percentile(samples, 50);
  const p95 = percentile(samples, 95);
  console.log(`${label} median: ${median.toFixed(1)} ms`);
  console.log(`${label} p95: ${p95.toFixed(1)} ms`);
}

// Importing dist/cli.js runs the bin. The hook function is on dist/main.js.
const hookModule = await import(pathToFileURL(path.join(root, 'dist', 'main.js')).href);
const body = [];
for (let i = 0; i < calls; i += 1) {
  const payload = JSON.stringify(fixtures[i % fixtures.length]);
  let stdout = '';
  const started = performance.now();
  const code = hookModule.handleClaudeText(payload, {
    cwd: dir,
    env: process.env,
    stdout: { write(chunk) { stdout += chunk; } },
    stderr: { write() {} },
  });
  body.push(performance.now() - started);
  if (code !== 0) {
    console.error('in-process hook failed', code, stdout);
    process.exitCode = 1;
  }
}

const spawned = [];
for (let i = 0; i < calls; i += 1) {
  const payload = JSON.stringify(fixtures[i % fixtures.length]);
  const started = performance.now();
  const result = spawnSync(process.execPath, [cli, 'hook', 'claude'], {
    cwd: dir,
    input: payload,
    encoding: 'utf8',
    windowsHide: true,
    env: { ...process.env, APPDATA: dir, HOME: dir, USERPROFILE: dir },
  });
  spawned.push(performance.now() - started);
  if (result.status !== 0) {
    console.error('spawned hook failed', result.status, result.stderr);
    process.exitCode = 1;
  }
}

console.log(`hook calls: ${calls}`);
report('in-process', body);
report('spawn', spawned);
rmSync(dir, { recursive: true, force: true });
