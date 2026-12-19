# The Go

Nightjar builds a Feature that is **assigned to you** and carries the **Go** Signal (the label [`factory-go`](reference/signals.md#factory-go) by default). Nothing else starts a build. A person gives the Go, with one exception: a [Source](sources.md) with `"go": true`, below.

## On GitHub

1. Write the Feature as an issue, with its spec in the body.
2. Add its Tickets as **sub-issues**. Each Ticket holds its acceptance criteria in the body.
3. Mark the dependencies between Tickets with GitHub's **blocked by** links. Tickets are built in that order, then in the Feature's own child order. A Ticket is built only when the Signal ready ([`ready-for-agent`](reference/signals.md#ready-for-agent) by default) is on it and everything blocking it is closed or already built on the branch. Only a Ticket's links are read: a **blocked by** link on the Feature itself holds nothing back (a Lone issue's does, as it is its own Ticket). When a Feature needs another Feature's work, put the link on the Ticket that needs it.
4. Optionally, give a Ticket its own model and effort, in lines in the body:

   ```markdown
   **Model:** opus
   **Effort:** high
   ```

   A Ticket without them uses its Workflow's `model` and `effort`, when its Feature's Workflow sets them, else the defaults from `factory.json`.

5. Assign the Feature to yourself and add the Go label.

## A lone issue

A piece of work that is one Ticket needs no parent. An issue that is assigned to you, carries the Go and has **no sub-issues, open or closed** is built as a Feature of one Ticket. Its body is both the spec and the Ticket: put the acceptance criteria in it, and optional `**Model:**`, `**Effort:**` and `**Workflow:**` lines. `nightjar <id>`, [`--once`](reference/cli.md#nightjar-build), [`--watch`](reference/cli.md#nightjar-build) and `doctor` find it with no new flag. It gets one branch, one commit and one draft pull request that says `Closes #<id>`. The Go alone is enough; a ready Signal on it changes nothing. It waits until every issue blocking it is closed, and the run names each open blocker.

An issue that is a sub-issue of a Feature is never built alone: `nightjar <id>` refuses it and names the parent, and [`--once`](reference/cli.md#nightjar-build) and [`--watch`](reference/cli.md#nightjar-build) skip it. An issue whose sub-issues are all closed stays a Feature and builds nothing. A sub-issue that was **removed** rather than closed leaves no trace on GitHub, so Nightjar cannot tell its parent from a lone issue and will build the parent's own body. Close sub-issues; do not remove them. A lone issue is a GitHub feature of Nightjar for now: on Azure DevOps Boards a work item with no children builds nothing.

## On Azure DevOps Boards

1. Write the Feature as a work item of the type `featureType` names, with its spec in the Description.
2. Add its Tickets as **child** work items. The Build order is: Predecessor links first (step 3), then backlog rank (the Stack Rank or Backlog Priority your process keeps), then, for the children nobody has ranked, the order they were linked to the Feature.
3. Mark the dependencies with **Predecessor** and **Successor** links: a Ticket waits for its Predecessors.
4. The `**Model:**` and `**Effort:**` lines work in the Markdown and the HTML editor alike.
5. Assign the Feature to yourself and add the Go tag. Signals are tags, which appear on first use, so there is nothing to create first.

A work item counts as closed once Azure DevOps has stamped its Closed Date, which it does when the item reaches a closed state of your process; Nightjar reads that date and never the state ([ADR 0002](../adr/0002-signals-are-labels-or-tags-never-states.md)). A known limit follows: a **Removed** work item has no Closed Date, so Nightjar counts it as open. A removed Ticket that still carries the ready Signal is built, and one that blocks others keeps them waiting. Take the ready Signal off a Ticket before you remove it, and the Predecessor links from it.

## A standing Go from a Source

A Source with `"go": true` and an `owner` gives each Feature it makes the Go: intake assigns the Feature to the owner, then adds the Go, and the owner's [`--watch`](reference/cli.md#nightjar-build) builds it. This is the one place Nightjar gives a Feature the Go no person gave; the only other is a [Retry](limits.md#when-the-run-pauses), which puts back the Go a person gave after a passing fault. Whoever commits such a Source to `factory.json` gives a standing Go, ahead of time, to every Feature it makes ([ADR 0003](../adr/0003-a-source-may-give-a-standing-go.md)). It is bounded by the Source's `maxPerDay`, the [limits](limits.md) of each Ticket, and the owner's own `dailyUsd`.

```json
"sources": {
	"weekly-deps": {
		"type": "schedule",
		"cron": "0 6 * * 1",
		"template": "weekly-deps",
		"go": true,
		"owner": "ann"
	}
}
```

The owner must be trusted: on `factory.json`'s [`trusted`](reference/factory-json.md#trusted) list, or if there is no list, by the Tracker's own default, write access on GitHub or the project's Contributors group on Azure DevOps Boards. [`nightjar intake`](reference/cli.md#nightjar-intake) refuses to start, and [`nightjar doctor`](reference/cli.md#nightjar-doctor) fails the Source, while the owner is not trusted, or while the Tracker has no `assign` (a [Tracker module](../custom-adapters.md) written before it). If assigning a Feature fails, intake still answers 201 and leaves the Feature with no Signal, for a person to give the Go.

## While it works, and when it hands back

While it works, Nightjar puts the working Signal ([`agent-working`](reference/signals.md#agent-working)) on the Feature, and on the Ticket it is building, from just before that Ticket's Session starts until the Ticket is built (committed, with its `afterEachTicket` Steps done), handed back, or the run pauses or is stopped. When it cannot build a Ticket it takes the ready Signal off, puts on needs info ([`needs-info`](reference/signals.md#needs-info)) or needs a person ([`ready-for-human`](reference/signals.md#ready-for-human)), and comments with why. Answer by commenting on the Ticket, put the ready Signal back on it, and give the Go again: the next run continues on the same branch and pull request. Only Trusted comments reach the agent. Nightjar never closes a Ticket and never sets a tracker state.

### A Ticket the branch already did

An earlier Ticket of the Feature may have done what a later one asks. The later Ticket's Session then answers **already done**, with the acceptance criteria that hold and where (a file and line, or a spec's name). Nightjar does not take its word: it runs the repo's check on the branch as it stands.

- **The check is green.** The Ticket counts as built, and the run goes on to the next Ticket. Nightjar records it as a commit with no change in it. The commit carries the usual `Factory-Ticket` and `Factory-Session` trailers, and its message holds the Session's summary and its evidence. The Status note, the draft pull request and the Logbook list the Ticket as built, and the Logbook says "already done on the branch".
- **The check is red.** The usual fix rounds run. A fix round that changes a file is committed as the Ticket's ordinary commit. A Ticket the rounds leave with no change is never marked built: it is handed back with the Cause Check failed, and the comment quotes what the Session said and its evidence.

A Session that says it built the Ticket and changed no file, without answering already done, is handed back with the Cause Out of reach. The comment quotes what the Session said, so the reason is on the Ticket.

## The Cause of a hand-back

Every hand-back records its **Cause**: why the Feature or Ticket waits. The build picks it from a fixed list where it hands back, never from the reason's text:

- Question to answer
- Out of reach
- Review not satisfied
- Check failed
- Pull checks red
- Merge conflict
- Changes requested
- Note to read
- Machine problem (setup, a git or signing error, a check that could not run)
- Passing fault (the network, or a service that is down for a moment; on a build, only once its Retries ran out)
- Stranded
- Tripwire (the branch changes what judges it, and no Ticket asked: see [Tripwires](pull-request.md#tripwires))
- Secret found (the Code host refused a push because it holds a secret: see [A secret the Code host refuses](pull-request.md#a-secret-the-code-host-refuses))
- Cause unknown (also what a hand-back from before Causes reads as)

Where you see it:

- The Status note names it under its headline (`**Cause**: Merge conflict`), with a hidden line that keeps its key.
- `status.json` keeps it on the [`needs-info`](reference/signals.md#needs-info) and `failed` events, and the Logbook on its `handed` and `fault` entries.
- [`nightjar ui`](reference/cli.md#nightjar-ui) heads each Waiting on you card with its label, and groups Today's Your move into families of Cause (Answer or decide, Fix the code, Fix the machine, Held for safety, and Cause unknown last), each under a heading with its icon, colour and count; each row says its own Cause's label and move beside that Cause's icon. Each row is one Feature: a click on it opens the drawer with the Cause's move, the whole reason and the Next step, beside the buttons for where that move is made ([nightjar ui](ui.md#your-move)).
- A pull request that asks more of you than a review, or one handed back with no Cause recorded, sits in the group of its Code host facts: Merge conflict, else Pull checks red, else Changes requested.
- A Feature handed back while its pull request is open ([`needs-info`](reference/signals.md#needs-info) or [`ready-for-human`](reference/signals.md#ready-for-human), and the Code host says it is open) stands in the Board's Pull request, not Waiting on you ([ADR 0039](../adr/0039-a-feature-handed-back-with-an-open-pull-request-stands-in-pull-request.md)). Its row leads with its Cause and gives its own action before Open pull request; Waiting on you's Mat counts it as handed back in Pull request ([ADR 0042](../adr/0042-a-handed-back-pull-request-says-so-on-its-row-and-in-waiting-on-you.md)); and Your move keeps it in its Cause's family.

A client says a Cause in the same words with `causeWords(cause)` from `@nonameolsson/nightjar/run`: its `label`, its `move`, and its `acts`, where the move is made (`answer`, `tracker`, `pull`, `go`, `feature`), the main one first. The module also exports `CAUSES`, `causeOf` and the `CauseAct` type.

## When you merge the pull request

Once you merge a Feature's pull request, nothing waits on anyone, so you need not hand it back. The next run of [`--once`](reference/cli.md#nightjar-build), or the next [`--watch`](reference/cli.md#nightjar-build) poll, sees the merge on the Code host and:

- writes **Merged** on the Feature's Status note, with a link to the merged pull request. The note keeps its Tickets, moves the headline it replaces under Earlier runs, and its Next step says there is nothing left to do;
- takes [`needs-info`](reference/signals.md#needs-info), [`ready-for-human`](reference/signals.md#ready-for-human), [`agent-working`](reference/signals.md#agent-working) and the Go off the Feature, by the names `factory.json` sets.

This is the one time Nightjar takes needs info or needs a person off itself. It adds no Signal, and never reopens or closes the Feature: the pull request's `Closes #N` closes it. It counts only a pull request whose body carries Nightjar's `nightjar-feature` marker, and only for the Feature the marker names, when that Feature is assigned to you. A Feature you close without merging is not Merged.

It writes each merge once: a later poll or run leaves a Feature whose note already says Merged for that pull request alone, and leaves a Feature whose note a run wrote after the merge to what that run said. Each look reads the Code host's merged pull requests since the last look in one request, not one per Feature, and `.factory/merges.json` keeps when it last looked, so the next run starts there; with nothing kept it looks 7 days back. A Code host module without `mergedNightjarPulls`, or a Tracker without a Status note, skips the part it cannot do ([Another Tracker or Code host](another-tracker.md)). Why: [ADR 0048](../adr/0048-a-merged-pull-request-ends-the-features-wait.md).

## A Go on a Feature whose pull request merged

Give the Go ([`factory-go`](reference/signals.md#factory-go)) on a Feature whose pull request you merged and Nightjar first takes the base that holds the merge into the Feature's branch. What happens next depends on whether the branch takes the base in:

- **It takes the base in cleanly, however far behind it is.** The Tickets the merge left out are built on the new base, and the next draft holds only that new work.
- **It clashes** while its merged work is not taken in: the pull request was squashed or rebased into the base, and what the branch did since clashes with it. The branch holds work the base already has, so a build would repeat it on old code, and a Conflict fix cannot help. Nightjar builds nothing: it starts no Session and spends nothing, takes the Go ([`factory-go`](reference/signals.md#factory-go)) and [`agent-working`](reference/signals.md#agent-working) off, puts [`needs-info`](reference/signals.md#needs-info) on the Feature and comments with the Cause Out of reach (see [The Cause of a hand-back](#the-cause-of-a-hand-back)). The comment links the merged pull request, gives its date, and offers three next steps: close the Feature if the merged pull request holds what it asked for; write a new Feature for what is left; or delete the Feature's branch (on the remote) and its worktree, then give the Go again, so the build starts from the base. [`nightjar logbook 42`](reference/cli.md#nightjar-logbook) shows the catch-up that clashed and the hand-back.

A branch with nothing outstanding is never handed back: one that took the base in on an earlier Go, one that you rebuilt from the base, one whose pull request was merged with a merge commit, or one whose pull request merged into a branch other than the base builds as before, and a Base merge that clashes later goes to a Conflict fix ([`conflicts.enabled`](reference/factory-json.md#conflictsenabled)).

Staleness here means a clash, not a count of commits behind. There is no flag to build anyway: deleting the branch is how you say it. Why: [ADR 0059](../adr/0059-a-go-on-a-merged-branch-that-clashes-with-its-base-is-handed-back.md).

Next: [Run it](run.md)
