# Find code that is hard to change: `nightjar survey`

Sometimes you want an answer before you spend: which code has grown hard to change? A **Survey** steps back from the Features, ranks up to five refactors of that code, each as a [Feature](learn/features-and-tickets.md) file of its own, and changes no code.

It looks for a shallow module with a wide interface, logic split across files that always change together, a large file many Features touch, and a module with no tests.

```bash
nightjar survey            # writes the top one to .factory/plans/survey-<date>.md for you to read
nightjar survey src/ui     # looks at that folder (or file) only
nightjar survey --create   # also makes the top one on the Tracker, with no Signal
```

It runs the same checks a build does, then measures the repo from git alone, with no parser, so it works in any language:

- the largest tracked text files, by lines (lock files, binary files and files over 1 MB left out);
- the files changed most in the last 90 days, by commits;
- the pairs of files that changed together in at least 3 of those commits;
- the source files whose name no test file's path holds;
- the decisions in `docs/adr/`, by title.

Which files are source and which are tests is yours to say in `factory.json`, as globs relative to the repo's root:

```json
{ "survey": { "sourceFiles": ["src/**/*.ts"], "testFiles": ["**/*.spec.ts"] } }
```

Leave either out and Nightjar guesses it from common extensions (`.ts`, `.py`, `.go` and the like) and test names (a `test`, `tests`, `spec`, `specs` or `__tests__` part of the path), and says so: on the terminal, and to the session, which then reads that list as a hint.

Merges, and commits that touch more than 30 files (a rename, a format run), count for nothing. `PATH` narrows the measures, and the session's focus, to the tracked files under that folder or file, from where you run the command. A path outside the repo, or one git tracks no file under, is refused with exit code 2 before any session.

One session that only reads gets the measures, and runs with the review's tools and settings: no Edit, no Write, and only git's read commands. It reads the code the measures point at, `docs/adr/`, `CODING_STANDARDS.md`, and `CLAUDE.md` or `AGENTS.md`, and ranks every candidate worth a Feature, at most five, best first. Each candidate has a title, a kind (logic split across files, shallow module, no tests at a boundary, large file, or other), the files it is about, why it ranks there, the ADR it keeps or names as no longer holding (or none), and a Feature file of its own: one refactor builds on one branch, and one candidate per draft pull request stays reviewable. A Feature file's body says why its candidate is worth a refactor, with the measures as evidence. Its Tickets each keep the check green and change no behaviour, with a characterising test first where the code has none, and `**Model:**` and `**Effort:**` lines; the body names a Workflow only when one fits. It never proposes undoing a decision in `docs/adr/` without naming the ADR and why it no longer holds, and never proposes loosening what a session may do.

Nightjar then checks each candidate against what it measured. A file the measures do not hold is left out of the candidate's files, and the terminal says so. A candidate left with no file, or whose Feature file [`nightjar create`](reference/cli.md#nightjar-create) would refuse, is dropped, and the terminal names it and why. When no candidate is worth a Feature, or Nightjar drops every one, the Survey says why, writes no Feature file, and exits 0.

To build the Feature it proposes as a refactor and nothing else, copy the [`refactor`](workflows.md#refactor-change-the-structure-prove-nothing-else-changed) Workflow into `factory.json` and add `**Workflow:** refactor` to the Feature's body.

The top candidate Nightjar kept is the Feature file, written as a Retro's is ([Learn from failures](retro.md)) to `.factory/plans/survey-<date>.md`, and `--create` makes it on the Tracker with no Signal. Every candidate it kept, the top one included, is in `.factory/plans/survey-<date>.json` beside it, with what it measured. Only a person starts a Survey: it has no schedule, and [`--watch`](reference/cli.md#nightjar-build) never runs one. It costs one session of at most $3 and 10 minutes, the review's limits, and its cost is a line in `.factory/runs.jsonl` with step `survey`, so it counts against `dailyUsd` and does not start once the day's limit is reached. [`nightjar ui`](reference/cli.md#nightjar-ui) shows it as a session on no Feature. `--use-api-key`, `--profile`, `--model` and `--effort` work as they do for a build.

## The Survey tab

[`nightjar ui`](reference/cli.md#nightjar-ui) shows the newest Survey on its **Survey** tab ([`/#survey`](reference/cli.md#survey)), after Measures, and draws it again when a new one is written while the page is open; older Surveys stay as files in `.factory/plans/`. Nightjar draws every figure from the Survey's file, and the session wrote only the words, which show as text, never as markup.

- **The head**: what was surveyed (the whole repo, or `PATH`), the window in days, when, what it cost, how many files were measured and how many candidates there are, then the session's summary.
- **The scatter**: every measured file by its lines across, on a log scale, and its commits in the window up, with a dashed line at each median. A file no test names is drawn hollow. Each candidate's files are discs numbered by its rank, and a number links to that candidate's card. Any other file a test names is a plain dot. A screen reader hears a sentence of what it shows.
- **A card per candidate**, in the session's order: its rank, title and kind, why it ranks there, the ADR it keeps or names as no longer holding, a row per file (its lines, its commits, whether a test names it, and the file it changed with most and in how many commits), its Tickets, folded, as its Feature file names them, and **Make this the Feature**.
- **The measures as tables**: the files over both medians (large and busy), the pairs that change together, and the files no test names, at most 20 rows each.

With no Survey yet, the tab says so and names [`nightjar survey`](reference/cli.md#nightjar-survey); when the newest file cannot be read, it says why.

### Make this the Feature

You pick which candidate is built; Nightjar never does. **Make this the Feature** on a card makes that candidate's Feature file a Feature and its Tickets on the Tracker `factory.json` names, as [`nightjar create`](reference/cli.md#nightjar-create) would: each Ticket marked ready, linked to its blockers, and the Feature with no Signal and assigned to no one, so nothing builds until you give it the Go. It is any candidate's, not only the top one's, which is all `--create` makes.

The page makes the Feature only when you press the button, and refuses a request from another site, as the Fleet's actions do. The request names the Survey and the candidate's rank, never a file: the page reads the Feature file from the Survey's own file, checks it as [`nightjar create`](reference/cli.md#nightjar-create) does (a `**Workflow:**` line must name a Workflow `factory.json` has), and refuses a rank the Survey does not hold. The Feature made is recorded in `.factory/plans/survey-<date>.json`, and the card then links it on the Tracker in place of the button; a second press for that candidate is refused. Only the newest Survey's candidates can be made, as only it shows.

When the Tracker fails part way, the card says so in words, with what was made before it, and nothing is recorded, so the button stays. Nothing made is undone: close what you do not want on the Tracker before you press again. A Tracker that cannot make a Feature (a [Tracker module](../custom-adapters.md) without `createFeature`, `createTicket` and `block`) gets no button, and each card says why.

Each press reads `factory.json` afresh, so a fault in it, such as a value out of range, refuses the press with nothing made, and the card names the key, the value it has and the value to set. Fix the file and press again; there is nothing to restart. A running [`--watch`](reference/cli.md#nightjar-build) keeps the `factory.json` it started with, so it can go on building while the page refuses the file, and it refuses that file the next time it starts.

Next: [Limits](limits.md)
