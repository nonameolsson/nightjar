# Learn from failures: `nightjar retro`

A **Retro** reads the sessions of the last 30 days that failed or handed their work back to a person, and proposes changes to the repo's own guidance so later sessions fail less: `CODING_STANDARDS.md`, `CLAUDE.md` or `AGENTS.md`, a skill, a lint rule or check, or `factory.json`.

```bash
nightjar retro            # writes .factory/plans/retro-<date>.md for you to read
nightjar retro --create   # also makes that Feature on the Tracker, with no Signal
```

## What it reads

It runs the same checks a build does, then reads `.factory/runs.jsonl` for the failed sessions: a session that failed, asked questions, gave up or reported itself blocked. A pause and a person's stop do not count. It hands the latest 20 of them, each with the end of its transcript from `.factory/logs/`, to one session that only reads. That session runs with the review's tools and settings: no Edit, no Write, and only git's read commands. It may read the repo and every transcript, and it answers with a Feature file that groups its proposals by kind, the most severe first: the agent could not find something, a check would have caught it, a standard it broke, a CLAUDE.md too long to follow, a command it lacked, a session that did nothing, something it could not read. It prefers a lint rule or check to another sentence in CLAUDE.md, and never proposes loosening what a session may do.

## What it writes

Nightjar checks the file as `nightjar create` would and writes it to `.factory/plans/retro-<date>.md` (`-2`, `-3` for a later Retro on the same day, so an edited file is never written over). A file out of shape is still written, with each fault named, and the command exits 1. With `--create`, Nightjar makes the Feature through the Tracker as `nightjar create` does: the Feature carries no Signal until you assign it and give it the Go.

## What it costs

With no failed session in 30 days it says so, starts no session, and exits 0. The Retro costs one session of at most $3 and 10 minutes, the review's limits. Its cost is a line in `.factory/runs.jsonl` with step `retro`, so it counts against `dailyUsd`, and it does not start once the day's limit is reached. `--use-api-key`, `--profile`, `--model` and `--effort` work as they do for a build.

Next: [Limits](limits.md)
