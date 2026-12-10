import { describe, expect, it } from 'vitest';
import { escapeForTerminal, formatStatus, paint, shouldColor, truncate } from '../../src/ui/term.js';

describe('shouldColor', () => {
  it('suppresses colour when NO_COLOR is set, even on a TTY and with FORCE_COLOR', () => {
    expect(shouldColor({ isTTY: true, env: { NO_COLOR: '1', FORCE_COLOR: '1' } })).toBe(false);
  });

  it('does not treat an empty NO_COLOR as set', () => {
    expect(shouldColor({ isTTY: false, env: { NO_COLOR: '', FORCE_COLOR: '1' } })).toBe(true);
  });

  it('forces colour when FORCE_COLOR is set and stdout is not a TTY', () => {
    expect(shouldColor({ isTTY: false, env: { FORCE_COLOR: '1' } })).toBe(true);
  });

  it('leaves colour off for a non-TTY when nothing forces it', () => {
    expect(shouldColor({ isTTY: false, env: {} })).toBe(false);
  });

  it('uses colour on a TTY by default', () => {
    expect(shouldColor({ isTTY: true, env: {} })).toBe(true);
  });

  it('treats FORCE_COLOR=0 as off', () => {
    expect(shouldColor({ isTTY: true, env: { FORCE_COLOR: '0' } })).toBe(false);
  });
});

describe('terminal text', () => {
  it('paints only when colour is enabled', () => {
    expect(paint('deny', 'red', false)).toBe('deny');
    expect(paint('deny', 'red', true)).toContain('\u001b[31m');
    expect(paint('deny', 'red', true)).toContain('deny');
  });

  it('pairs an icon with a word for blocked, asked and ok', () => {
    expect(formatStatus('blocked', false)).toBe('■ BLOCKED');
    expect(formatStatus('asked', false)).toBe('◐ ASKED');
    expect(formatStatus('ok', false)).toBe('✓ OK');
    expect(formatStatus('blocked', true)).toContain('■ BLOCKED');
    expect(formatStatus('blocked', true)).toContain('\u001b[');
    expect(formatStatus('asked', true)).toContain('◐ ASKED');
  });

  it('strips control characters and ANSI sequences from untrusted text', () => {
    expect(escapeForTerminal('a\u001b[31mred\u0007')).toBe('ared');
    expect(escapeForTerminal('ok\n')).toBe('ok');
  });

  it('truncates by visible width', () => {
    expect(truncate('hello', 5)).toBe('hello');
    expect(truncate('hello', 4)).toBe('hel…');
    expect(truncate('hi', 1)).toBe('h');
  });
});
