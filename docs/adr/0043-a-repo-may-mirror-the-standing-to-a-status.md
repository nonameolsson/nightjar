# A repo may mirror the Standing to the Tracker's own status

ADR 0002 keeps Nightjar off every tracker state: the Signals are labels or tags, and Nightjar never reads or writes a state. That left a person who looks at an issue unable to tell where Nightjar is with it. GitHub's native issue status, and the repository boards and Projects that lay issues out by it, say what GitHub set by itself on an assignment, a linked pull request or a close, so a Feature Nightjar is building can sit in Backlog and one waiting on the person can read In progress.

So a repo may opt in, with `"issueStatus": true` in `factory.json`, to Nightjar writing each Feature's Standing to the Tracker's own status, through the Tracker's optional `mirrorStanding(id, standing)`:

- **It is a mirror for people.** Nightjar never reads the status to decide anything: the Signals stay the only input, and the build loop speaks only of Signals and Standings. Only the Tracker knows its own status names.
- **It is written when the Standing changes, and only then.** The build writes it at the moments the Status note changes state (claimed, handed back, paused, stopped, draft opened), from that same state, so the note, the page and the Tracker cannot drift. No build runs when a person gives the Go, so the run also writes the Queue the first time it lists a Feature there, once for each run, and each Ticket's Standing as it is built (building as its Session starts, pull once the draft holding its commit opens, queue when it is handed back). A paused Feature has the Go back, so it reads as the Queue; a stopped one waits on the person. A note that says the same Standing again writes nothing, so a status a person set stays until Nightjar's next real step. Nothing writes it on a timer.
- **It never closes an item.** The Standings written are the Queue, Building, Waiting on you and Pull request (GitHub: Todo, In progress, In progress, In review). The Shelf is the person's, and Merged is the merge's: GitHub sets Done when the pull request closes the issue. Nightjar never writes Done, Not planned or Duplicate, which close an issue on GitHub; closing stays with the merge and with `closeFeature` (ADR 0029).
- **It is best effort.** A status the Tracker refuses is said and written to the Feature's Logbook, and the build goes on; it is no owed write. A Rate limit pauses the run, as the Status note's does.
- **Off by default.** A repo that does not opt in, and a Tracker without `mirrorStanding`, see no change.

## Considered Options

- **Keep ADR 0002 as it stands.** Rejected: people read their boards, and a board that says the opposite of what Nightjar is doing misleads them.
- **Make the status the Signal.** Rejected: every team's process has its own states, a status a person drags would start or stop a build, and Azure DevOps and other Trackers have no common set of states.
- **Write it on every tick, so it always matches.** Rejected: Nightjar would fight a person who moved a card, and it would spend the Tracker's rate limit on writes that change nothing.
- **A GitHub Project's own Status field, with custom options.** Left for later, behind its own key: the native issue status needs no Project and no options to match.

## Consequences

- With `issueStatus` on, a board by issue status shows the Queue in Todo, what is being built and what waits on the person in In progress, and the drafts to review in In review.
- A Feature handed back with its pull request open reads In progress, from its Waiting on you note, though the page puts it in Pull request (ADR 0039).
- A status written by a run that has since ended stays until the next run changes the Standing; nothing corrects a status a person changed meanwhile.
