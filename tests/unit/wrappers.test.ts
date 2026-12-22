import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { loadRules } from '../../src/engine/config.js';
import { decide } from '../../src/engine/decide.js';
import { parseShell, type ShellKind } from '../../src/engine/shellparse.js';
import type { Decision } from '../../src/types.js';

// Every command here is text for the rules engine. Nothing is executed.

const root = mkdtempSync(path.join(tmpdir(), 'seatbelt-wrap-'));
const user = mkdtempSync(path.join(tmpdir(), 'seatbelt-wrap-user-'));
const rules = loadRules({ projectRoot: root, userConfigDir: user });

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
  rmSync(user, { recursive: true, force: true });
});

function run(command: string, shell: ShellKind = 'posix', projectRoot = '/p'): Decision {
  return decide(
    { agent: 'claude-code', sessionId: 'wrap', cwd: projectRoot, kind: 'pre_tool', tool: 'Bash', shell, input: { command }, raw: {} },
    rules,
    { projectRoot, branch: 'feat/x', fileExists: () => false, blackBox: true },
  );
}

function blocksRoot(commands: string[], shell: ShellKind = 'posix', projectRoot = '/p'): void {
  for (const command of commands) {
    const decision = run(command, shell, projectRoot);
    expect(decision.decision, command).toBe('deny');
    expect(decision.ruleIds, command).toContain('SB-RM-ROOT');
  }
}

function silent(commands: string[], shell: ShellKind = 'posix', projectRoot = '/p'): void {
  for (const command of commands) {
    const decision = run(command, shell, projectRoot);
    expect(decision.ruleIds, command).toEqual([]);
    expect(decision.decision, command).toBe('none');
  }
}

describe('NAME=value in front of a command', () => {
  it('still blocks the command', () => {
    blocksRoot([
      'FOO=1 rm -rf /',
      'A=1 B=2 C=3 rm -rf /',
      'FOO="a b" rm -rf /',
      "FOO='a b' rm -rf /",
      'FOO= rm -rf /',
      'FOO+=1 rm -rf /',
      'A[0]=1 rm -rf /',
      'FOO=$(date) rm -rf /',
      'FOO=`date` rm -rf /',
      'FOO=1 >/dev/null rm -rf /',
      'export FOO=1 && rm -rf /',
      'export FOO=1; FOO=2 rm -rf /',
    ]);
  });

  it('works together with other prefixes and nested shells', () => {
    blocksRoot([
      'FOO=1 sudo rm -rf /',
      'sudo FOO=1 rm -rf /',
      'sudo -E FOO=1 rm -rf /',
      'FOO=1 env BAR=2 rm -rf /',
      'time FOO=1 rm -rf /',
      'FOO=1 bash -c "rm -rf /"',
      'bash -c "FOO=1 rm -rf /"',
      "bash -c \"FOO=1 sh -c 'BAR=2 rm -rf /'\"",
    ]);
  });

  it('reaches the other rule families', () => {
    expect(run('FOO=1 git push --force origin main').ruleIds).toContain('SB-GIT-FORCE-MAIN');
    expect(run('TF_VAR_x=1 terraform destroy').ruleIds).toContain('SB-DEPLOY-DESTROY');
    expect(run('PGPASSWORD=x psql -c "DROP DATABASE app"').ruleIds).toContain('SB-DB-DROP');
    expect(run('NODE_ENV=production npm publish').ruleIds).toContain('SB-PUBLISH');
    expect(run('X=1 rm -rf .seatbelt').ruleIds).toContain('SB-TAMPER-SHELL');
  });

  it('covers the cmd and PowerShell ways to set a variable first', () => {
    blocksRoot(['set FOO=1 && rd /s /q C:\\', 'set FOO=1&& rd /s /q C:\\'], 'cmd', 'C:\\p');
    blocksRoot(['$env:FOO=1; rm -r -fo C:\\', '$env:FOO="a b"; wsl rm -rf /'], 'powershell', 'C:\\p');
  });

  it('leaves harmless commands alone', () => {
    silent([
      'FOO=1',
      'FOO=1 BAR=2',
      'FOO="rm -rf /"',
      'FOO="rm -rf /" npm test',
      'NODE_ENV=test npm test',
      'CI=1 FORCE_COLOR=0 npx vitest run',
      'export PATH=$PATH:/opt/bin',
      'GIT_PAGER=cat git log --oneline',
      'FOO=1 rm -rf node_modules',
      'echo FOO=1 rm',
    ]);
  });

  it('keeps an assignment without a command as it was', () => {
    expect(parseShell('FOO=1').commands[0]).toMatchObject({ program: 'foo=1', args: [], prefixes: [] });
    expect(parseShell('FOO=1 BAR=2').commands[0]).toMatchObject({ program: 'foo=1', args: ['BAR=2'], prefixes: [] });
  });

  it('lets a custom rule see the command itself', () => {
    const copy = structuredClone(rules);
    copy.customRules.push({ id: 'X-DOCKER', tool: 'bash', regex: '^docker\\b', action: 'ask', message: 'Ask first.' });
    const event = { agent: 'claude-code', sessionId: 'w', cwd: '/p', kind: 'pre_tool' as const, tool: 'Bash', raw: {} };
    const decision = decide({ ...event, input: { command: 'FOO=1 docker compose down' } }, copy, { projectRoot: '/p' });
    expect(decision.ruleIds).toContain('X-DOCKER');
  });
});

