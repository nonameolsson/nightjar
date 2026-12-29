# The `.factory/` folder

Find what Nightjar keeps on your disk: what each file holds, and where it builds.

Nightjar keeps its files in a `.factory/` folder in each repo. Add `.factory/` to the repo's `.gitignore`, as the files are for your machine only.

## Where Nightjar builds

Nightjar never touches your own checkout. It builds in separate copies of the repo (git worktrees) under `~/.nightjar/worktrees/`. One more copy per repo, `.base`, is for a [Base run](red-check.md), which checks the code as it was before the Feature.

**If a worktree breaks**, the next build repairs it. This can happen when someone removes it with `git worktree remove --force` while a build writes in it. Nightjar moves the broken folder aside, makes a new worktree from the branch, and says so in the terminal.

You find the old folder at `~/.nightjar/worktrees/<repo>-<hash>/.set-aside/<folder>-<time>`. Delete it when you no longer need it.

## The run

| File in `.factory/` | What it holds |
| --- | --- |
| `status.json` | What Nightjar is doing now, and what it did last. With a [Login pool](unattended.md#use-more-than-one-claude-login), it also says which logins are paused and which one each Session uses. |
| `base-runs.json` | The results of the run's Base runs. It is there only while the run lasts. |
| `replies.json` | The answers you sent from [`nightjar ui`](reference/cli.md#nightjar-ui) on a Feature's Open issues, so the page can show them as sent. |
| `logbook/<id>.jsonl` | One Feature's [Logbook](logbook.md): what Nightjar decided, step by step. |
| `logs/` | The Transcript of each Session: the prompt Nightjar gave, on the first line, then all that Claude Code printed. |

## `runs.jsonl`, the ledger

The ledger lists every Session with what it cost. Nightjar reads it to keep [your daily limit](settings.md#money). Each Session has one line. These are the fields you may want:

| Field | What it says |
| --- | --- |
| `end` | How the Session ended: `done`, `failed`, `paused`, `stopped`, `questions` or `gaveUp`. |
| `login` | With a [Login pool](unattended.md#use-more-than-one-claude-login), the login it ran on, as you wrote it in `profiles`. |
| `fingerprint` | The setup it ran with: the model, the effort, Nightjar's version, the Workflow and your guidance files. [Measures](measures.md#see-whether-a-change-helped) uses it to compare builds before and after you change something. |

The line also holds the outcome in words, the cost and the effort. Lines from an older Nightjar can lack some of these fields, and still work.

**When a Session goes on for another round**, such as a fix after a red check, that round gets a line of its own with only its own cost. An older Nightjar counted some costs twice: see [Repair an older ledger](diagnose.md#repair-an-older-ledger-nightjar-repair-ledger).

## Measures, Retros and Surveys

| File in `.factory/` | What it holds |
| --- | --- |
| `measures.json` | The pull requests of the last 180 days: whether each was merged, when, and its commits. [`nightjar ui`](reference/cli.md#nightjar-ui) updates it at most once an hour for [Measures](measures.md), and [`nightjar retro`](reference/cli.md#nightjar-retro) updates it when it starts. |
| `plans/retro-<date>.md` | The Feature file that a [Retro](retro.md) proposes. |
| `retros/retro-<date>.json` | What the Retro found, with its evidence and proposals. It also says whether the last Retro's Feature helped. |
| `plans/survey-<date>.md` | The Feature file for the best candidate of a [Survey](survey.md). |
| `plans/survey-<date>.json` | Everything the Survey measured, what it cost, and each candidate, best first. It is there even when the Survey proposes nothing. |
| `plans/shortlist-<date>.json` | What a [Shortlist](shortlist.md) said to do next, and how each issue it names stood then. |
| `shortlist/issues/` | Each open issue with its comments, as the last Shortlist read it. The next one writes them again. |
