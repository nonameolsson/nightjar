# Find code that is hard to change: `nightjar survey`

Which code has grown hard to change? A **Survey** ranks up to five refactors of your repo, each as a [Feature](learn/features-and-tickets.md) file you can build. It changes no code.

```bash
nightjar survey
```

It writes the top one to `.factory/plans/survey-<date>.md` for you to read. Two things change what it does:

- **A path**, as in [`nightjar survey src/ui`](reference/cli.md#nightjar-survey), looks at that folder or file only.
- **[`--create`](reference/cli.md#nightjar-survey)** also makes the top one on the Tracker, with no Signal.

## Run one and pick a refactor

1. Run [`nightjar survey`](reference/cli.md#nightjar-survey) in the repo.
2. Open the **Survey** tab of [`nightjar ui`](reference/cli.md#nightjar-ui) ([`/#survey`](reference/cli.md#survey)). It shows every candidate, with why it ranks there.
3. Press **Make this the Feature** on the one you want, then press it again to confirm.
4. Assign the Feature to you and [give it the Go](the-go.md). Nothing builds before that.

To hold the build to a refactor and nothing else, copy the [`refactor`](shipped-workflows.md#refactor-change-the-structure-prove-nothing-else-changed) Workflow into `factory.json`. Then add `**Workflow:** refactor` to the Feature's body.

A Survey runs only when you start it. [`--watch`](reference/cli.md#nightjar-build) never runs one.

## What it looks for

Nightjar first measures the repo from git, so it works in any language:

- the largest files, by lines
- the files changed most in the last 90 days
- the pairs of files that changed together in at least 3 commits
- the source files that no test file is named after
- the decisions in `docs/adr/`

One Session then reads the code those measures point at. It looks for a module that hides little behind a wide interface, logic split across files, a large file many Features touch, and code with no tests.

It cannot edit a file or run your commands. It does not propose undoing an ADR without naming it and why it no longer holds.

### Say which files are source and tests

Name them in `factory.json`, as globs from the repo's root:

```json
{ "survey": { "sourceFiles": ["src/**/*.ts"], "testFiles": ["**/*.spec.ts"] } }
```

Without them, Nightjar guesses from common file extensions and test names, and says that it did.

## What it writes

- `.factory/plans/survey-<date>.md` is the Feature file of the top candidate.
- `.factory/plans/survey-<date>.json` holds every candidate and the measures. The Survey tab draws it.

Each Ticket of a candidate keeps the check green and changes no behaviour. Where the code has no tests, a test that pins today's behaviour comes first.

Nightjar drops a candidate that names no file it measured, or whose Feature file breaks the [Ticket contract](../ticket-contract.md). The terminal says which, and why. When no candidate is left, it says so and writes no Feature file.

## What it costs

A Survey is one session of at most $3 and 10 minutes, the Review's limits. It counts toward your [Daily limit](learn/spending-and-waiting.md), and does not start once the limit is reached.

## The Survey tab

The tab shows the newest Survey. Older ones stay as files in `.factory/plans/`.

- **The chart** places each measured file by its lines and its commits. Files to the top right are both large and busy. A hollow one has no test named after it. A number is a candidate, and links to its card. A key under the chart says the same.
- **A card** for each candidate says why it ranks there, and lists its files and Tickets.
- **The tables** list the large and busy files, the pairs that change together, and the files no test names.

### Make this the Feature

The button first says what it makes, such as **Make 1 Feature and 3 Tickets?** Press it again, and it makes them on your Tracker, as [`nightjar create`](reference/cli.md#nightjar-create) does. Escape calls it off. The card then links to the Feature. It works for any candidate, where [`--create`](reference/cli.md#nightjar-survey) makes only the top one.

- **It failed part way.** The card says what was made before it stopped. Close what you do not want on the Tracker, then press again.
- **It names a fault in `factory.json`.** Nothing was made. Fix the file and press again.
- **There is no button.** Your [Tracker module](../custom-adapters.md) cannot make Features, and the card says so.

Next: [Find a bug's cause](explore.md)
