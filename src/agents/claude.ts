import type { AgentAdapter } from '../types.js';

/** Stub until the Claude Code adapter in Phase 3. */
export const claude: AgentAdapter = {
  id: 'claude-code',
  parse() {
    return null;
  },
  respond() {
    return { stdout: '', exitCode: 0 };
  },
};
