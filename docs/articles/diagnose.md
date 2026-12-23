# Diagnose a stuck Feature: `nightjar diagnose`

A Feature has stopped, and the reason is spread over its Tickets, its pull request, its Logbook and a transcript. [`nightjar diagnose`](reference/cli.md#nightjar-diagnose) puts all of it in one **Case file**, a Markdown document to paste into a conversation with Claude Code.

```bash
nightjar diagnose 42                 # print the Case file of Feature 42
nightjar diagnose 42 --out case.md   # write it to case.md, and print the file's path
nightjar diagnose 42 --offline       # make no Tracker or Code host call
```

## Find out why it stopped

1. Run the command on the machine that builds the Feature, from anywhere inside the repo. In [`nightjar ui`](reference/cli.md#nightjar-ui), press **Copy Case file** on the Feature's page instead.
2. Paste the Case file into a conversation with Claude Code, and ask why the Feature stopped.
3. Fix the cause, then [give the Go](the-go.md) again.

To read it yourself, start with `Where it stands`. [Why a build stopped](learn/the-cause.md) explains each Cause.

The command changes nothing and posts nothing. If it cannot read something, such as a Tracker you are not signed in to, it writes `could not read: <reason>` there and goes on. Use [`--offline`](reference/cli.md#nightjar-diagnose) when the login or the network is the problem.

## What the Case file holds

It always has these sections, in this order. An empty one says so.

| Section | What it holds |
| --- | --- |
| `Where it stands` | The latest Build's state and why, and whether the Feature is closed, merged, running or [Stranded](learn/the-cause.md) |
| `Logbook` | What [`nightjar logbook 42`](reference/cli.md#nightjar-logbook) prints |
| `Last gate report` | The last failing check a fix round was given, whole |
| `Refused calls` | Each Tool call a Session's settings refused |
| `Failed Sessions` | How the three latest failed Sessions ended |
| `Faults` | Each fault that stopped a build, with its stack trace |
| `Cost` | What the Feature cost, Session by Session |
| `Worktree` | Its path, and any work that is not pushed or not committed |
| `Branch` | How far the branch and its base have moved apart |
| `Tracker` | The Feature's Signals, Status note and Tickets, with Nightjar's latest comments |
| `Pull request` | Its state and commits, and which commits are a person's |
| `Versions` | Nightjar's and Node's |

A long section is cut. It says how much was left out, and the command that shows it whole.

## Is it safe to paste?

Nightjar replaces GitHub tokens, Anthropic keys, credentials in a URL and `Authorization:` values with `[redacted]`. Your home folder is written `~`. People's comments are counted and left out.

It knows those kinds of secret only. The file still holds parts of your code and your build's output, so read it before you share it outside your team.

## Repair an older ledger: `nightjar repair-ledger`

An older Nightjar counted a build's cost again for each Quick round and fix round. The Daily limit, Measures and the Fleet then show too much. Run this once in each repo it built in, with no run going:

```bash
nightjar repair-ledger --dry-run
```

It lists each line it would change and the new total. Run it again without `--dry-run` to rewrite the ledger. The old one is kept beside it, as `.factory/runs.jsonl.<UTC time>.bak`.

It needs each Session's Transcript in `.factory/logs/`, and leaves a line alone when its Transcript is gone. It does not change the cost in a pull request that is already posted. Running it twice does no harm.
