import { classify, locateContext } from './locate.js';
import { commandPaths, type Cmd, type Matcher, type RuleCtx } from './types.js';

function modeOpen(arg: string): boolean {
  return /^(?:0)?777$/.test(arg) || arg === 'a+rwx' || arg === 'ugo+rwx' || arg === 'a=rwx';
}

export const permsRule: Matcher = {
  id: 'SB-PERMS',
  match(subject, ctx) {
    for (const cmd of subject.commands) {
      if (cmd.program === 'chmod' && cmd.args.some(modeOpen)) {
        const paths = commandPaths(cmd).filter((arg) => !modeOpen(arg));
        return { targets: paths.length > 0 ? paths : [cmd.text] };
      }
      if (cmd.program === 'icacls' && cmd.args.some((arg) => /everyone/i.test(arg))) return { targets: [cmd.text] };
      if (chownOutside(cmd, ctx)) return { targets: commandPaths(cmd) };
    }
    return null;
  },
};

function chownOutside(cmd: Cmd, ctx: RuleCtx): boolean {
  if (cmd.program !== 'chown') return false;
  const recursive = cmd.args.some((arg) => arg === '-R' || arg === '--recursive' || /^-[A-Za-z]*R/.test(arg));
  if (!recursive) return false;
  const located = locateContext(ctx.cwd, ctx.projectRoot, ctx.home);
  return commandPaths(cmd).some((arg) => {
    const place = classify(arg, located, []).place;
    return place === 'outside' || place === 'root';
  });
}

export const sudoRule: Matcher = {
  id: 'SB-SUDO',
  match(subject) {
    for (const cmd of subject.commands) {
      if (cmd.prefixes.some((prefix) => prefix === 'sudo' || prefix === 'doas' || prefix === 'runas')) return { targets: [cmd.program] };
      if (cmd.program === 'sudo' || cmd.program === 'doas' || cmd.program === 'runas') return { targets: [cmd.program] };
    }
    return null;
  },
};

export const permsMatchers: Matcher[] = [permsRule, sudoRule];
