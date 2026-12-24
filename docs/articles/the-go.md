# The Go

To have a Feature built, assign it to yourself and give it [the Go](learn/signals-and-the-go.md#the-go-build-this), the label [`factory-go`](reference/signals.md#factory-go) by default. This page has the steps on each Tracker.

## On GitHub

On GitHub a Feature is an issue and its Tickets are sub-issues, built in their Build order ([Features and Tickets](learn/features-and-tickets.md)).

1. Write the Feature as an issue, with its spec in the body.
2. Add its Tickets as **sub-issues**. Each Ticket holds its acceptance criteria in the body.
3. Mark the dependencies between Tickets with GitHub's **blocked by** links, on the Ticket that waits. A Ticket is built only when the Signal ready ([`ready-for-agent`](reference/signals.md#ready-for-agent) by default) is on it and everything blocking it is closed or already built on the branch.
4. Optionally, give a Ticket its own model and effort, in lines in the body:

   ```markdown
   **Model:** opus
   **Effort:** high
   ```

   A Ticket without them builds on its Workflow's, else the repo's: see [Model and Effort](learn/shape-the-build.md#model-and-effort-where-a-sessions-model-comes-from).

5. Assign the Feature to yourself and add the Go label.

## A lone issue

A [Lone issue](learn/features-and-tickets.md#a-lone-issue-for-a-small-job), an issue with no sub-issues, is built once it is assigned to you and carries the Go. Put the acceptance criteria in its body, and optional `**Model:**`, `**Effort:**` and `**Workflow:**` lines. `nightjar <id>`, [`--once`](reference/cli.md#nightjar-build), [`--watch`](reference/cli.md#nightjar-build) and `doctor` find it with no new flag. It gets one branch, one commit and one draft pull request that says `Closes #<id>`. The Go alone is enough. It waits until every issue blocking it is closed, and the run names each open blocker. A ready Signal on it is not needed: the build takes it off with the Go ([Signals through a build](../ticket-contract.md#signals-through-a-build)).

An issue that is a sub-issue of a Feature is never built alone: `nightjar <id>` refuses it and names the parent, and [`--once`](reference/cli.md#nightjar-build) and [`--watch`](reference/cli.md#nightjar-build) skip it. An issue whose sub-issues are all closed stays a Feature and builds nothing. A sub-issue that was **removed** rather than closed leaves no trace on GitHub, so Nightjar cannot tell its parent from a lone issue and will build the parent's own body. Close sub-issues; do not remove them. A lone issue is a GitHub feature of Nightjar for now: on Azure DevOps Boards a work item with no children builds nothing.

## On Azure DevOps Boards

On Azure DevOps Boards a Feature is a work item and its Tickets are child work items, built in their Build order ([Features and Tickets](learn/features-and-tickets.md)).

1. Write the Feature as a work item of the type `featureType` names, with its spec in the Description.
2. Add its Tickets as **child** work items. After Predecessor links (step 3), their backlog rank orders them: the Stack Rank or Backlog Priority your process keeps. Children nobody has ranked go in the order they were linked.
3. Mark the dependencies with **Predecessor** and **Successor** links: a Ticket waits for its Predecessors.
4. The `**Model:**` and `**Effort:**` lines work in the Markdown and the HTML editor alike.
5. Assign the Feature to yourself and add the Go tag. Signals are tags, which appear on first use, so there is nothing to create first.

A work item counts as closed once Azure DevOps has stamped its Closed Date, which it does when the item reaches a closed state of your process; Nightjar reads that date and never the state ([ADR 0002](../adr/0002-signals-are-labels-or-tags-never-states.md)). A known limit follows: a **Removed** work item has no Closed Date, so Nightjar counts it as open. A removed Ticket that still carries the ready Signal is built, and one that blocks others keeps them waiting. Take the ready Signal off a Ticket before you remove it, and the Predecessor links from it.

## A standing Go from a Source

A [Source](sources.md) can give each Feature it makes the Go itself, ahead of time and in its owner's name: see [A standing Go](sources.md#a-standing-go).

## While it works, and when it hands back

While it builds, Nightjar marks the work working, and when it cannot go on it hands the Ticket back to you: see [Signals and the Go](learn/signals-and-the-go.md#needs-info-and-needs-a-person-nightjar-hands-it-back). To hand it back, follow the Next step in Nightjar's comment. Answer on the Ticket, swap its [`needs-info`](reference/signals.md#needs-info) (or [`ready-for-human`](reference/signals.md#ready-for-human)) for the ready Signal, then take [`needs-info`](reference/signals.md#needs-info) off the Feature and give it the Go. The next run goes on from the same branch and pull request. When each Signal goes on and off is in [Signals through a build](../ticket-contract.md#signals-through-a-build).

### A Ticket the branch already did

When an earlier Ticket already built what a later one asks, the later Ticket's Session answers already done, and Nightjar checks that claim with your check: see [Already done](learn/the-cause.md#already-done-a-ticket-an-earlier-one-built).

### A Ticket whose body fails the contract

A Ticket that fails the [Ticket contract](../ticket-contract.md), such as one with no "Acceptance criteria" heading, starts no Session. It is handed back with the Cause **Ticket to fix**, because nobody asked a question: the fix is an edit of the Ticket's body.

- **A Ticket of a Feature** gets its own comment, which lists each fault. The Feature's comment names the Ticket and its faults too, and its Next step says to fix the Ticket's body, then put the ready Signal back and give the Go again.
- **A Lone issue** gets one comment, not two, and its Status note lists the same faults. Its Next step is to edit the issue's body, then remove [`needs-info`](reference/signals.md#needs-info) and add the Go. A Lone issue needs no ready Signal.

When the check runs is in [Before the Preflight](preflight.md#before-the-preflight).

## The Cause of a hand-back

Every hand-back names its Cause, why the work waits on you and what your move is: see [Why a build stopped: the Cause](learn/the-cause.md).

A client says a Cause in the same words with [`causeWords(cause)`](reference/package-run.md#causewords) from `@nonameolsson/nightjar/run`: its `label`, its `move`, and its `acts`, where the move is made (`answer`, `tracker`, `pull`, `go`, `feature`), the main one first. The module also exports [`CAUSES`](reference/package-run.md#causes), [`causeOf`](reference/package-run.md#causeof) and the [`CauseAct`](reference/package-run.md#causeact) type.

### When a build leaves you more than one move

A build can end with more than one thing for you to do, such as a Tripwire and a Review question, or a red check and a Tripwire. It then records each one as a **step**, with its own Cause, in a fixed order:

1. Questions: the Review's Choices, then what the waiting Tickets ask or wait on.
2. Holds for safety: a Tripwire, a secret found.
3. Everything else to read or fix.

Questions come first, because your pick can change the branch, and with it what a Tripwire is about. The first step's Cause is the Feature's Cause: it picks the Signal and the family on Today.

[`nightjar ui`](reference/cli.md#nightjar-ui) lists the steps, numbered, on the Feature's card and at the top of its page, with Give the Go last ([A Feature with more than one step](ui.md#a-feature-with-more-than-one-step)).

On your Tracker, the Status note lists the same steps and ticks each one as you do it ([When it asks you more than one thing](learn/one-build.md#when-it-asks-you-more-than-one-thing)).

Under [`--watch`](reference/cli.md#nightjar-build), your last pick can start a Feedback round [without a Go](pull-request.md#without-a-go), while a Tripwire is still open. The round lifts no Tripwire: it hands the Feature back for it again when it ends.

### A Go while a step is still open

Give the Go while a step is still open and Nightjar starts no build. It takes the Go ([`factory-go`](reference/signals.md#factory-go)) off, puts [`ready-for-human`](reference/signals.md#ready-for-human) back on the Feature, and posts a comment that names the open steps and links to the Feature's page. No Session runs, so it costs nothing. The Status note ticks the steps you did, and [`nightjar logbook 42`](reference/cli.md#nightjar-logbook) shows the refusal.

Two kinds of step hold the Go:

- **A Review step**, until each of your issues that has Choices has a pick, or its file has changed on the branch.
- **A Tripwire step**, until each file has your Keep or Undo, has changed on the branch, or is named in the Feature or a Ticket.

[`nightjar ui`](reference/cli.md#nightjar-ui) greys out its own Give the Go for the same two kinds ([A Feature's page: its steps](ui.md#a-features-page-its-steps)). It cannot see a file you changed or named, so press Keep or Undo there.

Do the steps, then give the Go again. Any other step holds nothing, as only a build can tell whether you fixed it. A hand-back with one step takes the Go as it always has. So does a Feature with no open pull request, such as one you merged.

`status.json` keeps the steps on the `needs-info` event, and the Logbook on its `handed` entry. A client reads them as a Build's [`handBackSteps`](reference/package-run.md#repobuild), each a [`HandBackStep`](reference/package-run.md#handbackstep). A hand-back from before steps were recorded reads as one step of its Cause.

## When you merge the pull request

Once you merge a Feature's pull request, the next run marks the Feature [Merged](learn/talk-back.md#merged-the-wait-is-over), so you need not hand it back.

The next run of [`--once`](reference/cli.md#nightjar-build), or the next [`--watch`](reference/cli.md#nightjar-build) poll, sees the merge on the Code host and:

- writes **Merged** on the Feature's Status note, with a link to the merged pull request. The note keeps its Tickets, moves the headline it replaces under Earlier runs, and its Next step says there is nothing left to do;
- takes [`needs-info`](reference/signals.md#needs-info), [`ready-for-human`](reference/signals.md#ready-for-human), [`agent-working`](reference/signals.md#agent-working) and the Go off the Feature, by the names `factory.json` sets.

It adds no Signal, and never reopens or closes the Feature: the pull request's `Closes #N` closes it. It counts only a pull request whose body carries Nightjar's `nightjar-feature` marker, and only for the Feature the marker names, when that Feature is assigned to you. A Feature you close without merging is not Merged.

It writes each merge once: a later poll or run leaves a Feature whose note already says Merged for that pull request alone, and leaves a Feature whose note a run wrote after the merge to what that run said. Each look reads the Code host's merged pull requests since the last look in one request, not one per Feature, and `.factory/merges.json` keeps when it last looked, so the next run starts there; with nothing kept it looks 7 days back. A Code host module without `mergedNightjarPulls`, or a Tracker without a Status note, skips the part it cannot do ([Another Tracker or Code host](another-tracker.md)). Why: [ADR 0048](../adr/0048-a-merged-pull-request-ends-the-features-wait.md).

## A Go on a Feature whose pull request merged

Give the Go ([`factory-go`](reference/signals.md#factory-go)) on a Feature whose pull request you merged and Nightjar first takes the base that holds the merge into the Feature's branch. What happens next depends on whether the branch takes the base in:

- **It takes the base in cleanly, however far behind it is.** The Tickets the merge left out are built on the new base, and the next draft holds only that new work.
- **It clashes** while its merged work is not taken in. The pull request was squashed or rebased into the base, and what the branch did since clashes with it. The branch holds work the base already has, so a build would repeat it on old code, and a Conflict fix cannot help. Nightjar builds nothing: it starts no Session and spends nothing. It takes the Go ([`factory-go`](reference/signals.md#factory-go)) and [`agent-working`](reference/signals.md#agent-working) off, puts [`needs-info`](reference/signals.md#needs-info) on the Feature and comments with the Cause Out of reach (see [The Cause of a hand-back](#the-cause-of-a-hand-back)). The comment links the merged pull request, gives its date, and offers three next steps. Close the Feature if the merged pull request holds what it asked for. Write a new Feature for what is left. Or delete the Feature's branch (on the remote) and its worktree, then give the Go again, so the build starts from the base. [`nightjar logbook 42`](reference/cli.md#nightjar-logbook) shows the catch-up that clashed and the hand-back.

A branch with nothing outstanding is never handed back, and builds as before:

- it took the base in on an earlier Go;
- you rebuilt it from the base;
- its pull request was merged with a merge commit;
- its pull request merged into a branch other than the base.

A Base merge that clashes later goes to a Conflict fix ([`conflicts.enabled`](reference/factory-json.md#conflictsenabled)).

Staleness here means a clash, not a count of commits behind. There is no flag to build anyway: deleting the branch is how you say it. Why: [ADR 0062](../adr/0062-a-go-on-a-merged-branch-that-clashes-with-its-base-is-handed-back.md).

Next: [Run it](run.md)
