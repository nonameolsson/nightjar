# The Go

To have a Feature built, assign it to yourself and give it [the Go](learn/signals-and-the-go.md#the-go-build-this), the label [`factory-go`](reference/signals.md#factory-go) by default.

## On GitHub

On GitHub a Feature is an issue and its Tickets are its sub-issues ([Features and Tickets](learn/features-and-tickets.md)).

1. Write the Feature as an issue, with its spec in the body.
2. Add its Tickets as **sub-issues**, each with its acceptance criteria in the body and the ready Signal, [`ready-for-agent`](reference/signals.md#ready-for-agent).
3. When a Ticket needs another one first, add a **blocked by** link on the one that waits.
4. If a Ticket needs its own [model and effort](learn/shape-the-build.md#model-and-effort-where-a-sessions-model-comes-from), add these lines to its body:

   ```markdown
   **Model:** opus
   **Effort:** high
   ```

5. Assign the Feature to yourself and add the Go label.

## On Azure DevOps Boards

On Azure DevOps Boards a Feature is a work item and its Tickets are its child work items.

1. Write the Feature as a work item of the type `featureType` names, with its spec in the Description.
2. Add its Tickets as **child** work items, each with its acceptance criteria and the ready tag. Your backlog order is the order they are built in.
3. When a Ticket needs another one first, link that one as its **Predecessor**.
4. For a model or effort of its own, add the same `**Model:**` and `**Effort:**` lines as [on GitHub](#on-github).
5. Assign the Feature to yourself and add the Go tag. A tag appears the first time you use it, so there is nothing to create.

> [!WARNING]
> **Before you remove a Ticket**, take the ready tag and its Predecessor links off it. Azure DevOps gives a **Removed** work item no Closed Date, so Nightjar still counts it as open: it builds one that is ready, and keeps what it blocks waiting.

## A lone issue

For a small job, skip the Tickets. Write one issue with no sub-issues, put the acceptance criteria in its body, assign it to yourself and add the Go. It needs no ready Signal. It gets one branch, one commit and one draft pull request ([why](learn/features-and-tickets.md#a-lone-issue-for-a-small-job)).

- It waits until every issue that blocks it is closed.
- A sub-issue of a Feature is never built alone. Give its Feature the Go instead.
- Close a sub-issue you no longer want, and do not remove it from its parent. A parent whose sub-issues were all removed looks like a lone issue, and Nightjar builds its body.

On Azure DevOps Boards, a work item with no children builds nothing.

## The Go is on and nothing is built

Run [`nightjar doctor`](reference/cli.md#nightjar-doctor). Under `Not building` it names each item that has the Go but that a run will not build, with the reason and the fix. [`nightjar ui`](reference/cli.md#nightjar-ui) shows the same items in Today's Your move. [Troubleshooting](troubleshooting.md#a-feature-isnt-being-built) has the rest of the checklist.

## A Go on a Ticket

Give the Go to the Feature, not to one of its Tickets. If you put it on a Ticket by mistake, a [`--watch`](reference/cli.md#nightjar-build) or [`--once`](reference/cli.md#nightjar-build) run moves it to the Feature and comments on both. The Feature is then built if it is assigned to you.

A run moves only a Go that a [trusted person](learn/signals-and-the-go.md#trusted-comments-whose-answer-reaches-the-agent) gave. When one run builds in [every repo of an owner](many-repos.md#one-run-for-every-repo-of-an-owner-github), that is someone with write access to the Home repo.

Any other Go stays on the Ticket and builds nothing. So does one on an item with no Feature, such as a Bug with no parent. [`nightjar doctor`](reference/cli.md#nightjar-doctor) lists both with the reason ([ADR 0064](../adr/0064-a-trusted-persons-go-on-a-ticket-moves-to-its-feature.md)).

## A standing Go from a Source

A [Source](sources.md) can give the Go to each Feature it makes, in its owner's name: see [A standing Go](sources.md#a-standing-go).

## While it works, and when it hands back

While Nightjar builds, it marks the work [`agent-working`](reference/signals.md#agent-working). When it cannot go on, it hands the work back to you with one comment. The comment opens with your move, says why, and lists your steps ([The Next step](learn/signals-and-the-go.md#the-next-step)). A question about a Ticket is posted on that Ticket, and any other comment on the Feature.

To hand it back, do what the comment says. Its last steps name the labels to swap, on the Ticket first:

| What came back | Labels on the Ticket | Labels on the Feature |
| --- | --- | --- |
| A question about a Ticket: answer it in a comment there | Take [`needs-info`](reference/signals.md#needs-info) or [`ready-for-human`](reference/signals.md#ready-for-human) off, and put [`ready-for-agent`](reference/signals.md#ready-for-agent) on | Take [`needs-info`](reference/signals.md#needs-info) off, and put [`factory-go`](reference/signals.md#factory-go) on |
| [A Ticket that fails the contract](#a-ticket-whose-body-fails-the-contract): fix its body | Leave them | Take [`needs-info`](reference/signals.md#needs-info) off, and put [`factory-go`](reference/signals.md#factory-go) on |
| [Steps on the draft](#when-a-build-leaves-you-more-than-one-move), such as a Review question or a Tripwire: do them | Leave them | Take [`needs-info`](reference/signals.md#needs-info) or [`ready-for-human`](reference/signals.md#ready-for-human) off, and put [`factory-go`](reference/signals.md#factory-go) on |

The next run goes on from the same branch and pull request. [Signals through a build](../ticket-contract.md#signals-through-a-build) has when each Signal goes on and off.

### A Ticket the branch already did

When an earlier Ticket already built what a later one asks, there is nothing for you to do. Nightjar checks the claim with your check: see [Already done](learn/the-cause.md#already-done-a-ticket-an-earlier-one-built).

### A Ticket whose body fails the contract

A Ticket with no "Acceptance criteria" heading fails the [Ticket contract](../ticket-contract.md). Nightjar then hands back the whole Feature before any Session, so it costs nothing. The Cause is **Ticket to fix**, and the comment says what to add or change for every fault. When acceptance criteria are all that is missing, it is headed like this one, for #44:

```text
**Add acceptance criteria to #44**

Nightjar can't tell when the work is done without them, so it has built nothing.

1. On #44, add a heading "Acceptance criteria" with a checklist (`- [ ]`) under it.
2. Swap the label `needs-info` for `factory-go` here. Nightjar then builds the Feature.
```

Make the changes in the Tickets' bodies, or in the issue's own for a lone issue. Then take [`needs-info`](reference/signals.md#needs-info) off the Feature and give it the Go. The Tickets keep their Signals.

## The Cause of a hand-back

Every hand-back names its Cause, which says why the work waits on you and what your move is. [Why a build stopped: the Cause](learn/the-cause.md) lists them all.

If you write a client, `@nonameolsson/nightjar/run` has the same words: see [`causeWords`](reference/package-run.md#causewords).

### When a build leaves you more than one move

A build can end with more than one thing for you to do, such as a Review question and a Tripwire. Each is a **step**, and you do them in this order:

1. Questions: the Review's Choices, then what the waiting Tickets ask. Your pick can change the branch, so they come first.
2. Holds for safety: a Tripwire, or a secret found.
3. Everything else to read or fix.

You find the steps on the Feature's page in [`nightjar ui`](reference/cli.md#nightjar-ui) ([A Feature with more than one step](feature-page.md#a-feature-with-more-than-one-step)) and in the Status note, which ticks each one as you do it ([example](learn/one-build.md#when-it-asks-you-more-than-one-thing)). Give the Go when they are done.

The box on top of the Feature's page names the first step still open, then what comes after it. The steps are in its **To settle** tab.

Under [`--watch`](reference/cli.md#nightjar-build), your last pick can start a Feedback round [without a Go](pull-request.md#without-a-go) while a Tripwire is still open. The Tripwire then waits for you when the round ends.

### A Go while a step is still open

If you give the Go too early, Nightjar starts no build, and it costs nothing. It swaps the Go for [`ready-for-human`](reference/signals.md#ready-for-human) and comments with what is left to do:

```text
**Finish 1 step before you restart this**

You added `factory-go`, but Nightjar still needs your answer to a question. It started nothing, and nothing was spent.

1. Answer the Review's question in #7.
2. Swap the label `ready-for-human` for `factory-go`. Nightjar then continues.
```

Two kinds of step hold the Go:

- **A Review step**, until each issue with Choices has your pick, or its file has changed on the branch.
- **A Tripwire step**, until each file has your Keep or Undo, has changed on the branch, or is named in the Feature or a Ticket.

[`nightjar ui`](reference/cli.md#nightjar-ui) greys out Give the Go for the same two. It cannot see a file you changed or named, so press Keep or Undo there, on the Feature's **To settle** tab.

Any other step holds nothing, as only a build can tell whether you fixed it. A hand-back with one step always takes the Go, and so does a Feature with no open pull request.

## When you merge the pull request

You need not hand a Feature back once you have merged its pull request. The next [`--watch`](reference/cli.md#nightjar-build) poll or [`--once`](reference/cli.md#nightjar-build) run marks it [Merged](learn/talk-back.md#merged-the-wait-is-over):

- The Status note says **Merged**, with a link to the pull request.
- [`needs-info`](reference/signals.md#needs-info), [`ready-for-human`](reference/signals.md#ready-for-human), [`agent-working`](reference/signals.md#agent-working) and the Go come off the Feature.

It does this for Features assigned to you. It never closes the Feature: the pull request does, once all its Tickets are built. A run looks for merges since the last look, and with nothing kept it looks 7 days back.

You may merge while a run still builds the Feature, as during a Feedback round. That run then pushes nothing, opens no second draft, and posts no reply or question.

It writes **Merged** on the Status note itself, and takes [`needs-info`](reference/signals.md#needs-info) and [`ready-for-human`](reference/signals.md#ready-for-human) off. Anything it committed stays on the Feature's local branch, and the note says so.

Close the Feature during a run, before it has a pull request, and no draft opens either. The note says **Stopped**. If you close only the pull request, the run opens a new draft and sends no reply to the closed one.

The same holds when you merge or close and then stop the run yourself: it asks for no new Go.

A run that ends because you merged or closed shows as a **Stopped** Build, with that as its reason ([The Fleet](fleet.md#what-each-build-state-leads-to)).

## A Go on a Feature whose pull request merged

You can give the Go again after a merge, to build the Tickets that were left. Nightjar first takes the base, with your merge in it, into the Feature's branch.

- **When it merges cleanly**, the rest is built on the new base, and the next draft holds only the new work.
- **When it clashes**, Nightjar takes [`factory-go`](reference/signals.md#factory-go) and [`agent-working`](reference/signals.md#agent-working) off, and hands the Feature back with [`needs-info`](reference/signals.md#needs-info) and [the Cause](#the-cause-of-a-hand-back) Out of reach.

  No Session runs, so it costs nothing. This can happen after a squash or a rebase, when the branch still holds the old commits.

The comment is headed **Close this Feature, or say what is left**. It links the merged pull request and gives two ways on:

- **Nothing is left:** close the Feature.
- **Something is left:** write a new Feature for it.

There is a third way, which the comment leaves out: delete the Feature's branch on the remote and its worktree, then give the Go again. The build starts from the base.

Why it is not built anyway: [ADR 0062](../adr/0062-a-go-on-a-merged-branch-that-clashes-with-its-base-is-handed-back.md).

Next: [Run it](run.md)
