import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { loadRules } from '../../src/engine/config.js';
import { decide } from '../../src/engine/decide.js';
import type { AgentEvent, DecideContext } from '../../src/types.js';

const temps: string[] = [];

afterEach(() => {
  for (const dir of temps.splice(0)) {
    rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 40 });
  }
});

function temp(prefix: string): string {
  const dir = mkdtempSync(path.join(tmpdir(), prefix));
  temps.push(dir);
  return dir;
}

function event(cwd: string, command: string): AgentEvent {
  return {
    agent: 'claude-code',
    sessionId: 'sym',
    cwd,
    kind: 'pre_tool',
    tool: 'Bash',
    input: { command },
    raw: {},
  };
}

function ctx(projectRoot: string): DecideContext {
  return { projectRoot, blackBox: false, fileExists: () => false };
}

describe('symlinked project paths', () => {
  it.skipIf(process.platform === 'win32')(
    'treats a project reached through a symlink as inside (skipped on Windows: paths stay lexical)',
    () => {
      const real = temp('seatbelt-real-');
      const via = path.join(temp('seatbelt-via-'), 'proj');
      symlinkSync(real, via);
      const root = realpathSync(via);
      const rules = loadRules({ projectRoot: root, userConfigDir: temp('seatbelt-sym-user-') });
      for (const command of ['rm -rf ..somefolder', 'rm -rf "my file.txt"']) {
        const decision = decide(event(via, command), rules, ctx(root));
        expect(decision.decision, command).toBe('none');
        expect(decision.ruleIds, command).not.toContain('SB-RM-OUTSIDE');
      }
    },
  );

  it.skipIf(process.platform === 'win32')(
    'denies rm through a symlink that points outside (skipped on Windows: paths stay lexical)',
    () => {
      const parent = temp('seatbelt-esc-');
      const proj = path.join(parent, 'proj');
      mkdirSync(proj);
      symlinkSync(temp('seatbelt-else-'), path.join(proj, 'link'));
      const rules = loadRules({ projectRoot: proj, userConfigDir: temp('seatbelt-esc-user-') });
      const outside = decide(event(parent, 'rm -rf proj/link/x'), rules, ctx(proj));
      expect(outside.decision).toBe('deny');
      expect(outside.ruleIds).toContain('SB-RM-OUTSIDE');
      const inside = decide(event(parent, 'rm -rf proj/keep.txt'), rules, ctx(proj));
      expect(inside.decision).toBe('none');
      expect(inside.ruleIds).not.toContain('SB-RM-OUTSIDE');
    },
  );
});
