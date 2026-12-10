# Product spec — PeritumAI Agent Seatbelt v1

## One line
One command, and your AI coding agent can't delete your home folder, force-push to main or destroy your infrastructure — and asks you before risky moves.

## Seatbelt and Black Box
| | **Agent Seatbelt** | **Agent Black Box** |
|---|---|---|
| Does | Blocks / asks before dangerous actions | Seatbelt's brakes **+** tamper-evident log, 7-day trash, incident report |
| For | Every developer using an agent | Teams and freelancers who need evidence and undo |
| Size | Tiny, zero deps | Depends on `@peritumai/seatbelt` |
| npm | `@peritumai/seatbelt` | `@peritumai/blackbox` |

Installing Black Box replaces Seatbelt's hook entries (same brakes, one hook call).

## Who it's for
- **Primary:** developers using Claude Code, Cursor and other agents on real machines and repos.
- **Secondary:** tech leads who want a default safety net for the whole team (one config file in the repo).
- **Not for (v1):** sandboxing against a malicious agent, central fleet policy (Pro, later).

## What v1 does (free, open source, local)
1. **`seatbelt init [--claude] [--cursor] [--user] [--yes]`** — adds pre-action hooks to the agent's settings (diff + confirm), creates `.seatbelt/` (git-ignored), stores a fingerprint of the hook config.
2. **Brakes** — 29 rules (`content/default-rules.json`): deny catastrophic, ask risky, leave the rest to the agent's normal permissions.
3. **`seatbelt rules list` / `seatbelt rules test "<command>"`** — see the rules; dry-run any command.
4. **`seatbelt log`** — last 1,000 blocked/asked actions (masked), from `.seatbelt/blocked.jsonl`. Helps tune false blocks. Not evidence — that's Black Box.
5. **`seatbelt status`** — hooks installed, fingerprint unchanged, rules version, last block.
6. **`seatbelt uninstall`** — removes our hook entries only.
7. **Project rules** in `.seatbelt/config.json` (commit it to share with the team): enable/disable rules, loosen within limits, add custom regex rules.

## What v1 does NOT do
- No recording of all actions, no trash, no reports (→ Black Box).
- No protection against a determined attacker or an agent that edits files outside hooks' reach.
- Agents without a blocking hook API (see roadmap) — until an adapter exists.

## Free vs Pro (later, only if it moves)
| Free | Pro (team, SaaS) |
|---|---|
| All rules, custom rules, all adapters | Central rules pushed to every developer's machine |
| Local blocked log | Team view of blocks; alerts on denied actions |
| | Curated extra rule packs (cloud, databases, company-specific) |

## Success signals (30 days)
500+ npm installs or 300+ GitHub stars, or people asking for a team version or more agents.

## Guardrails
Fail open on our own bugs (except `failClosed`); honest wording ("blocks common dangerous commands"); nothing leaves the machine.
