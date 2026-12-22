# Publish `@peritumai/seatbelt`

The owner publishes. Do not log in, tag, push, or publish from the coding agent.

1. Use an npm account with two-factor authentication turned on. The org is `peritumai`. If that name is taken, use `peritum-ai` and say so before publishing.
2. From a clean checkout of the tag `v1.0.3`:

```bash
git checkout v1.0.3
npm ci
npm test
npm login
npm publish --access public
```

3. Check the published package:

```bash
npx @peritumai/seatbelt --version
```

That prints `1.0.3`.

The GitHub Release is the tag workflow in `.github/workflows/release.yml` (tarball and `SHA256SUMS`). Its `npm publish` step stays commented out. `npm publish --provenance` can wait until the GitHub repository is public.
