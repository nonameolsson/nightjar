# Troubleshooting

Something stopped, or nothing started. Start here.

## First: run `doctor`

```bash
nightjar doctor
```

It checks your machine, your sign-ins and `factory.json`, and lists the Features it would build, without building anything. Every line is `ok`, `FAIL` (with how to fix it) or `skip`. Fix the `FAIL` lines from the top.

To check one Feature's Tickets:

```bash
nightjar doctor 42
```

## Nightjar won't start

| You see                                     | Do this                                                                 |
| ------------------------------------------- | ----------------------------------------------------------------------- |
| It refuses because `ANTHROPIC_API_KEY` is set | Unset it, or pass `--use-api-key` to pay through the API on purpose. |
| `sandbox` fails (Linux, WSL2)               | Install `bubblewrap` and `socat`.                                       |
| It says Windows is not supported            | Use WSL2. Native Windows and WSL1 can't run Claude Code's sandbox.      |
| It stops because git can't sign             | Unlock your signing key (for example, start your GPG or SSH agent).     |
| A field in `factory.json` is wrong          | The message names it. Fix it and run `doctor` again.                    |

## A Feature isn't being built

Check, on the Tracker:

- Is the Feature **assigned to you**?
- Does the **Feature** (not a Ticket) carry the Go, `factory-go`?
- Does each Ticket carry `ready-for-agent`?
- Is a Ticket blocked by something outside the Feature that is still open? It waits until that is closed. `nightjar doctor 42` names the Feature it waits on, that Feature's pull request, where it stands, and what to do next. See [A Feature that waits on another Feature](#a-feature-that-waits-on-another-feature).
- Did you stop a run earlier? Nightjar takes the Go off when it starts a Feature: put it back.

`nightjar doctor` lists what it would build, and `nightjar doctor 42` says what a Feature's Tickets lack.

## A Feature that waits on another Feature

A Ticket blocked by an open Ticket of another Feature waits for that Feature, its **Blocking Feature**, to merge its pull request, which closes the Ticket. A Ticket blocked by a Feature itself waits for that Feature to close.

- **Every open Ticket waits.** Nightjar hands the Feature back with `needs-info` as soon as it takes it, before it makes a worktree, runs setup or the Preflight, or starts a Session, so it spends nothing. Its comment and Status note open with the cause, such as "Waits on Feature #471, which has no Go and no pull request yet.", and name every Blocking Feature when there are several. It does not keep the Go and does not take the Feature again by itself: give it the Go once the Blocking Feature merged.
- **Only a later Ticket waits.** Nightjar builds every Ticket before it, and its Status note says from the start where the build stops: "The build stops at #511, which waits on Feature #471, …". The draft pull request holds what was built.

Each waiting Ticket's line, in the comment, the Status note and the draft pull request's Waiting section, names the blocking Ticket, its Blocking Feature, that Feature's pull request (linked) or "no pull request yet", where it stands, and the Next step that fits:

| Where the Blocking Feature stands | Next step |
| --- | --- |
| no Go yet | give it the Go |
| queued | wait for it, then give the Go again |
| draft open | merge its pull request, then give the Go again |
| waits on a person | see to it |
| merged, but the blocking Ticket still open | close that Ticket, then give the Go again |
| the blocking Ticket has no Feature | close that Ticket, then give the Go again |

Only the first level is read: what the Blocking Feature itself waits on, open it to see. A Tracker module without `featureOf` ([Another Tracker or Code host](another-tracker.md)) gets the same early hand-back, and its lines name only the blocking Ticket.

## A Ticket came back with `needs-info`

Read Nightjar's comment on it: it ends with a **Next step**. Common reasons:

- **No acceptance criteria.** Add an `Acceptance criteria` checklist to the Ticket.
- **The agent had a question.** Answer it in a comment.
- **The check stayed red.** Read the pull request: it shows the failing tests.

Then take `needs-info` off, put `ready-for-agent` back on the Ticket, and give the Feature the Go again.

## A Feature stopped because GitHub or the network was unreachable

Nothing in the Feature is wrong, and you need not do anything yet: Nightjar tries it again by itself. A build that stops on a **passing fault** (the network, a service that is overloaded or unreachable) gets the Go back, a Status note that says **Paused** until its next try, and a comment that names the fault and the time. It takes the Feature again on its own, 5 and then 15 minutes later, three tries in all.

