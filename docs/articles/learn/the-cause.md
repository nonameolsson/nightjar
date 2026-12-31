# Why a build stopped: the Cause

"Failed" tells you nothing. You need to know whose move it is, and what the move is.

You open a Feature that stopped overnight. Maybe a Ticket was unclear. Maybe the code broke. Maybe the machine that ran Nightjar ran out of disk.

Each needs a different move from you, in a different place. A red mark that only says "failed" sends you digging to find out which.

So every time Nightjar hands work back, it names why, in words from a short, fixed list. You read one line and know where to go.

## The Cause: why it waits on you

Every hand-back records its **Cause**: why the Feature or Ticket now waits on you. Each Cause has a label, such as **Check failed**, and a move: one sentence that says what to do.

Nightjar picks the Cause where it hands back, from what it knows there. It never guesses it later from the reason's words. So one kind of stop always reads as one Cause.

The [Status note](one-build.md#the-status-note-where-it-stands) names it under its headline. Here is #42's, after its setup failed:

```text
**Waiting on you**: Nightjar built nothing: the setup command `npm ci` failed.

**Cause**: Machine problem
```

The comment that reaches you leads with the same headline, then the reason in full and the [Next step](signals-and-the-go.md#the-next-step).

## Five families: what kind of move

The Causes fall into five **families**, by the kind of move they ask of you. Read the family first, and you know where the move is made.

| Family | What it asks of you | For example |
| --- | --- | --- |
| **Held for safety** | Nightjar held the work on purpose, for a person to look at. | [Tripwire](trusting-the-check.md#a-tripwire-the-branch-changed-what-judges-it) |
| **Answer or decide** | Only a person can answer or decide this. | Question to answer, Out of reach |
| **Fix the code** | The code on the branch needs a fix. Then give the Go again. | Check failed |
| **Fix the machine** | The code is fine, but something on the machine that ran Nightjar failed. Fix it, then give the Go again. | Machine problem, Stranded |
| **Cause unknown** | Nothing recorded why. Read the reason and the Next step. | a hand-back from a Nightjar older than Causes |

What was held for safety comes first, then the moves only you can make. [`nightjar ui`](../reference/cli.md#nightjar-ui) groups what waits on you by family, in this order ([Your move](../ui.md#your-move)).

## Every Cause, and its move

| Cause | Family | Nightjar records it when | Your move |
| --- | --- | --- | --- |
| Question to answer | Answer or decide | a Session, or the [Preflight](../preflight.md), asked a question | Answer the questions on the Tracker, then give the Go again. |
| Out of reach | Answer or decide | Nightjar cannot build the Feature or a Ticket as it stands, or a Session reached its cap ([Limits](../limits.md)) | Change the Feature or its Tickets so Nightjar can build them, or build it yourself. |
| Ticket to fix | Answer or decide | a Feature or a Ticket fails the [Ticket contract](../../ticket-contract.md) | Fix what the comment names, then give the Go again. |
| Review not satisfied | Answer or decide | the [Review](the-review.md) left issues it could not settle | Settle what the Review left open on the pull request, or merge it as it stands. |
| Changes requested | Answer or decide | Nightjar did not answer [a request for changes](../pull-request.md#ask-for-changes) | Answer the request for changes on the pull request, or give the Go to have Nightjar try again. |
| Note to read | Answer or decide | a [Workflow](shape-the-build.md) wrote a note in place of code | Read the note on the pull request. It holds findings, not code. |
| Check failed | Fix the code | the check is still red after its fix rounds | Make the repo's check pass on the branch, then give the Go again. |
| Pull checks red | Fix the code | the [Pull checks](talk-back.md#pull-checks-your-ci-on-the-draft) on the draft stayed red | Fix the failing Pull checks on the pull request. |
| Merge conflict | Fix the code | the branch conflicts with its base, or a person pushed to it first | Resolve the conflict on the branch, then give the Go again. |
| Machine problem | Fix the machine | setup, git or signing failed, the check could not run, or a Session kept failing | Fix what failed on the machine that ran Nightjar (its setup, git, signing or the sandbox), then give the Go again. |
| [Passing fault](spending-and-waiting.md#a-retry-the-build-tries-again-later) | Fix the machine | the network or a service was down, and the build's tries ran out | Give the Go again once the network or the service is back. |
| Stranded | Fix the machine | the run that took the Feature ended without an outcome | See what the last run left, then give the Go again. |
| [Tripwire](trusting-the-check.md#a-tripwire-the-branch-changed-what-judges-it) | Held for safety | the branch changes what judges it, and no Ticket asked | Read the Tripwires on the pull request. Undo a change you do not want, or name its file in the Feature, then give the Go again. |
| Secret found | Held for safety | [the Code host refused a push](../pull-request.md#a-secret-the-code-host-refuses) that holds a secret | Remove the secret from the branch's history, then give the Go again. |
| Cause unknown | Cause unknown | nothing recorded one: a hand-back from before Causes, or a fault Nightjar cannot place | Read the reason and the Next step, then do what they ask. |

## Four stops on one Feature

Here is #42 in `acme/widgets`, "Add a dark mode toggle", stopping four times. Each stop reads a different Cause, and asks a different move.

| What happened | Cause | Family | Your move |
| --- | --- | --- | --- |
| #44 asks: keep the choice per device, or per account? | Question to answer | Answer or decide | Answer on #44, then hand it back. |
| `npm ci` fails in the Feature's new worktree | Machine problem | Fix the machine | Fix `factory.json`'s [`setup`](../reference/factory-json.md#setup), then give the Go again. |
| A test stays red after #44's fix rounds | Check failed | Fix the code | Make the check pass on the branch, then give the Go again. |
| The laptop running Nightjar restarts mid-build | Stranded | Fix the machine | Read what the run last recorded, then give the Go again. |

Only the first and third are about the work. The other two need nothing from the code, only from the machine. A plain "failed" would have hidden that.

## Stranded: a run that ended without a word

A run can end before it says how a Feature stands: the machine shuts down, or the process is killed. The Feature still carries [working](signals-and-the-go.md#working-nightjar-is-on-it), but no run holds it. That Feature is **Stranded**.

The next run on that machine takes in its Stranded Features before any other work. Each gets [needs info](signals-and-the-go.md#needs-info-and-needs-a-person-nightjar-hands-it-back) and the Cause Stranded. Its comment names the last thing the run recorded, and whether the branch was pushed.

Nothing is lost. Work that was not pushed stays on that machine, and the next Build goes on from it there. Read what the run last recorded, settle it if it names something to fix, then give the Go again.

<details>
<summary>When a Feature counts as Stranded</summary>

- Its latest Build on this machine took it and never let it go, and no live process holds it.
- The Tracker still shows it as taken: working is on it, the Status note says Building or Paused, or it carries no Signal.
- The Go without working is not Stranded: the run takes that in as work.
- A Feature another machine took is never Stranded here. Only that machine can tell.
- A Feature that already waited on you is not Stranded when its run died in a [Conflict fix](talk-back.md#a-conflict-fix-nightjar-merges-your-base-in). The next run only takes working off, and your steps stay as they were.

Why it was built this way: [ADR 0024](../../adr/0024-a-run-lets-go-of-a-feature-last-and-owes-what-it-could-not-write.md).

</details>

## Already done: a Ticket an earlier one built

An earlier Ticket of the Feature may have built what a later one asks. Then the later Ticket's Session answers **already done**, instead of built or a question. It names each acceptance criterion that holds, and where: a file and line, or a spec's name.

Nightjar does not take its word. It runs your check on the branch as it stands:

- **Green**: the Ticket counts as built, and the Build goes on to the next Ticket. The Status note and the draft pull request list it as built.
- **Red**: the usual fix rounds run, and a round that changes a file makes the Ticket's ordinary commit. If the rounds change nothing, the Ticket comes back to you with the Cause Check failed.

A Session that says it built the Ticket but changed no file, without answering already done, comes back to you with the Cause Out of reach. Its comment quotes what the Session said, so the reason is on the Ticket.

<details>
<summary>What Nightjar records for an already-done Ticket</summary>

- A commit with no change in it. It carries the usual `Factory-Ticket` and `Factory-Session` trailers, and its message holds the Session's summary and its evidence.
- The [Logbook](../logbook.md) lists the Ticket as built, and says "already done on the branch".
- A Ticket handed back after a red check: its comment quotes what the Session said and its evidence.

</details>

## Where you see the Cause

- **On your Tracker**: the Status note names it under its headline, with a hidden line that keeps its key for tools. The comment that reaches you names it too.
- **In [`nightjar ui`](../reference/cli.md#nightjar-ui)**: each Feature that waits on you leads with its Cause, grouped by family ([Your move](../ui.md#your-move)).

<details>
<summary>Where Nightjar keeps it on disk</summary>

- `.factory/status.json` keeps it on the needs-info and failed events ([The `.factory/` folder](../factory-folder.md)).
- The [Logbook](../logbook.md) keeps it on its handed and fault entries.
- Your own code can say a Cause in Nightjar's words: see [The Cause of a hand-back](../the-go.md#the-cause-of-a-hand-back).

</details>

## What it unlocks

You know whose move it is before you open anything. An Answer or decide Cause is one only you can settle, so it goes first. A Fix the machine Cause needs nothing from your code: fix the machine once, and give the Go again to every Feature it stopped. A Held for safety Cause says Nightjar stopped on purpose, so you look before you let it go on.

Next: [Watching from afar](watching.md)
