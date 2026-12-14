import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { LIMITS } from '../../src/help.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const rules = JSON.parse(readFileSync(path.join(root, 'content', 'default-rules.json'), 'utf8')) as {
  rules: { id: string; action: string; message: string; failMessage?: string }[];
};

const forbidden = ['makes agents safe', 'prevents all damage', 'unbreakable', 'guaranteed', 'certified', 'AI firewall', 'zero-trust'];
const alternative = /confirm|ask the user|themselves|pull request/i;

describe('user-facing rule messages', () => {
  it('keeps deny and ask messages inside the content guide', () => {
    for (const rule of rules.rules) {
      expect(rule.message.length, rule.id).toBeLessThanOrEqual(240);
      for (const phrase of forbidden) expect(rule.message.toLowerCase(), rule.id).not.toContain(phrase);
      if (rule.failMessage) {
        expect(rule.failMessage.length, rule.id).toBeLessThanOrEqual(240);
        for (const phrase of forbidden) expect(rule.failMessage.toLowerCase(), rule.id).not.toContain(phrase);
      }
      if (rule.action !== 'deny' && rule.action !== 'ask') continue;
      expect(rule.message.startsWith(`Seatbelt rule ${rule.id}:`), rule.id).toBe(true);
      expect(rule.message, rule.id).toMatch(alternative);
    }
  });

  it('uses the content guide limits paragraph', () => {
    expect(LIMITS).toBe(
      "Seatbelt checks the commands and file actions an agent reports through its hooks. It catches common dangerous patterns, not every possible one, and it can't stop actions the agent takes outside its hooks. For a record of everything the agent did and a 7-day trash, use PeritumAI Agent Black Box.",
    );
  });
});
