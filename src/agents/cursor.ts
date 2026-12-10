import type { AgentAdapter } from '../types.js';

/** Stub until the Cursor adapter in Phase 4. */
export const cursor: AgentAdapter = {
  id: 'cursor',
  parse() {
    return null;
  },
  respond() {
    return { stdout: '', exitCode: 0 };
  },
};