In `nightjar ui`, the Feature is not in **Your move**. **Running** lists it beside the Queue with its Cause, **Passing fault**, the fault's first line, the try that comes (`next try 2 of 3`) and a countdown, and the Board's Queue shows the same line. Its Logbook page (`/features/42`) lists each try with its fault.

If the third try stops on a passing fault too, the Feature gets `needs-info` and lands in Your move under **Passing fault**, and its comment says the tries ran out. The outage is lasting: check that the machine can reach GitHub, then give the Go again. To build a Feature before its next try, run `nightjar 42`; to stop the retries, take the Go off.

## The check stayed red after a Ticket

The Feature gets `needs-info` and a comment that opens **The check still fails after Ticket #N**, then says why Nightjar stopped its fix rounds: it ran all of them, a round left the same failure as before, or the money cap was reached. Under **What failed** it names the check command, the branch and the failing tests, and quotes the end of the output; the pull request holds more.

Do what its **Next step** says: run the check on that branch yourself, fix what fails, and push the fix to the branch. Then take `needs-info` off the Feature and give it the Go. Nightjar takes in your push and goes on from there.

## The check fails on every Ticket

Run your check yourself on a clean checkout. If it fails there, Nightjar can't make it pass either. Fix it first, then give the Go again.

A draft with a "Red on the base too" section is this case: Nightjar ran the check on the base commit, and it fails the same tests there. The Feature kept building, and stays incomplete until the base is fixed.

## The agent couldn't run a command

To see which commands were refused, run `nightjar logbook 42`: each refused call has a `refused:` line under its session. In `nightjar ui`, the session's page has a **Refused** field, and the call is tagged refused in the transcript ([Refused tool calls](logbook.md#refused-tool-calls)).

