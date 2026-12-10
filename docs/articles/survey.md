# Find code that is hard to change: `nightjar survey`

A **Survey** steps back from the Features and looks for code that has grown hard to change: a shallow module with a wide interface, logic split across files that always change together, a large file many Features touch, a module with no tests. It proposes one refactor of it as a Feature file, and changes no code.

```bash
nightjar survey            # writes .factory/plans/survey-<date>.md for you to read
nightjar survey src/ui     # looks at that folder (or file) only
nightjar survey --create   # also makes that Feature on the Tracker, with no Signal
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

One session that only reads gets the measures, and runs with the review's tools and settings: no Edit, no Write, and only git's read commands. It reads the code the measures point at, `docs/adr/`, `CODING_STANDARDS.md`, and `CLAUDE.md` or `AGENTS.md`, ranks the candidates, and writes a Feature file for the top one only: one refactor builds on one branch, and one candidate per draft pull request stays reviewable. The file's body says why that candidate was chosen, with the measures as evidence, then ranks the others, one line each, for the next Survey or for you. Its Tickets each keep the check green and change no behaviour, with a characterising test first where the code has none, and `**Model:**` and `**Effort:**` lines; the body names a Workflow only when one fits. It never proposes undoing a decision in `docs/adr/` without naming the ADR and why it no longer holds, and never proposes loosening what a session may do. When no candidate is worth a Feature it says why, writes no file, and exits 0.

To build the Feature it proposes as a refactor and nothing else, copy the [`refactor`](workflows.md#refactor-change-the-structure-prove-nothing-else-changed) Workflow into `factory.json` and add `**Workflow:** refactor` to the Feature's body.

The file is checked and written as a Retro's is ([Learn from failures](retro.md)), to `.factory/plans/survey-<date>.md`, and `--create` makes it on the Tracker with no Signal. Only a person starts a Survey: it has no schedule, and `--watch` never runs one. It costs one session of at most $3 and 10 minutes, the review's limits, and its cost is a line in `.factory/runs.jsonl` with step `survey`, so it counts against `dailyUsd` and does not start once the day's limit is reached. `nightjar ui` shows it as a session on no Feature. `--use-api-key`, `--profile`, `--model` and `--effort` work as they do for a build.

Next: [Limits](limits.md)
