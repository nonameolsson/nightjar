# A merged pull request ends the Feature's wait

On [#991](https://github.com/nonameolsson/nightjar/pull/991), Nightjar handed Feature #776 to a person: its Status note said "Waiting on you" and the Feature carried `ready-for-human`. A person then fixed the Review's issues and merged the pull request. The merge closed #776, but the closed Feature still said "Waiting on you" and still carried `ready-for-human`. Nightjar writes the Status note only while it works on a Feature, and a Feature waiting on a person, or merged by one, gets no other run, so nothing took the old words back. ADR 0049 took the state out of the pull request body; this decision keeps the Status note, the one record of a Feature's state (ADR 0012), true after a merge.

So a merge ends the wait:

- **The run looks for merges on each poll.** Before any Slot takes work, `--once` and each `--watch` poll read the Code host's merged pull requests on Nightjar's branches since the run last looked, with the optional `mergedNightjarPulls(since)`. On GitHub that is the closed pull requests list, most recently changed first, read until a page changed before `since`. On Azure Repos it is the completed pull requests closed since then. One read of that list per poll, however many Features wait, not one read per Feature. When the run last looked is kept in `.factory/merges.json`, so the next run starts from there (a run with nothing kept starts 7 days back). The look is taken once each merge it found is settled, so a merge is never skipped.
- **Only Nightjar's own pull request counts, for the Feature it names.** A merged pull request whose body carries the `nightjar-feature` marker makes that Feature, when it is assigned to the person, say **Merged**. Its Status note links the merged pull request, keeps its Tickets and Earlier runs, moves the headline it replaces under Earlier runs, and its Next step says there is nothing left to do. `needs-info`, `ready-for-human`, `agent-working` and the Go come off, by the names `factory.json` sets. No Signal goes on, and the Feature is never reopened or closed: the pull request's `Closes #n` already closed it.
- **Once per merge.** A Feature whose note already says Merged and links that pull request is left alone, and so is one whose note a run wrote after the merge: that run has the last word. The Signals come off first and the note is written last, so a note that says Merged means every write before it landed. A Rate limit pauses the run, as the revisit passes do, and the look is taken again after it.

This is the first of two exceptions to "Nightjar never takes `needs-info` or `ready-for-human` off"; the second is below. Those Signals say a person must act before Nightjar may go on. Once the work is on the base branch, the person has acted, and nothing waits on anyone: there is no question left to answer and no build left to give the Go to. Asking them to take the Signal off a closed Feature by hand would only keep a Feature that is done in "Waiting on you" until they did.

## The second exception: an accepted Go

A Go that Nightjar accepts ends the wait too ([#1714](https://github.com/nonameolsson/nightjar/issues/1714)). When a build starts on a Go, it takes `needs-info` and `ready-for-human` off the Feature, whether a person gave the Go there or a run moved it from a Ticket (ADR 0064).

The Go is the person's own word that Nightjar may go on, so the Signal that asked for it is answered. Leaving it to the person went wrong on #1493. Its Go was given on a Ticket, so nobody edited the Feature, and it was built, and its draft opened, with `needs-info` still on. A stale Signal does more than read wrong:

- The Feature shows as waiting on the person while it is building or ready to merge.
- A run that dies on it is never found, as a Feature with either Signal reads as handed back and so not as Stranded (ADR 0024).
- A request for changes on its draft starts no Feedback round while `needs-info` is on.

The rule has three limits:

- **Only an accepted Go.** A Go refused because a step is still open (ADR 0066) starts no build and takes neither Signal off.
- **Before working goes on and the Go comes off.** A run that dies right after taking them off leaves the Feature with its Go and without `agent-working`, so a later run builds it.
- **Only on the Feature.** A Ticket's Signals stay the person's to change: they say which Tickets may be built, which a Go on the Feature does not answer.

## Considered Options

- **Read the merge from the Tracker: a closed Feature is Merged.** Rejected: a person closes a Feature for many reasons, and one closed without a merge is not Merged. Only the Code host knows whether the work reached the base.
- **Ask the Code host about each waiting Feature's pull request on each poll** (`mergedPulls(branch)` or `pullState(pull)`). Rejected: one read per Feature per poll, which a repo with many waiting Features pays every minute.
- **Mark any Feature a merged pull request names, whoever it is assigned to.** Rejected: everywhere else a run touches only Features assigned to the person running it, so two people running Nightjar on one repo never write the same Status note. So a Feature assigned to someone else when its pull request merges keeps its Signals until that person's own run sees the merge, and an unassigned one keeps them until a person takes them off: a run never acts on a Feature nobody is assigned.
- **Leave it to the person.** Rejected: the Feature is closed by the merge, so nobody looks at it again, and its wrong state stays on the Tracker and on the board for good.
- **A CI workflow on each merge** (#802's third direction). Kept apart: it needs no run of Nightjar, but it needs a workflow in every repo; this works with what each run already reads.

## Consequences

- `STATE_WORDS.merged` is now written to a Status note, not only shown on the `nightjar ui` board.
- The Code host gains an optional `mergedNightjarPulls(since)`, with its contract suite. A Code host without it, like a Tracker without `statusNote`, skips this quietly: with no note, only the Signals come off.
- A merge seen by a run on another machine is settled there; the Logbook of a Feature this machine never built is not started by it.
