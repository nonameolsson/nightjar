# Diagnose a stuck Feature: `nightjar diagnose`

A Feature has stopped three times, and the reason is spread over its ticket, its pull request, its Logbook and a transcript. [`nightjar diagnose`](reference/cli.md#nightjar-diagnose) prints all of it as one **Case file**, a Markdown document to paste into a conversation with Claude Code, once you know [why a build stopped](learn/the-cause.md) and [how to watch it](learn/watching.md).

A Feature is stuck when it is stopped, handed back, red, or left on the working Signal. The Case file holds what Nightjar knows of it, from this machine and from the Tracker and the Code host, in place of a ticket, a pull request, a Logbook and a transcript pasted one at a time.

```bash
nightjar diagnose 42                 # print the Case file of Feature 42
nightjar diagnose 42 --out case.md   # write it to case.md, and print the file's path
nightjar diagnose 42 --offline       # make no Tracker or Code host call
```

Like [`nightjar logbook`](reference/cli.md#nightjar-logbook), it runs from anywhere inside the repo. It reads `.factory/` and the Feature's worktree and branch with git on this machine, which needs no login and fetches nothing; and, through the Tracker and Code host in `factory.json`, the Feature, its Tickets, its comments and its pull request, which need the login a build needs. Those reads only read. A read that fails (a missing login, a Tracker that is down, no `factory.json`) writes `could not read: <reason>` in its place, every other section still prints, and the command still exits 0. [`--offline`](reference/cli.md#nightjar-diagnose) makes no Tracker or Code host call at all, so a Case file can be made without a network, or when the login is the problem, and says so in the `Tracker` and `Pull request` sections. It posts nothing anywhere; where the Case file goes is up to you.

Its sections are level-2 headings, always these, in this order; a section with nothing to say says so in one line:

| Section | What it holds |
| --- | --- |
| `Where it stands` | First, with the Tracker and Code host read, whether the Feature is closed and whether a pull request of its branch merged. Then the latest Build's state and why (as the Fleet shows it), whether the last run here ended or was left with no live process, and with the Tracker read whether that makes it a Stranded Feature (with [`--offline`](reference/cli.md#nightjar-diagnose) or a failed read it says it cannot tell), the last thing that run recorded, the Slot that holds the Feature now, and whether the run is running or paused |
| `Logbook` | The Feature's Logbook, as [`nightjar logbook 42`](reference/cli.md#nightjar-logbook) prints it |
| `Last gate report` | The last gate report a fix round or Quick round was handed, whole |
| `Refused calls` | Each tool call a session's settings refused, with its session |
| `Failed Sessions` | The end of the transcript of the three latest sessions that failed or were handed back, latest first |
| `Faults` | Each fault that stopped a build, with where it happened and its stack trace |
| `Cost` | The Feature's cost and each session's outcome, from `.factory/runs.jsonl` |
| `Worktree` | The worktree's path, head, commits not on the remote branch, `-attempt-*` side branches and uncommitted files, or that it is missing |
| `Branch` | The branch against the remote base as last fetched: their merge-base, how many commits the base has moved since, and how many the branch holds; and, from the Code host, whether a pull request of the branch already merged |
| `Tracker` | The Feature's Signals and assignees; its Status note in full; Nightjar's latest comments on it (the last five, each hand-back with its Next step), quoted; and each Ticket with its Signals, its blocking links and whether its commit is on the branch (its `Factory-Ticket` trailer, on the pull request's commits or on the branch in git here) |
| `Pull request` | The pull request's link, whether it is open (a draft, or out of draft) or merged, and its commits with their `Factory-` trailers; a commit with none is a person's |
| `Versions` | Nightjar's and Node's |

It is safe to paste: GitHub tokens (`ghp_`, `gho_`, `ghs_`, `github_pat_`), Anthropic keys (`sk-ant-`), credentials in a URL (such as an Azure DevOps PAT) and `Authorization:` and `Bearer` values become `[redacted]`, and your home folder is written `~`. Each section has its own share of the cap; a section cut to its share says how much was left out and the command that shows it whole, such as [`nightjar logbook --session SESSION_ID --full`](reference/cli.md#nightjar-logbook) for a transcript.

Nightjar's own comments are told apart from people's by the marks it writes: the Status note opens with its hidden marker, and every other comment of Nightjar's ends with the `_Built by [Nightjar](…)._` signature, whose link leads to the page that explains the comment (a comment from before that link says `_Built by Nightjar._`, and counts as Nightjar's too). A comment by a person is counted and left out. The Case file asks only what a Tracker and a Code host must answer, and the optional methods it reads with are `pullState`, `nightjarDrafts` (to tell a draft from a pull request taken out of draft) and `mergedPulls`; an Adapter without one gets a line saying so in its place, and the rest of the section prints. The `Tracker` and `Pull request` sections are capped like the others and cleaned the same way.

[`nightjar diagnose`](reference/cli.md#nightjar-diagnose) for a Feature nothing was recorded for on this machine prints a message and exits 1; a wrong argument exits 2.

Working from [`nightjar ui`](reference/cli.md#nightjar-ui) instead, press **Copy Case file** on the Feature's page: it copies the Case file [`nightjar diagnose 42`](reference/cli.md#nightjar-diagnose) would print, with the Tracker and the Code host the page holds, so you need no terminal. The page serves it at `/features/42/case-file.md`.

## Repair an older ledger: `nightjar repair-ledger`

Before Nightjar recorded a resumed round's own spend, each Quick round and fix round wrote the whole session's cost so far on its line of `.factory/runs.jsonl`, so the ledger counted the build's dollars again for every round. The daily limit, the cost on a pull request, the Fleet and Measures read those lines. Run this once in each repo Nightjar built in, with no run going there:

```bash
nightjar repair-ledger --dry-run
```

It prints each line it would change (its time, step, session, and the dollars before and after) and what the ledger would sum, and changes nothing. Without `--dry-run` it rewrites those lines and keeps the ledger as it was beside it, as `.factory/runs.jsonl.<UTC time>.bak`. It reads what each run reported from the session's Transcript in `.factory/logs/`, so it changes only lines whose Transcript is there; it names any resumed session whose Transcript is gone, and leaves its lines as they are. A line already at its round's own spend is left alone, so running it again changes nothing. It refuses while a run is going in the repo, which writes to the ledger. What was read from the ledger before stays as it was: a pull request description already posted, and the `spent` of a Logbook decision that fix rounds stopped at their cap.
