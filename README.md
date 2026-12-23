# PeritumAI Agent Seatbelt

A seatbelt for AI coding agents: blocks the commands you'd never want an agent to run.

```bash
npx @peritumai/seatbelt init --claude
```

Seatbelt adds a pre-action hook. It blocks common dangerous commands and asks you before the risky ones. Nothing leaves this computer.

Production deploys ask. Force pushes to `main`, `master`, `production`, `prod`, and `release/*` are blocked. Force pushes to other branches ask. Change it in `.seatbelt/config.json`. Tightening a rule is always allowed:

```json
{ "rules": { "SB-DEPLOY-PROD": { "action": "deny" } } }
```

## Requirements

Node.js 22 or later. Claude Code 2.1.139 or later. `init --claude` checks `claude --version`. An older Claude Code drops the hook arguments, so the brake silently does nothing. When `claude` is missing from PATH, init still installs and prints one note. `status` prints the version. The library exports `CLAUDE_CODE_MIN_VERSION` and `claudeCodeVersion`.

## What it stops

The full table is generated from the rules file: [`docs/RULES.md`](docs/RULES.md) (`npm run docs:rules`).

| | Examples |
|---|---|
| Blocked | `rm -rf` outside the project or of `/` and your home folder, force push to main, `terraform destroy`, `DROP DATABASE`, format a disk, edits to the hook settings |
| Asked | production deploy (`vercel --prod`), force push to another branch, `curl \| sh`, opening `.env` with the agent's file-reading tool, a destructive MCP tool, publishing a package |
| Left alone | ordinary commands such as `git status`, `npm test`, and deletes inside the project (Black Box can snapshot those) |

## Cursor

`npx @peritumai/seatbelt init --cursor` installs hooks for shell commands, MCP calls, file reads, and the Write and Delete tools.

Shell commands and MCP calls can still ask. Cursor cannot ask before a file read, or on `preToolUse` (Write and Delete). An ask there is blocked instead, with this message: "Seatbelt can't ask in Cursor for this action, so it was blocked. Run it yourself, or allow it in `.seatbelt/config.json`."

The Grok Build Terminal UI is not supported yet.

## Custom rules

Project rules live in `.seatbelt/config.json`, which is safe to commit. User rules live in `%APPDATA%\peritumai-seatbelt\config.json` on Windows and `~/.config/peritumai-seatbelt/config.json` elsewhere. `seatbelt status` prints one line for each rule a config file made less strict. `seatbelt rules list` marks those rows.

## Limits

Seatbelt checks the commands and file actions an agent reports through its hooks. It catches common dangerous patterns, not every possible one, and it can't stop actions the agent takes outside its hooks. For a record of everything the agent did and a 7-day trash, use PeritumAI Agent Black Box.

A command is also checked when something stands in front of it: `NAME=value`, `sudo`, `env`, `wsl`, `su -c`, `bash -c`, a subshell, or `if … then`.

Not covered:

- Shell commands that read a secrets file, such as `cat .env`. Seatbelt asks when the agent's file-reading tool opens the file, or when a command names a secrets file and a network tool together.
- A command inside a quoted `"$(…)"`, a script file, a PowerShell `{ … }` block, or text piped into a shell from anything other than a download or `base64 -d`.
- A command that runs somewhere else, through `ssh` or `docker run`.
- Removing a whole WSL distribution with `wsl --unregister`.

## Privacy

No network. No telemetry. Secrets are masked before they are written to `.seatbelt/blocked.jsonl`. That log stays on this computer and is gitignored.

## Seatbelt and Black Box

| | Seatbelt | Black Box |
|---|---|---|
| Stops common dangerous commands | yes | uses Seatbelt's engine |
| Asks before risky ones | yes | same brakes |
| Log of blocks and asks | yes, masked | yes, plus a full record |
| 7-day trash and incident reports | no | yes |

Want a record and undo? Use [PeritumAI Agent Black Box](https://github.com/PeritumAI/peritumai-agent-blackbox).

## Uninstall

```bash
npx @peritumai/seatbelt uninstall
```

That removes only Seatbelt's hook entries. Your other hooks stay. `uninstall --claude` or `uninstall --cursor` limits it to one agent.

## Supported agents

| Agent | Open source? | In this version |
|---|---|---|
| Claude Code | No | yes |
| Cursor (Agents Window) | No | yes |
| Grok Build Terminal UI | No | not yet |
| OpenAI Codex CLI | Yes | not yet |
| Google Gemini CLI | Yes | not yet |
| GitHub Copilot | Partly | not yet |
| Windsurf | No | not yet |
| Cline, Roo Code, Kilo Code | Yes | not yet |
| OpenCode, Goose, Aider, OpenHands, Continue | Yes | not yet |

Hook support changes fast. The list and the way each one plugs in are in [`docs/05-AGENTS-ROADMAP.md`](docs/05-AGENTS-ROADMAP.md).

Works with an agent that is not listed? Open a [Works with my agent](https://github.com/PeritumAI/peritumai-agent-seatbelt/issues/new?template=works-with-my-agent.yml) issue.

## Contributing

A new rule needs a new row in the rules test table. A new agent needs an adapter, fixture JSON for each event, and a section in `docs/03-AGENT-HOOKS.md` with the source link and the date it was checked. The repeatable steps are in `prompts/05-add-an-agent.md`.

False block, bug, and new-agent reports have issue templates in `.github/ISSUE_TEMPLATE/`.

## Who decides

Danilo Stojković maintains this project and makes the final decisions. Suggestions and new rules are discussed in public GitHub issues. Anyone can open a pull request. Security reports follow [`SECURITY.md`](SECURITY.md).

## Licence

Apache-2.0. By PeritumAI.
