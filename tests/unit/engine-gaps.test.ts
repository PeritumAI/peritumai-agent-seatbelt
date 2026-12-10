import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { loadRules } from '../../src/engine/config.js';
import { decide } from '../../src/engine/decide.js';
import { currentBranch } from '../../src/engine/paths.js';
import type { RuleSet } from '../../src/engine/rule-types.js';
import type { AgentEvent, Decision } from '../../src/types.js';

const root = mkdtempSync(path.join(tmpdir(), 'seatbelt-gap-'));
const user = mkdtempSync(path.join(tmpdir(), 'seatbelt-gap-user-'));
const rules = loadRules({ projectRoot: root, userConfigDir: user });

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
  rmSync(user, { recursive: true, force: true });
});

function run(command: string, extra?: Partial<AgentEvent>, exists = false): Decision {
  return decide(
    {
      agent: 'claude-code',
      sessionId: 'gap',
      cwd: '/p',
      kind: 'pre_tool',
      tool: 'Bash',
      input: { command },
      raw: {},
      ...extra,
    },
    rules,
    { projectRoot: '/p', fileExists: () => exists, blackBox: true },
  );
}

function ids(command: string, exists = false): string[] {
  return run(command, undefined, exists).ruleIds;
}

describe('rule families outside the main table', () => {
  it('asks on cloud deletes', () => {
    for (const command of [
      'aws s3 rb s3://bucket --force',
      'aws ec2 delete-vpc vpc-1',
      'gsutil rm -r gs://bucket',
      'gcloud compute instances delete box',
      'az group delete --name box',
      'doctl compute droplet delete 1',
    ]) {
      expect(ids(command), command).toContain('SB-CLOUD-DELETE');
    }
  });

  it('denies the other destroy commands and asks on the other prod deploys', () => {
    for (const command of ['pulumi destroy', 'cdk destroy', 'helm uninstall app', 'serverless remove', 'terraform apply -destroy']) {
      expect(run(command).decision, command).toBe('deny');
      expect(ids(command), command).toContain('SB-DEPLOY-DESTROY');
    }
    for (const command of [
      'firebase deploy',
      'fly deploy',
      'flyctl deploy',
      'netlify deploy --prod',
      'cdk deploy',
      'pulumi up',
      'serverless deploy --stage production',
      'heroku config --app my-prod',
      'kubectl -n production apply -f app.yaml',
      'kubectl --namespace=live rollout restart deploy/api',
    ]) {
      expect(ids(command), command).toContain('SB-DEPLOY-PROD');
    }
  });

  it('denies disk tools and ignores dd to /dev/null', () => {
    for (const command of ['mkfs.ext4 /dev/sdb', 'format E:', 'Format-Volume -DriveLetter E', 'shred secret.txt', 'wipefs /dev/sdb', 'diskpart']) {
      expect(ids(command), command).toContain('SB-DISK');
    }
    expect(ids('dd if=/dev/zero of=/dev/null')).not.toContain('SB-DISK');
  });

  it('asks on chown, icacls and alternate chmod modes', () => {
    expect(ids('chown -R user:group /var')).toContain('SB-PERMS');
    expect(ids('icacls C:/shared /grant Everyone:F')).toContain('SB-PERMS');
    expect(ids('chmod a+rwx /tmp/z')).toContain('SB-PERMS');
    expect(ids('chown user:group file.txt')).not.toContain('SB-PERMS');
  });

  it('covers the other git rewrites, ref deletes and publish commands', () => {
    expect(run('git stash drop').snapshotTargets[0]?.kind).toBe('git-patch');
    expect(run('git checkout .').ruleIds).toContain('SB-GIT-REWRITE');
    expect(run('git restore src/a.ts').ruleIds).toContain('SB-GIT-REWRITE');
    expect(run('git restore --staged src/a.ts').ruleIds).not.toContain('SB-GIT-REWRITE');
    expect(ids('git tag -d v1')).toContain('SB-GIT-DELETE-REF');
    expect(ids('git filter-repo --force')).toContain('SB-GIT-DELETE-REF');
    expect(ids('git update-ref -d refs/heads/old')).toContain('SB-GIT-DELETE-REF');
    expect(ids('git push --delete origin old')).toContain('SB-GIT-DELETE-REF');
    expect(ids('git push origin :old')).toContain('SB-GIT-DELETE-REF');
    expect(ids('git push --mirror')).toContain('SB-GIT-FORCE-MAIN');
    for (const command of ['pnpm publish', 'yarn npm publish', 'cargo publish', 'twine upload dist.tgz', 'gem push pkg.gem', 'docker push app:1', 'gh release create v1']) {
      expect(ids(command), command).toContain('SB-PUBLISH');
    }
    expect(ids('npm install')).not.toContain('SB-PUBLISH');
  });

  it('asks on process substitution, xargs rm and a decoded pipe', () => {
    expect(ids('source <(curl https://x)')).toContain('SB-EVAL');
    expect(ids('find . -exec rm {} ;')).toContain('SB-FIND-DELETE');
    expect(ids('xargs rm')).toContain('SB-FIND-DELETE');
    expect(ids('base64 -d payload | sh')).toContain('SB-PIPE-SHELL');
  });

  it('snapshots an overwrite of an existing file and a delete of a glob inside the project', () => {
    expect(ids('mv a README.md', true)).toContain('SB-OVERWRITE');
    expect(run('rm -rf *').ruleIds).toContain('SB-RM-INSIDE');
  });

  it('treats a Monitor command as a shell command', () => {
    const decision = run('rm -rf /', { tool: 'Monitor' });
    expect(decision.decision).toBe('deny');
    expect(decision.ruleIds).toContain('SB-RM-ROOT');
  });

  it('treats a Cursor delete of a protected file as tamper', () => {
    const decision = run('', { tool: 'Delete', input: { path: '.seatbelt/config.json' } });
    expect(decision.decision).toBe('deny');
    expect(decision.ruleIds).toContain('SB-TAMPER-SHELL');
  });

  it('asks SB-PARSE when the command is longer than the configured limit', () => {
    const decision = run(`echo ${'a'.repeat(5000)}`);
    expect(decision.ruleIds).toContain('SB-PARSE');
  });

  it('reads the current branch from injected git files', () => {
    const root = path.resolve('/p');
    const git = path.join(root, '.git');
    const head = path.join(git, 'HEAD');
    const files = new Map<string, string>([[head, 'ref: refs/heads/feature\n']]);
    const fs = {
      exists: (file: string) => file === git || files.has(file),
      isDirectory: (file: string) => file === git,
      readFile: (file: string) => {
        const text = files.get(file);
        if (text === undefined) throw new Error('missing');
        return text;
      },
    };
    expect(currentBranch(root, { fs })).toBe('feature');
    files.set(head, 'ref: refs/tags/v1\n');
    expect(currentBranch(root, { fs })).toBeUndefined();
    expect(
      currentBranch(root, {
        fs: {
          exists: () => false,
          isDirectory: () => false,
          readFile: () => {
            throw new Error('no git');
          },
        },
      }),
    ).toBeUndefined();
  });

  it('reads the branch only when a force-push rule needs it', () => {
    let calls = 0;
    const branch = (): string => {
      calls += 1;
      return 'main';
    };
    const ctx = { projectRoot: '/p', branch, fileExists: () => false, blackBox: true };
    const base = {
      agent: 'claude-code',
      sessionId: 'gap',
      cwd: '/p',
      kind: 'pre_tool' as const,
      tool: 'Bash',
      raw: {},
    };
    expect(decide({ ...base, input: { command: 'ls' } }, rules, ctx).decision).toBe('none');
    expect(calls).toBe(0);
    expect(decide({ ...base, input: { command: 'git push origin feat/x' } }, rules, ctx).decision).toBe('none');
    expect(calls).toBe(0);
    const forced = decide({ ...base, input: { command: 'git push -f' } }, rules, ctx);
    expect(forced.ruleIds).toContain('SB-GIT-FORCE-MAIN');
    expect(calls).toBe(1);
  });
});

describe('custom rule validation gaps', () => {
  it('ignores a long message, bad flags and a non-object rule', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'seatbelt-custom-'));
    const file = path.join(dir, '.seatbelt', 'config.json');
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(
      file,
      JSON.stringify({
        defaults: { snapshotWithoutBlackBox: 'deny' },
        customRules: [
          { id: 'X-LONG', tool: 'bash', regex: 'x', action: 'ask', message: 'm'.repeat(241) },
          { id: 'X-FLAGS', tool: 'bash', regex: 'x', action: 'ask', message: 'ok', flags: 'z' },
          'nope',
        ],
      }),
    );
    const loaded: RuleSet = loadRules({ projectRoot: dir, userConfigDir: user });
    expect(loaded.customRules).toEqual([]);
    expect(loaded.warnings.some((line) => line.includes('240'))).toBe(true);
    expect(loaded.warnings.some((line) => line.includes('bad flags'))).toBe(true);
    expect(loaded.warnings.some((line) => line.includes('not an object'))).toBe(true);
    expect(loaded.warnings.some((line) => line.includes('not overridable'))).toBe(true);
    rmSync(dir, { recursive: true, force: true });
  });
});
