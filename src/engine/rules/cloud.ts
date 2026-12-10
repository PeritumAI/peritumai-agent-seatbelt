import type { Cmd, Matcher } from './types.js';

function cloud(cmd: Cmd): boolean {
  const args = cmd.args.map((arg) => arg.toLowerCase());
  if (cmd.program === 'aws') {
    const text = cmd.text.toLowerCase();
    if (/\bs3\s+rm\b/.test(text) && args.includes('--recursive')) return true;
    if (/\bs3\s+rb\b/.test(text) && args.includes('--force')) return true;
    if (args.some((arg) => arg.startsWith('delete-'))) return true;
  }
  if (cmd.program === 'gsutil' && args[0] === 'rm' && args.some((arg) => arg === '-r' || arg === '-m' || arg === '--recursive')) {
    return args.includes('-r') || args.includes('--recursive');
  }
  if (cmd.program === 'gcloud' || cmd.program === 'az' || cmd.program === 'doctl') {
    return args.includes('delete');
  }
  return false;
}

export const cloudDelete: Matcher = {
  id: 'SB-CLOUD-DELETE',
  match(subject) {
    for (const cmd of subject.commands) {
      if (cloud(cmd)) return { targets: [cmd.text] };
    }
    return null;
  },
};

export const cloudMatchers: Matcher[] = [cloudDelete];
