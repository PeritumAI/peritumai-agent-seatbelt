#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgv } from './args.js';
import { packageJsonUrl } from './bundled.js';
import { runInit } from './commands/init.js';
import { handleClaudeText, handleCursorText } from './commands/hook.js';
import { runLog } from './commands/log.js';
import { listedRules, rulesJson, rulesTable } from './commands/rules.js';
import { formatRulesTest } from './commands/rulestest.js';
import { runStatus } from './commands/status.js';
import { runUninstall } from './commands/uninstall.js';
import { decide } from './engine/decide.js';
import { loadRules } from './engine/config.js';
import { currentBranch, findProjectRoot } from './engine/paths.js';
import { helpText } from './help.js';
import { readConsoleLine, readStdin } from './io/stdin.js';
import type { Stdio } from './io/stdio.js';
import { shouldColor } from './ui/term.js';

export { handleClaudeText };

function readVersion(): string {
  const parsed: unknown = JSON.parse(readFileSync(packageJsonUrl(), 'utf8'));
  if (typeof parsed === 'object' && parsed !== null && 'version' in parsed && typeof parsed.version === 'string') {
    return parsed.version;
  }
  return '0.0.0';
}

function notReady(name: string, io: Stdio): number {
  io.stderr.write(`seatbelt ${name} is not available yet.\n`);
  return 1;
}

function dispatch(argv: string[], io: Stdio): number | Promise<number> {
  const parsed = parseArgv(argv);
  if (!parsed.ok) {
    io.stderr.write(`${parsed.error}\n`);
    return 1;
  }
  if (parsed.flags.version === true && parsed.command.length === 0) {
    io.stdout.write(`${readVersion()}\n`);
    return 0;
  }
  if (parsed.flags.help === true || parsed.command.length === 0) {
    io.stdout.write(helpText(parsed.flags.help === true ? parsed.command : []));
    return 0;
  }
  if (parsed.flags.version === true) {
    io.stdout.write(`${readVersion()}\n`);
    return 0;
  }
  const name = parsed.command.join(' ');
  if (parsed.command[0] === 'hook') {
    const agent = parsed.positionals[0] ?? '';
    if (agent !== 'claude' && agent !== 'cursor') return 0;
    return readStdin(2000).then((text) => (agent === 'cursor' ? handleCursorText(text, io) : handleClaudeText(text, io)));
  }
  if (parsed.command[0] === 'init') return runInit(parsed.flags, io);
  if (parsed.command[0] === 'uninstall') return runUninstall(parsed.flags, io);
  if (parsed.command[0] === 'status') return runStatus(io);
  if (parsed.command[0] === 'log') return runLog(parsed.flags, io);
  if (name === 'rules list') {
    const loaded = loadRules({ projectRoot: findProjectRoot(io.cwd) });
    for (const warning of loaded.warnings) io.stderr.write(`${warning}\n`);
    const rows = listedRules(loaded.rules, loaded.customRules, loaded.loosened);
    io.stdout.write(parsed.flags.json === true ? rulesJson(rows) : rulesTable(rows, io.columns, shouldColor({ isTTY: io.isTTY, env: io.env })));
    return 0;
  }
  if (name === 'rules test') {
    const command = parsed.positionals[0] ?? '';
    const cwd = typeof parsed.flags.cwd === 'string' ? parsed.flags.cwd : io.cwd;
    const requested = typeof parsed.flags.tool === 'string' ? parsed.flags.tool : 'Bash';
    const lower = requested.toLowerCase();
    const tool = lower === 'mcp' ? command : requested;
    const branch = typeof parsed.flags.branch === 'string' ? parsed.flags.branch : () => currentBranch(cwd);
    const projectRoot = findProjectRoot(cwd);
    const loaded = loadRules({ projectRoot });
    for (const warning of loaded.warnings) io.stderr.write(`${warning}\n`);
    const input = lower === 'mcp' ? { tool: command } : lower === 'bash' ? { command } : { file_path: command };
    const decision = decide(
      {
        agent: 'claude-code',
        sessionId: 'rules-test',
        cwd,
        kind: 'pre_tool',
        tool,
        input,
        raw: { command, tool },
      },
      loaded,
      {
        projectRoot,
        ...(branch ? { branch } : {}),
        blackBox: true,
      },
    );
    io.stdout.write(parsed.flags.json === true ? `${JSON.stringify(decision)}\n` : formatRulesTest(decision, loaded, projectRoot, shouldColor({ isTTY: io.isTTY, env: io.env })));
    return 0;
  }
  return notReady(name, io);
}

export function main(argv: string[], io?: Partial<Stdio>): number | Promise<number> {
  const stdout = io?.stdout ?? process.stdout;
  const stderr = io?.stderr ?? process.stderr;
  const env = io?.env ?? process.env;
  const full: Stdio = {
    stdout,
    stderr,
    env,
    cwd: io?.cwd ?? process.cwd(),
    isTTY: io?.isTTY ?? Boolean(process.stdout.isTTY),
    columns: io?.columns ?? process.stdout.columns ?? 80,
    readLine: io?.readLine ?? readConsoleLine,
  };
  try {
    return dispatch(argv, full);
  } catch {
    if (argv[0] === 'hook') return 0;
    stderr.write('Seatbelt: internal error\n');
    return 1;
  }
}

const entry = process.argv[1];
if (entry && import.meta.url === pathToFileURL(path.resolve(entry)).href) {
  Promise.resolve(main(process.argv.slice(2)))
    .then((code) => {
      process.exitCode = code;
    })
    .catch(() => {
      process.exitCode = 0;
    });
}
