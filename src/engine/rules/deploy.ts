import { stringList, type Cmd, type Matcher } from './types.js';

const MARKERS = ['prod', 'production', 'live'];

function hasMarker(value: string | undefined, markers: string[]): boolean {
  if (!value) return false;
  const parts = value.toLowerCase().split(/[^a-z0-9]+/).filter((part) => part.length > 0);
  return markers.some((marker) => parts.includes(marker.toLowerCase()));
}

function option(args: string[], names: string[]): string | undefined {
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i] ?? '';
    for (const name of names) {
      if (arg === `--${name}`) return args[i + 1];
      if (arg.startsWith(`--${name}=`)) return arg.slice(name.length + 3);
    }
  }
  return undefined;
}

function kubectl(args: string[]): { context?: string; namespace?: string; positionals: string[] } {
  let context: string | undefined;
  let namespace: string | undefined;
  const positionals: string[] = [];
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i] ?? '';
    if (arg === '--context') {
      context = args[i + 1];
      i += 1;
      continue;
    }
    if (arg.startsWith('--context=')) {
      context = arg.slice('--context='.length);
      continue;
    }
    if (arg === '-n' || arg === '--namespace') {
      namespace = args[i + 1];
      i += 1;
      continue;
    }
    if (arg.startsWith('--namespace=')) {
      namespace = arg.slice('--namespace='.length);
      continue;
    }
    if (arg.startsWith('-') && arg !== '-') continue;
    positionals.push(arg);
  }
  return { context, namespace, positionals };
}

function first(args: string[]): string {
  return args.find((arg) => !arg.startsWith('-'))?.toLowerCase() ?? '';
}

function destroys(cmd: Cmd): boolean {
  const sub = first(cmd.args);
  if (cmd.program === 'terraform' && (sub === 'destroy' || (sub === 'apply' && cmd.args.some((arg) => arg === '-destroy' || arg === '--destroy')))) {
    return true;
  }
  if (cmd.program === 'pulumi' && sub === 'destroy') return true;
  if (cmd.program === 'cdk' && sub === 'destroy') return true;
  if (cmd.program === 'helm' && sub === 'uninstall') return true;
  if (cmd.program === 'serverless' && sub === 'remove') return true;
  if (cmd.program === 'kubectl') {
    const parsed = kubectl(cmd.args);
    const resource = (parsed.positionals[1] ?? '').toLowerCase();
    return parsed.positionals[0]?.toLowerCase() === 'delete' && (resource === 'namespace' || resource === 'ns');
  }
  return false;
}

export const deployDestroy: Matcher = {
  id: 'SB-DEPLOY-DESTROY',
  match(subject) {
    for (const cmd of subject.commands) {
      if (destroys(cmd)) return { targets: [cmd.text] };
    }
    return null;
  },
};

function deploysProd(cmd: Cmd, markers: string[]): boolean {
  if (destroys(cmd)) return false;
  const sub = first(cmd.args);
  if (cmd.program === 'vercel' && cmd.args.some((arg) => arg === '--prod' || arg.startsWith('--prod='))) return true;
  if (cmd.program === 'netlify' && sub === 'deploy' && cmd.args.some((arg) => arg === '--prod' || arg.startsWith('--prod='))) return true;
  if (cmd.program === 'firebase' && sub === 'deploy') return true;
  if ((cmd.program === 'fly' || cmd.program === 'flyctl') && sub === 'deploy') return true;
  if (cmd.program === 'cdk' && sub === 'deploy') return true;
  if (cmd.program === 'terraform' && sub === 'apply') return true;
  if (cmd.program === 'pulumi' && sub === 'up') return true;
  if (cmd.program === 'serverless' && sub === 'deploy' && hasMarker(option(cmd.args, ['stage']), markers)) return true;
  if (cmd.program === 'heroku') {
    const app = option(cmd.args, ['app']) ?? option(cmd.args, ['a']);
    return Boolean(app && app.toLowerCase().includes('prod'));
  }
  if (cmd.program === 'kubectl') {
    const parsed = kubectl(cmd.args);
    const verb = (parsed.positionals[0] ?? '').toLowerCase();
    if (verb !== 'apply' && verb !== 'delete' && verb !== 'rollout') return false;
    return hasMarker(parsed.context, markers) || hasMarker(parsed.namespace, markers);
  }
  return false;
}

export const deployProd: Matcher = {
  id: 'SB-DEPLOY-PROD',
  match(subject, _ctx, params) {
    const markers = stringList(params, 'prodMarkers', MARKERS);
    for (const cmd of subject.commands) {
      if (deploysProd(cmd, markers)) return { targets: [cmd.text] };
    }
    return null;
  },
};

export const deployMatchers: Matcher[] = [deployDestroy, deployProd];
