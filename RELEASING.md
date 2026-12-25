# Releasing

How a person publishes `@nonameolsson/nightjar` to npm. Nothing here is run by an agent: no login, no publish. A person creates a GitHub release and `.github/workflows/release.yml` bumps the version and publishes.

## Once: get the scope

The package name is scoped, `@nonameolsson/nightjar`, and publishing under a scope needs the scope to exist and be yours.

1. Sign up or sign in at <https://www.npmjs.com>, with two-factor authentication on (publishing needs it).
2. The scope `@nonameolsson` exists if it is your npm username. If it is not, create an organization named `nonameolsson` at <https://www.npmjs.com/org/create> (the free plan allows public packages).
3. In a terminal: `npm login`, then `npm whoami` must print the account that owns the scope.
4. `npm view @nonameolsson/nightjar` must answer 404: the name is free.

## Once: set up the release workflow

In the repo's Settings > Secrets and variables > Actions, add a secret `NPM_TOKEN`: a granular npm access token with read and write on `@nonameolsson/nightjar` that can publish without a one-time code (CI cannot type one). The workflow signs the package with npm provenance, which needs a public repo.

## Each release

From a green `main`:

1. On GitHub: Releases > Draft a new release. Create a new tag `vX.Y.Z` (targeting `main`), generate the notes, and publish. A tag with a suffix (`v1.2.3-rc.1`) is a prerelease and publishes under the `next` dist-tag.
2. The `release` workflow runs on the published release: sets `package.json` (and the lockfile) to the tag's version, runs `npm run check`, runs `npm publish --provenance` with `NPM_TOKEN`, then commits `Release X.Y.Z` to `main`, changing only the version there, so whatever merged after the tag stays. The same commit records the release's surface (every `factory.json` key, command, Signal and `nightjar ui` view of the tag) in `docs/articles/reference/released.json`, written by `npm run reference -- --released`, and, after installing main's own dependencies (`npm ci`), rewrites the reference Articles with `npm run reference`, so they mark only what merged after the tag as Unreleased.

   The Changelog is stamped twice: `npm run changelog:release -- --stamp X.Y.Z` writes `Version: X.Y.Z` under the heading of each entry the tag holds that has no `Version:` line. An entry that is a file in `changelog/` is moved into `CHANGELOG.md`, newest first, and its file is deleted. First on the tag's checkout, after the check and before `npm publish`, so the package ships its own entries stamped and `nightjar ui` marks them New after an upgrade. Then the same entries on `main`, in the `Release X.Y.Z` commit. Only the entries read from the tag are stamped, so an entry merged after the tag stays a file, Unreleased, for the next release. A prerelease stamps and moves nothing.

   For every release, a prerelease too, the workflow also puts those entries at the top of the release's notes, one `### <kind> — <name>` section each (Added, then Improved, then Fixed), above the list GitHub generated, with an entry's link to a file of the repo leading to that file on GitHub at the tag: it sets the body with `gh api -X PATCH` on the release. A release with no Unreleased entry keeps the notes as GitHub generated them. A re-run of the workflow does not add the entries twice.
3. In an empty folder: `npx @nonameolsson/nightjar --help` prints the usage.

### Notes owed to the next release

A change to what `@nonameolsson/nightjar/run` exports is named in the notes of the release that ships it (ADR 0015); while the package is 0.x it is a minor release. Add each line below to the generated notes, then delete it here in the release's own pull request:

- `/run`: a Build's `state` can now be `paused`, a Build that a Pause ended (the daily limit or a Rate limit), which used to read as `stopped`; `stopped` now means only that a person stopped it, or merged its pull request or closed its Feature while it ran. A Build whose run ended without recording how it ended reads as `failed` ("the run that took it ended without an outcome"), no longer `stopped`. `format` stays 2 (ADR 0030).

Nobody runs `npm version` or `npm publish` by hand, and `package.json` on `main` only changes through that bump commit. If `main` is branch-protected, the last step pushes with the `RELEASE_DEPLOY_KEY` secret, a write deploy key on the ruleset's bypass list (`github-actions[bot]` cannot be added to it). Without that, the step fails (the package is already published by then; bump the version in a pull request).

A failed run that did not reach `npm publish` can be re-run from the Actions tab. One that did needs a new version: delete the release and tag, and publish the next one. If a published version is bad, `npm deprecate @nonameolsson/nightjar@X.Y.Z "reason"` and release a fix; `npm unpublish` is only allowed for a short time after publishing.

Before the first release, check `npm pack --dry-run` lists `dist/`, `schema/`, `.claude-plugin/`, `plugin/nightjar/`, `plugin/nightjar-status/`, `docs/ticket-contract.md`, `src/status-shape.ts`, `README.md`, `LICENSE`, `package.json`, and remove the "Not published to npm yet" note from the README's Install section.

## Other workflows

- `check`: on every pull request and push to `main`, runs `npm run check` (typecheck, lint, Prettier, specs, build, leak check, pack check, docs check) and, in a second job, `npm audit` on the production dependencies plus a signature check.
- `codeql`: CodeQL security scan on pull requests, `main` and weekly.
- Dependabot opens weekly update pull requests for npm and GitHub Actions.
