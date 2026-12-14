/** Exact limits text from docs/06-CONTENT-GUIDE.md. */
export const LIMITS =
  "Seatbelt checks the commands and file actions an agent reports through its hooks. It catches common dangerous patterns, not every possible one, and it can't stop actions the agent takes outside its hooks. For a record of everything the agent did and a 7-day trash, use PeritumAI Agent Black Box.";

const USAGE: Record<string, string> = {
  '': `Usage: seatbelt <command> [options]

${LIMITS}

Commands:
  init        Install pre-action hooks
  hook        Answer an agent hook
  rules       List rules or dry-run a command
  log         Show recent blocks and asks
  status      Show hooks, fingerprint and the last block
  uninstall   Remove Seatbelt's hook entries

Options:
  --help      Show help
  --version   Show the version`,
  init: `Usage: seatbelt init [--claude] [--cursor] [--user] [--yes] [--strict] [--force]

Add a pre-action hook so Seatbelt can stop the most dangerous commands before the agent runs them. Nothing leaves this computer.

  --claude   Claude Code PreToolUse hook
  --cursor   Cursor shell, MCP, read, and Write/Delete hooks
  --user     User settings instead of the project
  --yes      Apply the hook changes without asking
  --strict   Claude Code: onFailure block. Cursor: failClosed true. A crash or a timeout then stops the action.
  --force    Write the Claude Code hook even when Claude Code is older than 2.1.139`,
  hook: `Usage: seatbelt hook <agent>

Called by the agent. Not interactive. Prints a decision only when one is needed.`,
  rules: `Usage: seatbelt rules <list|test> [options]

  list [--json]                 Show the rules
  test "<command>" [--tool]     Dry-run a command`,
  'rules list': `Usage: seatbelt rules list [--json]

Print id, tool, action, severity and title. A loosened rule shows the change, for example ask → allow (project).`,
  'rules test': `Usage: seatbelt rules test "<command>" [--tool Bash] [--cwd path] [--branch name]

Dry-run a command. Prints BLOCKED, ASKED, SNAPSHOT or OK.`,
  log: `Usage: seatbelt log [--since 2h] [--json]

Show recent blocks and asks.`,
  status: `Usage: seatbelt status

Show whether hooks are installed, the fingerprint, the rules version and the last block.`,
  uninstall: `Usage: seatbelt uninstall [--claude] [--cursor] [--user] [--yes]

Remove only Seatbelt's hook entries. With neither --claude nor --cursor, both are removed.`,
};

export function helpText(command: string[]): string {
  const key = command.join(' ');
  const body = USAGE[key] ?? USAGE[''];
  return `@peritumai/seatbelt — blocks common dangerous commands\n\n${body}\n`;
}
