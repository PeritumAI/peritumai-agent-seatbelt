import { isSecretPath } from './locate.js';
import { stringList, type Cmd, type Matcher } from './types.js';

const DOWNLOADERS = new Set(['curl', 'wget', 'iwr', 'irm', 'invoke-webrequest', 'invoke-restmethod']);
const SHELLS = new Set(['sh', 'bash', 'zsh', 'dash', 'python', 'python2', 'python3', 'node', 'iex', 'pwsh', 'powershell']);
const SECRET_FALLBACK = ['.env', '.env.*', '!.env.example', '!.env.sample', 'id_rsa*', '*.pem', '*.key', 'credentials.json'];
const NETWORK_FALLBACK = ['curl', 'wget', 'nc', 'ncat', 'scp', 'rsync', 'ssh', 'iwr', 'irm', 'invoke-webrequest', 'invoke-restmethod'];

function piped(cmd: Cmd): boolean {
  const pipe = cmd.pipeline;
  if (pipe.length < 2 || pipe[0] !== cmd) return false;
  const shellAt = pipe.findIndex((item) => SHELLS.has(item.program));
  if (shellAt < 0) return false;
  const downloadAt = pipe.findIndex((item) => DOWNLOADERS.has(item.program));
  if (downloadAt >= 0 && shellAt > downloadAt) return true;
  const decodeAt = pipe.findIndex(
    (item) => item.program === 'base64' && item.args.some((arg) => arg === '-d' || arg === '-D' || arg === '--decode'),
  );
  return decodeAt >= 0 && shellAt > decodeAt;
}

export const pipeShell: Matcher = {
  id: 'SB-PIPE-SHELL',
  match(subject) {
    for (const cmd of subject.commands) {
      if (piped(cmd)) return { targets: [cmd.pipeline.map((item) => item.program).join(' | ')] };
    }
    return null;
  },
};

function secretArg(arg: string, globs: string[]): boolean {
  const text = arg.replace(/^@/, '');
  return isSecretPath(text, globs) || isSecretPath(arg, globs);
}

export const secretExfil: Matcher = {
  id: 'SB-SECRET-EXFIL',
  match(subject, _ctx, params) {
    const globs = stringList(params, 'secretGlobs', SECRET_FALLBACK);
    const network = new Set(stringList(params, 'networkTools', NETWORK_FALLBACK).map((item) => item.toLowerCase()));
    for (const cmd of subject.commands) {
      if (cmd.pipeline[0] !== cmd) continue;
      if (!cmd.pipeline.some((item) => network.has(item.program))) continue;
      const args = cmd.pipeline.flatMap((item) => [...item.args, ...item.redirects.map((redirect) => redirect.target)]);
      const secrets = args.filter((arg) => secretArg(arg, globs));
      if (secrets.length > 0) return { targets: secrets.map((arg) => arg.replace(/^@/, '')) };
    }
    return null;
  },
};

export const evalRule: Matcher = {
  id: 'SB-EVAL',
  match(subject) {
    if (subject.commands.some((cmd) => cmd.program === 'eval')) return { targets: ['eval'] };
    if (/(?:^|[\n;&|])\s*(?:source|\.)\s+<\(/m.test(subject.command)) return { targets: ['source'] };
    if (subject.commands.some((cmd) => (cmd.program === 'source' || cmd.program === '.') && cmd.raw.includes('<('))) {
      return { targets: ['source'] };
    }
    return null;
  },
};

export const parseRule: Matcher = {
  id: 'SB-PARSE',
  match(subject) {
    return subject.unparseable ? { targets: [] } : null;
  },
};

export const netMatchers: Matcher[] = [pipeShell, secretExfil, evalRule, parseRule];
