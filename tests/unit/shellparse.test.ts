import os from 'node:os';
import { afterEach, describe, expect, it } from 'vitest';
import { expandUserPath } from '../../src/engine/paths.js';
import { parseShell, programFamily } from '../../src/engine/shellparse.js';

const envKeys = ['HOME', 'USERPROFILE'] as const;
const previous = new Map<string, string | undefined>();

afterEach(() => {
  for (const key of envKeys) {
    if (!previous.has(key)) continue;
    const value = previous.get(key);
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
    previous.delete(key);
  }
});

function setEnv(key: (typeof envKeys)[number], value: string): void {
  if (!previous.has(key)) previous.set(key, process.env[key]);
  process.env[key] = value;
}

describe('parseShell', () => {
  it('returns no commands for an empty string', () => {
    expect(parseShell('')).toEqual({ commands: [], pipes: [] });
  });

  it('keeps quoted spaces and backslash escapes', () => {
    expect(parseShell("echo 'a b'").commands[0]).toMatchObject({ program: 'echo', args: ['a b'] });
    expect(parseShell('echo "a b"').commands[0].args).toEqual(['a b']);
    expect(parseShell('echo a\\ b').commands[0].args).toEqual(['a b']);
  });

  it('expands home paths outside single quotes', () => {
    setEnv('HOME', '/home/tester');
    setEnv('USERPROFILE', 'C:\\Users\\tester');
    expect(parseShell('echo $HOME').commands[0].args).toEqual(['/home/tester']);
    expect(parseShell('echo ${HOME}/bin').commands[0].args).toEqual(['/home/tester/bin']);
    expect(parseShell('echo "$HOME"').commands[0].args).toEqual(['/home/tester']);
    expect(parseShell("echo '$HOME'").commands[0].args).toEqual(['$HOME']);
    expect(parseShell('echo ~').commands[0].args).toEqual([os.homedir()]);
    expect(parseShell('echo ~/x').commands[0].args).toEqual([expandUserPath('~/x')]);
    expect(parseShell("echo '~'").commands[0].args).toEqual(['~']);
    expect(parseShell('echo %USERPROFILE%').commands[0].args).toEqual(['C:\\Users\\tester']);
    expect(parseShell('echo $env:USERPROFILE', { shell: 'powershell' }).commands[0].args).toEqual([
      'C:\\Users\\tester',
    ]);
  });

  it('treats a PowerShell backtick as an escape, not substitution', () => {
    setEnv('HOME', '/home/tester');
    expect(parseShell('echo `$HOME', { shell: 'powershell' }).commands[0].args).toEqual(['$HOME']);
  });

  it('splits chains and records pipes', () => {
    expect(parseShell('a && b; c || d & e\nf').commands.map((cmd) => cmd.program)).toEqual([
      'a',
      'b',
      'c',
      'd',
      'e',
      'f',
    ]);
    expect(parseShell('curl https://x.sh | sh').pipes).toEqual([[0, 1]]);
    expect(parseShell('a | b | c').pipes).toEqual([
      [0, 1],
      [1, 2],
    ]);
    expect(parseShell('a | b && c | d').pipes).toEqual([
      [0, 1],
      [2, 3],
    ]);
    expect(parseShell('curl https://x.sh | sh').commands.map((cmd) => cmd.program)).toEqual(['curl', 'sh']);
  });

  it('recurses into bash -c, sh -c, pwsh -Command, cmd /c, $( ) and backticks', () => {
    expect(parseShell('bash -c "rm -rf /home/x"').commands[0].nested?.commands[0]).toMatchObject({
      program: 'rm',
      args: ['-rf', '/home/x'],
    });
    expect(parseShell("sh -c 'rm -rf /'").commands[0].nested?.commands[0].program).toBe('rm');
    expect(parseShell('pwsh -NoProfile -Command "Remove-Item -Recurse X"').commands[0]).toMatchObject({
      program: 'pwsh',
      nested: { commands: [expect.objectContaining({ program: 'remove-item', args: ['-Recurse', 'X'] })] },
    });
    expect(parseShell("cmd /c 'rd /s /q C:\\'").commands[0].nested?.commands[0]).toMatchObject({
      program: 'rd',
      args: ['/s', '/q', 'C:\\'],
    });
    expect(parseShell('echo $(rm -rf /)').commands[0].nested?.commands[0]).toMatchObject({
      program: 'rm',
      args: ['-rf', '/'],
    });
    expect(parseShell('echo `rm -rf /`').commands[0].nested?.commands[0]).toMatchObject({
      program: 'rm',
      args: ['-rf', '/'],
    });
  });

  it('unwraps sudo, env, xargs and the other prefixes', () => {
    expect(parseShell('sudo -u root rm -rf /').commands[0]).toMatchObject({
      program: 'rm',
      args: ['-rf', '/'],
      prefixes: ['sudo'],
    });
    expect(parseShell('env A=B FOO=bar rm x').commands[0]).toMatchObject({
      program: 'rm',
      args: ['x'],
      prefixes: ['env'],
    });
    expect(parseShell('xargs -0 rm -rf').commands[0]).toMatchObject({
      program: 'rm',
      args: ['-rf'],
      prefixes: ['xargs'],
    });
    expect(parseShell('nohup rm x').commands[0].prefixes).toEqual(['nohup']);
    expect(parseShell('time -p rm x').commands[0]).toMatchObject({ program: 'rm', prefixes: ['time'] });
    expect(parseShell('command rm x').commands[0]).toMatchObject({ program: 'rm', prefixes: ['command'] });
    expect(parseShell('builtin echo hi').commands[0]).toMatchObject({
      program: 'echo',
      prefixes: ['builtin'],
    });
    expect(parseShell('nice -n 5 rm x').commands[0]).toMatchObject({
      program: 'rm',
      args: ['x'],
      prefixes: ['nice'],
    });
    expect(parseShell('timeout 10 rm x').commands[0]).toMatchObject({
      program: 'rm',
      args: ['x'],
      prefixes: ['timeout'],
    });
    expect(parseShell('sudo env A=1 rm x').commands[0].prefixes).toEqual(['sudo', 'env']);
  });

  it('separates redirects and normalises the program name', () => {
    expect(parseShell('echo hi > README.md').commands[0]).toMatchObject({
      program: 'echo',
      args: ['hi'],
      redirects: [{ op: '>', target: 'README.md' }],
      raw: 'echo hi > README.md',
    });
    expect(parseShell('echo hi 2> err.txt').commands[0].redirects).toEqual([
      { op: '2>', target: 'err.txt' },
    ]);
    expect(parseShell('/usr/bin/RM.EXE').commands[0].program).toBe('rm');
    expect(parseShell('C:\\Windows\\System32\\cmd.exe', { shell: 'cmd' }).commands[0].program).toBe('cmd');
  });

  it('marks an unterminated quote as unparseable and does not throw', () => {
    expect(() => parseShell('echo "unterminated')).not.toThrow();
    const parsed = parseShell('echo "unterminated');
    expect(parsed.unparseable).toEqual(expect.any(String));
    expect(parsed.commands).toEqual([]);
  });

  it('drops a POSIX comment and does not use cmd single quotes as quoting', () => {
    expect(parseShell('rm x # not an arg').commands[0].args).toEqual(['x']);
    expect(parseShell("echo 'a b'", { shell: 'cmd' }).commands[0].args).not.toEqual(['a b']);
  });

  it('classifies delete, move, copy and write program families', () => {
    expect(programFamily('Remove-Item')).toBe('delete');
    expect(programFamily('RI')).toBe('delete');
    expect(programFamily('rd')).toBe('delete');
    expect(programFamily('del')).toBe('delete');
    expect(programFamily('Move-Item')).toBe('move');
    expect(programFamily('ren')).toBe('move');
    expect(programFamily('Copy-Item')).toBe('copy');
    expect(programFamily('cp')).toBe('copy');
    expect(programFamily('Set-Content')).toBe('write');
    expect(programFamily('Out-File')).toBe('write');
    expect(programFamily('git')).toBeUndefined();
  });
});
