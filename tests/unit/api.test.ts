import { describe, expect, it } from 'vitest';
import * as api from '../../src/index.js';

describe('public exports', () => {
  it('exports the library functions and nothing else', () => {
    expect(Object.keys(api).sort()).toEqual([
      'agents',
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