- **An install, such as `npm install`.** The agent has no network. Put installs in `setup` ([Configure](configure.md#setup-install-what-the-build-needs)).
- **A test command with a file name.** `npm test` allows only exactly `npm test`. Add `npm test *` to `allowedCommands`.

## My comments are ignored

Only comments from people with write access (or on the `trusted` list in `factory.json`) reach the agent. On Azure DevOps, that means the project's Contributors.

## Nothing is happening, and the terminal says it paused

The daily limit (or your Claude plan's limit) was reached. Nightjar waits and carries on by itself. Raise `dailyUsd` in your own settings if you want it to do more each day ([Your own settings](settings.md)).

If it says the Claude Code login **failed to authenticate**, your login expired or was signed out. Nightjar left the labels as they were. A `--watch` run stops on it rather than trying again every 30 minutes. Sign in again with `claude auth login`, then start Nightjar again. For unattended runs, see [Keep the login for unattended runs](run.md#keep-the-login-for-unattended-runs).

## The costs look about twice what they should

A Nightjar from before the fix recorded each Quick round and fix round at the whole session's cost so far, so the ledger counted a build's dollars again for every round. Repair the ledger once in each repo, with no run going there: `nightjar repair-ledger --dry-run` shows what it would change, and `nightjar repair-ledger` changes it, keeping the old file beside it ([Repair an older ledger](#repair-an-older-ledger-nightjar-repair-ledger) has the details).

## Still stuck?

Read what happened, step by step:

```bash
nightjar logbook 42
```

Or open `nightjar ui` and click the Feature ([The Logbook](logbook.md)).

To ask Claude Code why, give it the Feature's Case file, one Markdown document of everything Nightjar knows of the Feature (this machine's Logbook, transcripts and gate report, and what the Tracker and the Code host say of its Signals, Tickets and pull request), rather than pasting them one at a time:

```bash
nightjar diagnose 42 --out case.md
```

With the `nightjar` plugin, `/nightjar:diagnose 42` in Claude Code does this for you: on the machine that builds it takes the Case file from the `case_file` tool of `nightjar mcp`, or runs `nightjar diagnose 42` itself, and in a cloud session it asks you for the file. Without the plugin, `nightjar init --skills` copies it as `nightjar-diagnose`.

In `nightjar ui`, the same Case file is one press away: open the Feature's page and press **Copy Case file** at the top, then paste it into the conversation. The button reads "Copying…" while it works, then "Copied"; if your browser refuses the copy, the page shows the text selected, so press Ctrl+C (Cmd+C on a Mac). It needs no terminal, and it holds the same sections as `nightjar diagnose 42` ([A Feature's page](ui.md#a-features-page-copy-case-file)).

If the Tracker or your login is the trouble, `--offline` makes the Case file without calling either. Tokens and your home folder are taken out, and it is capped near 60 KB, so paste or attach it as it is. Every section and rule of the Case file is below.

## Diagnose a stuck Feature: `nightjar diagnose`

When a Feature is stuck (stopped, handed back, red, or left on the working Signal), `nightjar diagnose` prints its **Case file**: one Markdown document with everything Nightjar knows of it, from this machine and from the Tracker and the Code host, to paste into a conversation with Claude Code in place of a ticket, a pull request, a Logbook and a transcript pasted one at a time.

```bash
nightjar diagnose 42                 # print the Case file of Feature 42
nightjar diagnose 42 --out case.md   # write it to case.md, and print the file's path
nightjar diagnose 42 --offline       # make no Tracker or Code host call
```

Like `nightjar logbook`, it runs from anywhere inside the repo. It reads `.factory/` and the Feature's worktree and branch with git on this machine, which needs no login and fetches nothing; and, through the Tracker and Code host in `factory.json`, the Feature, its Tickets, its comments and its pull request, which need the login a build needs. Those reads only read. A read that fails (a missing login, a Tracker that is down, no `factory.json`) writes `could not read: <reason>` in its place, every other section still prints, and the command still exits 0. `--offline` makes no Tracker or Code host call at all, so a Case file can be made without a network, or when the login is the problem, and says so in the `Tracker` and `Pull request` sections. It posts nothing anywhere; where the Case file goes is up to you.

Its sections are level-2 headings, always these, in this order; a section with nothing to say says so in one line:

| Section | What it holds |
| --- | --- |
| `Where it stands` | First, with the Tracker and Code host read, whether the Feature is closed and whether a pull request of its branch merged. Then the latest Build's state and why (as the Fleet shows it), whether the last run here ended or was left with no live process, and with the Tracker read whether that makes it a Stranded Feature (with `--offline` or a failed read it says it cannot tell), the last thing that run recorded, the Slot that holds the Feature now, and whether the run is running or paused |
| `Logbook` | The Feature's Logbook, as `nightjar logbook 42` prints it |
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

It is safe to paste: GitHub tokens (`ghp_`, `gho_`, `ghs_`, `github_pat_`), Anthropic keys (`sk-ant-`), credentials in a URL (such as an Azure DevOps PAT) and `Authorization:` and `Bearer` values become `[redacted]`, and your home folder is written `~`. Each section has its own share of the cap; a section cut to its share says how much was left out and the command that shows it whole, such as `nightjar logbook --session SESSION_ID --full` for a transcript.

Nightjar's own comments are told apart from people's by the marks it writes: the Status note opens with its hidden marker, and every other comment of Nightjar's ends with the `_Built by Nightjar._` signature. A comment by a person is counted and left out. The Case file asks only what a Tracker and a Code host must answer, and the optional methods it reads with are `pullState`, `nightjarDrafts` (to tell a draft from a pull request taken out of draft) and `mergedPulls`; an Adapter without one gets a line saying so in its place, and the rest of the section prints. The `Tracker` and `Pull request` sections are capped like the others and cleaned the same way.

`nightjar diagnose` for a Feature nothing was recorded for on this machine prints a message and exits 1; a wrong argument exits 2.

Working from `nightjar ui` instead, press **Copy Case file** on the Feature's page: it copies the Case file `nightjar diagnose 42` would print, with the Tracker and the Code host the page holds, so you need no terminal. The page serves it at `/features/42/case-file.md`.

## Repair an older ledger: `nightjar repair-ledger`

Before Nightjar recorded a resumed round's own spend, each Quick round and fix round wrote the whole session's cost so far on its line of `.factory/runs.jsonl`, so the ledger counted the build's dollars again for every round. The daily limit, the cost on a pull request, the Fleet and Measures read those lines. Run this once in each repo Nightjar built in, with no run going there:

```bash
nightjar repair-ledger --dry-run
```

It prints each line it would change (its time, step, session, and the dollars before and after) and what the ledger would sum, and changes nothing. Without `--dry-run` it rewrites those lines and keeps the ledger as it was beside it, as `.factory/runs.jsonl.<UTC time>.bak`. It reads what each run reported from the session's Transcript in `.factory/logs/`, so it changes only lines whose Transcript is there; it names any resumed session whose Transcript is gone, and leaves its lines as they are. A line already at its round's own spend is left alone, so running it again changes nothing. It refuses while a run is going in the repo, which writes to the ledger. What was read from the ledger before stays as it was: a pull request description already posted, and the `spent` of a Logbook decision that fix rounds stopped at their cap.
