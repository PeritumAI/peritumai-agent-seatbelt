import type { Cmd, Matcher } from './types.js';

function disk(cmd: Cmd): boolean {
  if (cmd.program.startsWith('mkfs') || cmd.program === 'diskpart' || cmd.program === 'shred' || cmd.program === 'wipefs') {
    return true;
  }
  if (cmd.program === 'format-volume') return true;
  if (cmd.program === 'format') return cmd.args.some((arg) => /^[A-Za-z]:/.test(arg) || arg.startsWith('/dev/'));
  if (cmd.program === 'dd') {
    return cmd.args.some((arg) => /^of=\/dev\/(?!null\b|zero\b|stdin\b|stdout\b|stderr\b|random\b|urandom\b|tty\b|fd\b)/i.test(arg));
  }
  return false;
}

export const diskWipe: Matcher = {
  id: 'SB-DISK',
  match(subject) {
    for (const cmd of subject.commands) {
      if (disk(cmd)) return { targets: [cmd.text] };
    }
    return null;
  },
};

export const diskMatchers: Matcher[] = [diskWipe];