describe('wsl in front of a command', () => {
  const forms = [
    'wsl rm -rf /',
    'wsl.exe rm -rf /',
    'wsl -d Ubuntu rm -rf /',
    'wsl --distribution Ubuntu rm -rf /',
    'wsl --distribution-id abc rm -rf /',
    'wsl -u root rm -rf /',
    'wsl --user root -d Ubuntu -- rm -rf /',
    'wsl -e rm -rf /',
    'wsl --exec rm -rf /',
    'wsl -d Ubuntu --exec rm -rf /',
    'wsl -- rm -rf /',
    'wsl --cd /tmp rm -rf /',
    'wsl --cd ~ -e rm -rf /',
    'wsl ~ rm -rf /',
    'wsl ~ -d Ubuntu rm -rf /',
    'wsl --shell-type login rm -rf /',
    'wsl --system rm -rf /',
    'wsl bash -c "rm -rf /"',
    'wsl -e bash -lc "rm -rf /"',
    'wsl sudo rm -rf /',
    'wsl env A=1 rm -rf /',
    'wsl FOO=1 rm -rf /',
    'wsl "rm -rf /"',
    'wsl -- "cd /tmp && rm -rf /"',
    'wsl ls "&&" rm -rf /',
    'wsl ls ";" rm -rf /',
  ];

  it('blocks from Git Bash, PowerShell and cmd', () => {
    blocksRoot(forms);
    blocksRoot(forms, 'powershell', 'C:\\p');
    blocksRoot(forms, 'cmd', 'C:\\p');
  });

  it('blocks the combinations', () => {
    blocksRoot(['FOO=1 wsl rm -rf /', "wsl -d Ubuntu -u root bash -c 'FOO=1 rm -rf /'"]);
    blocksRoot(['C:\\Windows\\System32\\wsl.exe rm -rf /', 'cmd /c wsl rm -rf /', 'cmd /c "wsl -- rm -rf /"'], 'powershell', 'C:\\p');
    expect(run('wsl sudo rm -rf /').ruleIds).toContain('SB-SUDO');
    expect(run('wsl git push --force origin main').ruleIds).toContain('SB-GIT-FORCE-MAIN');
    expect(run('wsl -- terraform destroy').ruleIds).toContain('SB-DEPLOY-DESTROY');
  });

  it('reads /mnt/c as drive C when the project is on a Windows drive', () => {
    blocksRoot(['wsl rm -rf /mnt/c', 'wsl rm -rf /mnt/c/', 'wsl rm -rf /mnt/c/*'], 'powershell', 'C:\\p');
    expect(run('wsl rm -rf /mnt/c/Users/x', 'powershell', 'C:\\p').ruleIds).toContain('SB-RM-OUTSIDE');
    const inside = run('wsl rm -rf /mnt/c/p/build', 'powershell', 'C:\\p');
    expect(inside.ruleIds).toEqual(['SB-RM-INSIDE']);
    expect(inside.snapshotTargets[0]?.path).toBe('C:\\p\\build');
    expect(run('rm -rf /mnt/c/p/build', 'posix', '/mnt/c/p').ruleIds).toEqual(['SB-RM-INSIDE']);
  });

  it('leaves harmless commands alone', () => {
    const harmless = [
      'wsl',
      'wsl ~',
      'wsl ls -la',
      'wsl -d Ubuntu -- npm test',
      'wsl -l -v',
      'wsl --list --verbose',
      'wsl --status',
      'wsl --shutdown',
      'wsl --install -d Ubuntu',
      'wsl bash -c "npm test"',
      'wsl echo "it\'s fine"',
      'wsl git commit -m "fix (a; b) & c"',
      'wsl rm -rf node_modules',
    ];
    silent(harmless);
    silent(harmless, 'powershell', 'C:\\p');
  });
});

