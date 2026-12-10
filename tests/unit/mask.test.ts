import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { compilePattern, maskDeep, secretCompileWarnings } from '../../src/engine/mask.js';

const repeats = (char: string, count: number): string => char.repeat(count);

const samples: Record<string, { positive: string; negative: string; secret: string }> = {
  'secret.aws_access_key': {
    positive: 'key AKIAIOSFODNN7EXAMPLE in the log',
    negative: 'key AKIA123 is too short',
    secret: 'AKIAIOSFODNN7EXAMPLE',
  },
  'secret.github_pat': {
    positive: `token ${`ghp_${repeats('a', 36)}`}`,
    negative: 'token ghp_short',
    secret: `ghp_${repeats('a', 36)}`,
  },
  'secret.stripe': {
    positive: `charge ${`sk_live_${repeats('b', 16)}`}`,
    negative: 'publishable pk_live_abcdefghijklmnop',
    secret: `sk_live_${repeats('b', 16)}`,
  },
  'secret.slack': {
    positive: 'bot xoxb-abcdefghij-1234567890',
    negative: 'bot xoxb-short',
    secret: 'xoxb-abcdefghij-1234567890',
  },
  'secret.openai_sk': {
    positive: `openai ${`sk-${repeats('c', 20)}`}`,
    negative: 'openai sk-short',
    secret: `sk-${repeats('c', 20)}`,
  },
  'secret.jwt': {
    positive: 'session eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.signaturevalue',
    negative: 'session eyJhbGciOiJIUzI1NiJ9.not-a-payload.sig',
    secret: 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.signaturevalue',
  },
  'secret.pem': {
    positive: '-----BEGIN RSA PRIVATE KEY-----\nAAAA\n-----END RSA PRIVATE KEY-----',
    negative: '-----BEGIN PUBLIC KEY-----\nAAAA\n-----END PUBLIC KEY-----',
    secret: 'BEGIN RSA PRIVATE KEY',
  },
  'secret.entropy': {
    positive: 'blob q7K2mN9pL4xR8vT1wY5zA3bC6dE0fG2h',
    negative: `blob ${repeats('a', 48)}`,
    secret: 'q7K2mN9pL4xR8vT1wY5zA3bC6dE0fG2h',
  },
  'secret.google_api': {
    positive: `maps ${`AIza${repeats('A', 35)}`}`,
    negative: 'maps AIzaSyAshort',
    secret: `AIza${repeats('A', 35)}`,
  },
  'secret.aws_temp': {
    positive: 'temp ASIAIOSFODNN7EXAMPLE',
    negative: 'temp ASIA123',
    secret: 'ASIAIOSFODNN7EXAMPLE',
  },
  'secret.aws_secret': {
    positive: `aws_secret_access_key=${repeats('A', 40)}`,
    negative: 'notes mention aws_secret_access_key without a value',
    secret: repeats('A', 40),
  },
  'secret.gitlab': {
    positive: `gl ${`glpat-${repeats('d', 20)}`}`,
    negative: 'gl glpat-short',
    secret: `glpat-${repeats('d', 20)}`,
  },
  'secret.huggingface': {
    positive: `hf ${`hf_${repeats('e', 30)}`}`,
    negative: 'hf hf_short',
    secret: `hf_${repeats('e', 30)}`,
  },
  'secret.sendgrid': {
    positive: `sg SG.${repeats('A', 22)}.${repeats('b', 43)}`,
    negative: 'sg SG.short.short',
    secret: `SG.${repeats('A', 22)}.${repeats('b', 43)}`,
  },
  'secret.npm': {
    positive: `npm ${`npm_${repeats('f', 36)}`}`,
    negative: 'npm npm_short',
    secret: `npm_${repeats('f', 36)}`,
  },
  'secret.anthropic': {
    positive: `ant ${`sk-ant-${repeats('g', 20)}`}`,
    negative: 'ant sk-ant-short',
    secret: `sk-ant-${repeats('g', 20)}`,
  },
  'secret.twilio': {
    positive: `tw SK${repeats('a', 32)}`,
    negative: 'tw SK1234',
    secret: `SK${repeats('a', 32)}`,
  },
  'secret.azure': {
    positive: `AccountKey=${repeats('h', 24)}`,
    negative: 'AccountName=storageaccount',
    secret: repeats('h', 24),
  },
  'secret.connection': {
    positive: 'db postgres://app:s3cr3t-pass@db.internal/app',
    negative: 'db postgres://db.internal/app',
    secret: 's3cr3t-pass',
  },
  'secret.password_assignment': {
    positive: 'DB_PASSWORD=sup3r-secret-value',
    negative: 'DB_USER=app',
    secret: 'sup3r-secret-value',
  },
  'secret.discord': {
    positive: `M${repeats('A', 23)}.${repeats('B', 6)}.${repeats('C', 27)}`,
    negative: 'not-a-discord-token',
    secret: `M${repeats('A', 23)}.${repeats('B', 6)}.${repeats('C', 27)}`,
  },
};

