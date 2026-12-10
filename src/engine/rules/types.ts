import type { ShellKind } from '../shelltoken.js';

export interface Cmd {
  program: string;
  args: string[];
  prefixes: string[];
  redirects: { op: string; target: string }[];
  raw: string;
  text: string;
  pipeline: Cmd[];
}

export type SubjectKind = 'bash' | 'write' | 'read' | 'mcp' | 'other';

export interface Subject {
  kind: SubjectKind;
  editKind?: 'write' | 'edit' | 'multiedit';
  toolName: string;
  command: string;
  commands: Cmd[];
  unparseable?: string;
  filePath?: string;
  mcpTool?: string;
  shell: ShellKind;
}

export interface Hit {
  targets?: string[];
  branch?: string;
  gitPatch?: boolean;
}

export interface RuleCtx {
  cwd: string;
  projectRoot: string;
  home: string;
  branch?: string;
  fileExists(path: string): boolean;
}

export interface Matcher {
  id: string;
  match(subject: Subject, ctx: RuleCtx, params: Record<string, unknown> | undefined): Hit | null;
}

export function stringList(params: Record<string, unknown> | undefined, key: string, fallback: string[]): string[] {
  const value = params?.[key];
  if (!Array.isArray(value) || value.some((item) => typeof item !== 'string')) return fallback;
  return value as string[];
}

export function commandPaths(cmd: Cmd): string[] {
  const out: string[] = [];
  let options = true;
  for (let i = 0; i < cmd.args.length; i += 1) {
    const arg = cmd.args[i] ?? '';
    if (options && arg === '--') {
      options = false;
      continue;
    }
    if (options && /^(rd|rmdir|del|erase)$/.test(cmd.program) && /^\/[a-zA-Z]+$/.test(arg)) continue;
    if (options && arg.startsWith('-') && arg !== '-') {
      if (/^-(?:path|literalpath|destination|filepath)$/i.test(arg)) {
        const next = cmd.args[i + 1];
        if (next && !next.startsWith('-')) {
          out.push(next);
          i += 1;
        }
      }
      continue;
    }
    out.push(arg);
  }
  for (const redirect of cmd.redirects) {
    if (redirect.target) out.push(redirect.target);
  }
  return out;
}
