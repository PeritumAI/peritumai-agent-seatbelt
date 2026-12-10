import type { Cmd, Matcher } from './types.js';

function publishes(cmd: Cmd): boolean {
  const first = cmd.args[0]?.toLowerCase();
  const second = cmd.args[1]?.toLowerCase();
  if ((cmd.program === 'npm' || cmd.program === 'pnpm') && first === 'publish') return true;
  if (cmd.program === 'yarn' && first === 'npm' && second === 'publish') return true;
  if (cmd.program === 'cargo' && first === 'publish') return true;
  if (cmd.program === 'twine' && first === 'upload') return true;
  if (cmd.program === 'gem' && first === 'push') return true;
  if (cmd.program === 'docker' && first === 'push') return true;
  return cmd.program === 'gh' && first === 'release' && second === 'create';
}

export const publishRule: Matcher = {
  id: 'SB-PUBLISH',
  match(subject) {
    for (const cmd of subject.commands) {
      if (publishes(cmd)) return { targets: [cmd.text] };
    }
    return null;
  },
};

export const publishMatchers: Matcher[] = [publishRule];