describe('other programs that pass a command through', () => {
  it('blocks the command behind them', () => {
    blocksRoot([
      'exec rm -rf /',
      'exec -a x rm -rf /',
      'setsid rm -rf /',
      'unshare -r rm -rf /',
      'ionice -c3 rm -rf /',
      'ionice -c 3 -n 7 rm -rf /',
      'stdbuf -oL rm -rf /',
      'stdbuf -o L rm -rf /',
      'busybox rm -rf /',
      'toybox rm -rf /',
      'winpty rm -rf /',
      'chronic rm -rf /',
      'caffeinate -i rm -rf /',
      'gtimeout 5 rm -rf /',
      'gnice -n 5 rm -rf /',
      'genv A=1 rm -rf /',
      'chroot /mnt rm -rf /',
      'gosu root rm -rf /',
      'flock /tmp/lock rm -rf /',
      'flock -w 5 /tmp/lock -c "rm -rf /"',
      'taskset 0x3 rm -rf /',
      'taskset -c 0 rm -rf /',
      'watch -n 5 rm -rf /',
      'watch "rm -rf /"',
      'strace -f -o out.txt rm -rf /',
      'env -C /tmp rm -rf /',
      'env -S "rm -rf /"',
      'env -S"rm -rf /"',
      'env --split-string="rm -rf /"',
      'su -c "rm -rf /"',
      'su root -c "rm -rf /"',
      'su --command="rm -rf /" root',
      'runuser -u root -- rm -rf /',
      'runuser root -c "rm -rf /"',
      'ksh -c "rm -rf /"',
      'ash -c "rm -rf /"',
      'fish -c "rm -rf /"',
    ]);
    blocksRoot(['call rd /s /q C:\\', '@rd /s /q C:\\', 'start /b rd /s /q C:\\', 'start "" /wait rd /s /q C:\\'], 'cmd', 'C:\\p');
  });

  it('leaves harmless commands alone', () => {
    silent([
      'exec node server.js',
      'exec 2>&1',
      'setsid npm start',
      'busybox ls /',
      'flock /tmp/lock npm test',
      'watch -n 1 git status',
      'su',
      'su - deploy',
      'env',
      'env -S "node --version"',
      'env -C sub npm test',
      'fish -c "ls"',
    ]);
    silent(['start "" http://localhost:3000', 'call build.bat', 'start /b node server.js'], 'cmd', 'C:\\p');
  });
});

describe('subshells, groups and shell keywords', () => {
  it('blocks the command inside', () => {
    blocksRoot([
      '(rm -rf /)',
      '( rm -rf / )',
      '((rm -rf /))',
      '(cd /tmp && rm -rf /)',
      '(cd /tmp; FOO=1 rm -rf /) 2>&1',
      '{ rm -rf /; }',
      '! rm -rf /',
      'if true; then rm -rf /; fi',
      'if false; then ls; else rm -rf /; fi',
      'for i in 1; do rm -rf /; done',
      'while true; do FOO=1 rm -rf /; done',
      'wsl bash -c "if true; then (rm -rf /); fi"',
    ]);
  });

  it('does not touch a parenthesis that belongs to a name', () => {
    expect(run('rm "a (1).txt"').targets[0]).toMatch(/a \(1\)\.txt$/);
    expect(run('rm a\\)').targets[0]).toMatch(/a\)$/);
    expect(parseShell('(cd build && ls)').commands).toMatchObject([
      { program: 'cd', args: ['build'] },
      { program: 'ls', args: [] },
    ]);
  });

  it('leaves harmless commands alone', () => {
    silent([
      '(cd sub && npm test)',
      'if [ -d dist ]; then npm test; fi',
      'for f in a b; do echo $f; done',
      '! grep -q x file.txt',
      'files=(a b c)',
      'find . \\( -name a -o -name b \\) -print',
      '((i++))',
      'echo then rm -rf /',
      'echo "(rm -rf /)"',
    ]);
  });
});
