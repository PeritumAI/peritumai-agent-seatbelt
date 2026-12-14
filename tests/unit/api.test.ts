import { describe, expect, it } from 'vitest';
import * as api from '../../src/index.js';

describe('public exports', () => {
  it('exports the library functions and nothing else', () => {
    expect(Object.keys(api).sort()).toEqual([
      'CLAUDE_CODE_MIN_VERSION',
      'agents',
      'claudeCodeVersion',
      'claudeHookEntry',
      'currentBranch',
      'cursorHookCommand',
      'decide',
      'findProjectRoot',
      'formatRulesTest',
      'isBlackBoxHook',
      'isSeatbeltHook',
      'listedRules',
      'loadRules',
      'maskDeep',
      'parseShell',
      'rulesJson',
      'rulesTable',
      'rulesTestEvent',
    ]);
  });
});
