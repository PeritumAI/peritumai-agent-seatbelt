import type { Matcher } from './types.js';

export const mcpDestructive: Matcher = {
  id: 'SB-MCP-DESTRUCTIVE',
  match(subject, _ctx, params) {
    if (subject.kind !== 'mcp') return null;
    const name = subject.mcpTool ?? subject.toolName;
    const source = typeof params?.namePattern === 'string' ? params.namePattern : 'delete|drop|destroy|remove|purge|truncate|wipe|reset|revoke';
    try {
      return new RegExp(source, 'i').test(name) ? { targets: [name] } : null;
    } catch {
      return null;
    }
  },
};

export const mcpMatchers: Matcher[] = [mcpDestructive];
