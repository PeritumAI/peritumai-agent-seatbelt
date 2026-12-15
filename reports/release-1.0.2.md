# Release 1.0.2 (2026-12-15)

Docs-only patch. The public library API is unchanged. Not pushed, tagged, or published.

## README

Removed the visible line `**Demo (20 seconds):** GIF coming before launch — …`. There is no GIF yet.

Re-read the rest of the README. The only other “not yet” wording is agent support, which stays:

- “The Grok Build Terminal UI is not supported yet.”
- The supported-agents table, column “In this version”, rows marked “not yet”.

Those lines describe adapters that are not in this version. They do not say the package is unreleased.

## Version

`package.json` and the root `package-lock.json` entries are `1.0.2`. Dependency versions in the lockfile are unchanged.

`CHANGELOG.md` adds `## [1.0.2] - 2026-12-15` with `### Changed – README: removed the placeholder demo line.` It also notes that product code is unchanged and the public API stays the same.

## Tests that print the version

`src/` is unchanged. `--version` reads `package.json`, so two expectations that were pinned to `1.0.1` are now `1.0.2`:

- `tests/integration/cli.test.ts` (CLI started through a link)
- `tests/unit/rulestest.test.ts` (`main(['--version'])`)

## Checks (Windows)

| Command | Result |
|---|---|
| `npm run lint` | pass (exit 0) |
| `npm test` | first run: 1 timeout in `tests/integration/cursor.test.ts` (“denies the six reviewer payloads”, 5000 ms), 282 passed. Rerun: 283 passed, 2 skipped, 24 files passed, 1 file skipped (exit 0). |
| `npm run build` | pass (exit 0) |
| `npm pack --dry-run` | `@peritumai/seatbelt@1.0.2`, 10 files, unpacked 324.0 kB |

`prepack` runs `npm run build`. Tarball `peritumai-seatbelt-1.0.2.tgz` would contain:

- `LICENSE`
- `NOTICE`
- `README.md`
- `content/default-rules.json`
- `content/protect-secrets.json`
- `dist/cli.js`
- `dist/index.d.ts`
- `dist/index.js`
- `dist/main.js`
- `package.json`

## Left unstaged

`docs/06-CONTENT-GUIDE.md` already had a local edit (a section “No status, dates or promises in public text”). This release did not write that file, so it is not in the commit.

## Open

The Cursor Windows backslash test can exceed the default 5 s timeout when the machine is busy. It passed on the rerun. Left unchanged in this patch.
