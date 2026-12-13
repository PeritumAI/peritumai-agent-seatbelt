import { readFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import { describe, expect, it } from 'vitest';
import { assignmentValueSpans } from '../../src/engine/mask-scan.js';
import { applySecretRule, compilePattern, maskDeep, secretRuleIds, secretRulePattern } from '../../src/engine/mask.js';

const paths = [
  '/Users/danilo/projects/peritumai-agent-blackbox/src/app.ts',
  'C:/Users/Dell/Desktop/DSPeritum/peritumai-agent-blackbox/src/app.ts',
  'https://github.com/PeritumAI/peritumai-agent-blackbox/blob/main/src/core/chain.ts',
  '/workspace/node_modules/.pnpm/typescript@6.0.3/node_modules/typescript/lib/tsc.js',
  '/home/alice/code/my-project/src/components/Button.tsx',
  '/Users/jane.doe/Development/acme-corp/frontend-monorepo/packages/design-system/src/components/DatePicker/DatePicker.tsx',
  '/node_modules/.pnpm/@babel+core@7.24.0/node_modules/@babel/core/lib/index.js',
  '/var/folders/xy/1q2w3e4r5t6y7u8i9o0p/T/vscode-typescript501/tsserver.log',
  '~/projects/peritumai/src/app.ts',
  './src/very-long-directory-name/another-long-directory/file.ts',
];

const plain = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmn';
const slashed = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcd/fgh+jklmn';
const plus = '0123456789ab/cd+efghijklmnopqrstuvwxyzAB';
const urlToken = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopq';
const aws = 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY';

function regexValues(pattern: string, text: string): [number, number][] {
  const expression = compilePattern(pattern);
  if (!expression) throw new Error('pattern did not compile');
  const found: [number, number][] = [];
  for (const match of text.matchAll(expression)) {
    const indexed = match as RegExpExecArray & {
      indices?: { groups?: { value?: [number, number] }; 1?: [number, number] };
    };
    const named = indexed.indices?.groups?.value;
    const group = indexed.indices?.[1];
    if (named) found.push([named[0], named[1]]);
    else if (group && match[1] && match[1] !== match[0]) found.push([group[0], group[1]]);
  }
  return found;
}

describe('mask paths', () => {
  it.each(paths)('leaves %s unchanged', (input) => {
    expect(maskDeep(input).value).toBe(input);
    expect(maskDeep(input).firedRuleIds).not.toContain('secret.entropy');
  });

  it('still masks keys, including inside a url', () => {
    expect(plain).toHaveLength(40);
    expect(slashed).toHaveLength(40);
    expect(plus).toHaveLength(40);
    expect(urlToken).toHaveLength(43);
    for (const token of [plain, slashed, plus]) {
      const masked = maskDeep(token);
      expect(masked.value).toBe('⟦SECRET:SECRET⟧');
      expect(masked.firedRuleIds).toContain('secret.entropy');
    }
    for (const input of [aws, `key ${aws}`, `=${aws}`]) {
      const masked = maskDeep(input);
      expect(String(masked.value)).not.toContain(aws);
      expect(String(masked.value)).toContain('⟦SECRET:');
      expect(masked.firedRuleIds).toContain('secret.entropy');
    }
    const query = `https://example.com/callback?token=${plain}`;
    const queried = maskDeep(query);
    expect(queried.value).toBe(`https://example.com/callback?token=⟦SECRET:SECRET⟧`);
    expect(queried.firedRuleIds).toContain('secret.entropy');
    const route = `https://example.com/api/${urlToken}`;
    const routed = maskDeep(route);
    expect(routed.value).toBe(`https://example.com/api/⟦SECRET:SECRET⟧`);
    expect(routed.firedRuleIds).toContain('secret.entropy');
  });
});

describe('assignment scan', () => {
  const samples = [
    'DB_PASSWORD=sup3r-secret-value',
    'DB_USER=app',
    'export API_TOKEN=abc123XYZ',
    'my-password = secret',
    'fooPASSWORD=secret',
    'A_PASSWORD=one B_TOKEN=two',
    'PASSWORDPASSWORD=secret',
    'the word is fine but API_KEY=xyz',
    'xxSECRET=a yySECRET=b',
    '=PASSWORD=bar',
    'USER=PASSWORDISLONG',
    'X=PASSWORD:secret',
    'export TOKEN=x',
    'EXPORT TOKEN=x',
    'exportTOKEN=x',
    ';TOKEN=secret',
    'foo;export TOKEN=x',
    'API_KEY="secret"',
    'password:secret',
    '--password=db-secret-value',
    'PASSWORD =secret',
    'my_api_key: abc123',
  ];

  it('anchors password assignments at a name boundary', () => {
    expect(secretRulePattern('secret.password_assignment')?.startsWith('(?i)(?<![A-Za-z0-9_.-])')).toBe(true);
  });

  it('matches the same values as the anchored patterns', () => {
    const password = secretRulePattern('secret.password_assignment');
    const env = secretRulePattern('secret.env_assignment');
    if (!password || !env) throw new Error('missing assignment pattern');
    const texts = [...samples];
    const alphabet = 'abcPASSWORD= :;exportTOKEN/\'"xyzSECRET\n';
    let state = 20261213;
    for (let n = 0; n < 200; n += 1) {
      const length = (state % 24) + 1;
      let text = '';
      for (let i = 0; i < length; i += 1) {
        state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
        text += alphabet[state % alphabet.length] ?? 'a';
      }
      texts.push(text);
    }
    for (const text of texts) {
      expect(assignmentValueSpans(text, 'name'), text).toEqual(regexValues(password, text).map(([start, end]) => ({ start, end })));
      expect(assignmentValueSpans(text, 'env'), text).toEqual(regexValues(env, text).map(([start, end]) => ({ start, end })));
    }
  });
});

describe('mask speed', () => {
  const file = JSON.parse(readFileSync(new URL('../../content/protect-secrets.json', import.meta.url), 'utf8')) as {
    rules: { id: string }[];
  };

  function shapes(): Record<string, string> {
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
    let seed = 20261213;
    let b64 = '';
    for (let i = 0; i < 200_000; i += 1) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      b64 += alphabet[seed % alphabet.length] ?? 'A';
    }
    return {
      x: 'x'.repeat(200_000),
      a1: 'a1'.repeat(100_000),
      b64,
      password: 'PASSWORD'.repeat(25_000),
    };
  }

  it('stays under 300ms for every rule and for maskDeep', () => {
    const ids = secretRuleIds();
    expect(ids).toHaveLength(file.rules.length + 3);
    expect(ids).toEqual(expect.arrayContaining([...file.rules.map((rule) => rule.id), 'secret.bearer', 'secret.db_password', 'secret.env_assignment']));
    const samples = shapes();
    for (const id of ids) {
      for (const [shape, text] of Object.entries(samples)) {
        const started = performance.now();
        const out = applySecretRule(text, id);
        expect(performance.now() - started, `${id} ${shape}`).toBeLessThan(300);
        expect(out.length).toBeGreaterThan(0);
      }
    }
    for (const [shape, text] of Object.entries(samples)) {
      const started = performance.now();
      const out = maskDeep({ a: text });
      expect(performance.now() - started, `maskDeep ${shape}`).toBeLessThan(300);
      expect(out.firedRuleIds).toBeInstanceOf(Array);
    }
  });
});
