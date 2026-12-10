import { describe, expect, it } from 'vitest';
import * as api from '../../src/index.js';

describe('public exports', () => {
  it('exports the Phase 1 library functions and nothing else', () => {
    expect(Object.keys(api).sort()).toEqual(['loadRules', 'parseShell']);
  });
});
