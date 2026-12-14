import { describe, expect, it } from 'vitest';
import { parseArgv } from '../../src/args.js';

describe('parseArgv', () => {
  it('reads boolean flags, --key value and --key=value', () => {
    expect(parseArgv(['init', '--claude', '--yes'])).toEqual({
      ok: true,
      command: ['init'],
      flags: { claude: true, yes: true },
      positionals: [],
    });
    expect(parseArgv(['rules', 'test', 'rm -rf /', '--tool', 'Bash', '--cwd', '/tmp'])).toEqual({
      ok: true,
      command: ['rules', 'test'],
      flags: { tool: 'Bash', cwd: '/tmp' },
      positionals: ['rm -rf /'],
    });
    expect(parseArgv(['rules', 'test', '--tool=Bash', 'ls'])).toMatchObject({
      ok: true,
      flags: { tool: 'Bash' },
      positionals: ['ls'],
    });
  });

  it('treats tokens after -- as positionals', () => {
    expect(parseArgv(['rules', 'test', '--', '--rm'])).toMatchObject({
      ok: true,
      positionals: ['--rm'],
    });
  });

  it('suggests a flag when the name is unknown', () => {
    const result = parseArgv(['rules', 'list', '--hepl']);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toContain('Unknown flag --hepl');
      expect(result.error).toContain('--help');
    }
  });

  it('suggests a command when the name is unknown', () => {
    const result = parseArgv(['rul']);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain('rules');
  });

  it('errors when a value flag has no value', () => {
    const result = parseArgv(['log', '--since']);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain('requires a value');
  });

  it('allows --help without required positionals', () => {
    expect(parseArgv(['hook', '--help'])).toMatchObject({
      ok: true,
      command: ['hook'],
      flags: { help: true },
    });
    expect(parseArgv(['--version'])).toMatchObject({ ok: true, flags: { version: true } });
  });

  it('accepts init --strict and rules list --json', () => {
    expect(parseArgv(['init', '--strict'])).toMatchObject({ ok: true, flags: { strict: true } });
    expect(parseArgv(['init', '--force'])).toMatchObject({ ok: true, flags: { force: true } });
    expect(parseArgv(['rules', 'list', '--json'])).toMatchObject({
      ok: true,
      command: ['rules', 'list'],
      flags: { json: true },
    });
  });

  it('rejects a flag that does not belong to the command', () => {
    const result = parseArgv(['rules', 'list', '--claude']);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain('Unknown flag --claude');
  });
});
