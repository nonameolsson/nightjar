# The `.factory/` folder

What Nightjar keeps on disk in each repo, and where its worktrees live.

Add `.factory/` to the repo's `.gitignore`. Nightjar never touches your checkout: it builds in worktrees under `~/.nightjar/worktrees/`, with one base worktree per repo, `.base`, where a [Base run](red-check.md) checks a base commit.

A Feature's folder there that git no longer knows as a worktree (its `.git` file is gone, as when `git worktree remove --force` ran while a Build wrote in it) does not stop the next Build. Nightjar moves the folder whole to `~/.nightjar/worktrees/<repo>-<hash>/.set-aside/<folder>-<time>`, says so in the run's output, and makes the worktree again from the branch. Delete the set-aside folder when you no longer need it.

## The run

- **`status.json`**: what Nightjar is doing now and what it did last. It is rewritten at every change. With a [Login pool](unattended.md#use-more-than-one-claude-login) it holds each login, with its account and its Pause, and the login of each running Session. A file from an older Nightjar lacks these, and still reads.
- **`base-runs.json`**: the run's Base runs, one per base commit, while the run lasts.
- **`replies.json`**: each reply [`nightjar ui`](reference/cli.md#nightjar-ui)'s Send posted on a Feature's Open issues, so its page says it was sent ([The Logbook](logbook.md#when-a-build-hands-a-feature-back-and-when-it-merges)).
- **`logbook/<id>.jsonl`**: each Feature's Logbook, the decisions Nightjar made between its Sessions ([The Logbook](logbook.md)).
- **`logs/`**: each Session's Transcript, what Claude Code printed. Its first line is Nightjar's own (`"type": "nightjar"`) and holds the prompt, since Claude Code does not print it.

## `runs.jsonl`, the ledger

One line per Session, with its outcome in words, its cost and its effort. Its `end` says how the Session ended: `done`, `failed`, `paused`, `stopped`, `questions` or `gaveUp`. A line written before `end` existed has none. With a [Login pool](unattended.md#use-more-than-one-claude-login), its `login` is the login the Session ran on, as you wrote it in `profiles`.

Each line also holds a `fingerprint` of the setup its Session ran under. It names the model, the effort and Nightjar's version, with a hash of the Workflow and of each guidance file. Its `own` holds the model and effort `factory.json` gives the Review, the Preflight and the Verifier. [Measures](measures.md#see-whether-a-change-helped) compares the Builds before and after a change to it. A line written by an older Nightjar has none, and reads as unknown.

A Quick round or a fix round resumes the Session it mends, and gets a line of its own with only what that round spent. Claude Code reports a resumed Session's whole cost so far, so Nightjar takes the round's own use from its result line (`model_usage_since_last_result`). With a Claude Code that does not give it, Nightjar subtracts what the Transcript last reported. A round's `--max-budget-usd` is the round's own.

A ledger written before this counts each round's Session again. [`nightjar repair-ledger`](diagnose.md#repair-an-older-ledger-nightjar-repair-ledger) repairs it.

## Measures, Retros and Surveys

- **`measures.json`**: what the Code host last said of each pull request opened in the last 180 days: merged or not, when, and its commits. [`nightjar ui`](reference/cli.md#nightjar-ui) writes it at most once an hour for its [Measures](measures.md) tab, and [`nightjar retro`](reference/cli.md#nightjar-retro) before its Session, for the Corrections.
- **`plans/retro-<date>.md`**: the Feature file a Retro proposes ([Learn from failures](retro.md)).
- **`retros/retro-<date>.json`**: what each Retro found, whether it proposed a change or not. It holds the summary, each piece of evidence with its category, the proposals, the For Nightjar text, the Feature made from it, and whether the last merged Retro Feature helped.
- **`plans/survey-<date>.md`**: the Feature file of the top candidate a Survey proposes ([Find code that is hard to change](survey.md)).
- **`plans/survey-<date>.json`**: what a Survey measured (each file's lines and recent commits, whether a test names it, and which files change together), its Session's summary and cost, and every candidate it kept, best first, with its title, kind, files, why, ADR and Feature file. It is written whenever the Session answers, even when it proposes nothing.