describe('maskDeep', () => {
  const file = JSON.parse(readFileSync(new URL('../../content/protect-secrets.json', import.meta.url), 'utf8')) as {
    rules: { id: string }[];
  };

  it('has one positive and one negative sample for every Protect rule', () => {
    expect(file.rules.map((rule) => rule.id).sort()).toEqual(Object.keys(samples).sort());
    expect(secretCompileWarnings()).toEqual([]);
  });

  it.each(file.rules.map((rule) => rule.id))('masks %s and leaves the negative sample', (id) => {
    const sample = samples[id];
    if (!sample) throw new Error(`missing sample ${id}`);
    const positive = maskDeep(sample.positive);
    expect(positive.value).not.toContain(sample.secret);
    expect(String(positive.value)).toContain('⟦SECRET:');
    expect(positive.firedRuleIds).toContain(id);
    const negative = maskDeep(sample.negative);
    expect(negative.value).toBe(sample.negative);
    expect(negative.firedRuleIds).not.toContain(id);
  });

  it('masks bearer headers, database password flags and env assignments', () => {
    const bearer = maskDeep('Authorization: Bearer ya29.tokenvalue');
    expect(bearer.value).not.toContain('ya29.tokenvalue');
    expect(bearer.firedRuleIds).toContain('secret.bearer');
    expect(maskDeep('Authorization: Basic abc').value).toBe('Authorization: Basic abc');
    const db = maskDeep('psql --password=db-secret-value');
    expect(db.value).not.toContain('db-secret-value');
    expect(db.firedRuleIds).toContain('secret.db_password');
    expect(maskDeep('psql --username=app').value).toBe('psql --username=app');
    const env = maskDeep({ env: 'export API_TOKEN=abc123XYZ' });
    expect(JSON.stringify(env.value)).not.toContain('abc123XYZ');
    expect(env.firedRuleIds).toContain('secret.env_assignment');
  });

  it('walks nested values without mutating the input', () => {
    const input = { keys: ['AKIAIOSFODNN7EXAMPLE'], nested: { ok: 'plain' } };
    const masked = maskDeep(input);
    expect(input.keys[0]).toBe('AKIAIOSFODNN7EXAMPLE');
    expect(JSON.stringify(masked.value)).not.toContain('AKIAIOSFODNN7EXAMPLE');
    expect(JSON.stringify(masked.value)).toContain('plain');
  });

  it('turns a leading (?i) into the i flag and skips a broken pattern', () => {
    const expression = compilePattern('(?i)abc');
    expect(expression?.test('ABC')).toBe(true);
    const before = secretCompileWarnings().length;
    expect(compilePattern('(')).toBeUndefined();
    expect(secretCompileWarnings().length).toBeGreaterThan(before);
  });
});
