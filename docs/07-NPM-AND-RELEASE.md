# npm, package names and release

## What npm and an "npm org" are (your question #18)
- **npm** is the public app store for JavaScript/Node tools. Developers install command-line tools from it with one line, e.g. `npm install -g @peritumai/seatbelt`, or run them without installing: `npx @peritumai/seatbelt init`.
- A package name can be plain (`seatbelt` — almost certainly taken) or **scoped**: `@owner/name`. The scope is a namespace only its owner can publish into.
- An **npm org** is a free scope for an organisation: create the org `peritumai` once, and every PeritumAI tool can live under `@peritumai/…` — `@peritumai/seatbelt`, `@peritumai/blackbox`, later `@peritumai/jailbreak-test` (Jailbreak Test v2 CLI). Nobody else can publish a fake `@peritumai/…` package. It's like the GitHub org `PeritumAI`, but for npm.
- Cost: free for public packages.

## What you do (once, ~15 minutes, before the April launch)
1. Create an account on npmjs.com (your email, strong password, **turn on two-factor authentication**).
2. Create the organisation **`peritumai`** (free plan, public packages). If the name is taken, tell me — fallback `peritum-ai`.
3. Later, at publish time: `npm login` in the terminal, then `npm publish --access public` from the built package (Cursor prepares everything; you run the publish yourself).

(I can't create accounts or publish for you — those steps stay with you.)

## Names
| Package | CLI commands | Repo |
|---|---|---|
| `@peritumai/seatbelt` | `seatbelt`, `pai-seatbelt` | `PeritumAI/peritumai-agent-seatbelt` |
| `@peritumai/blackbox` | `blackbox`, `pai-blackbox` | `PeritumAI/peritumai-agent-blackbox` |

Two command names each: the short one is nicer; the `pai-` one always works if another tool already uses `seatbelt`/`blackbox` on someone's machine.

## Release checklist (prompt 04)
- `npm pack --dry-run` → only `dist/`, `content/`, README, LICENSE, NOTICE.
- `package.json`: `name`, `version`, `description`, `keywords` (`claude-code`, `cursor`, `ai-agent`, `coding-agent`, `safety`, `hooks`, `guardrails`), `repository`, `license: Apache-2.0`, `engines.node >= 22`, `bin`, `exports`, `types`, `files`.
- Publish with provenance from GitHub Actions later (`npm publish --provenance`) once the repo is public — optional for 0.x.
