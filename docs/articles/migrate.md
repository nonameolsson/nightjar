# Move to a new library or version

Have Nightjar move your code to a new major version, a different library or a new internal API. Use the shipped `migrate` [Workflow](workflows.md), and make the version bump yourself first.

## Make the version bump first

A Session has no network ([The sandbox](learn/one-build.md#the-sandbox-what-the-agent-can-reach)), so it can't install the new version.

1. On a branch from `main`, install it, with a command such as `npm install date-fns`. Commit the manifest and the lockfile, and push.
2. Name the branch in the Feature: `**Base:** deps/date-fns`.

Nightjar builds on top of that branch, and [`setup`](configure.md#setup-install-what-the-build-needs) installs the new version. The draft opens against `main`.

A dependency bot's pull request is such a branch already. If its bump left the check red, make Ticket 1 the smallest change that makes it pass.

## Write the Feature

1. Copy [`migrate.json`](../../templates/workflows/migrate.json) into `factory.json`'s [`workflows`](reference/factory-json.md#workflows).
2. Make one Ticket for each package or module. Start with the code that depends on nothing else in the migration, then the code that calls it.
3. Paste the parts of the migration guide that matter into the Feature. The agent can't read it online.

```markdown
# Move from moment to date-fns

**Workflow:** migrate
**Base:** deps/date-fns

moment is in maintenance mode and is most of our bundle. Move every
use to date-fns 4, installed on deps/date-fns beside moment. Dates
must format and parse exactly as they do now, in every locale we ship.

From the date-fns migration notes: format tokens differ (`YYYY` is
`yyyy`, `DD` is `dd`, `Do` is `do`); date-fns never mutates and takes
a native Date; durations are `intervalToDuration` and `formatDuration`.

## Ticket 1: Move src/lib/dates to date-fns

Rewrite the date helpers on date-fns. Their signatures stay the same.

### Acceptance criteria

- [ ] src/lib/dates imports nothing from moment
- [ ] its specs pass unchanged

## Ticket 2: Move src/reports to date-fns

**Blocked by:** 1

### Acceptance criteria

- [ ] src/reports imports nothing from moment, through src/lib/dates or directly

## Ticket 3: Move src/ui to date-fns

**Blocked by:** 1

### Acceptance criteria

- [ ] src/ui imports nothing from moment
```

## What the build does

Each Ticket moves its own slice, keeps behaviour the same and leaves the check passing. Old and new can live side by side until the last Ticket.

Then two Steps finish the job:

1. `leftovers` searches the whole repo for what still uses the old API, including config, CI files and docs.
2. `finish` moves the easy ones, in up to 3 rounds and $5. What needs a decision goes in the pull request body.

You remove the old dependency yourself. In the example, that is `moment` in `package.json`.

## When you don't need `migrate`

- **A bot's bump goes red, and a small fix will do.** Use [a `botPulls` Source](dependency-bots.md).
- **You want to leave deprecated APIs before the next bump.** Use the [`weekly-deps` template](sources.md#shipped-templates).

Next: [Show the running app to a build](running-app.md)
