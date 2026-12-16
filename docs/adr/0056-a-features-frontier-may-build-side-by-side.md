# A Feature's Frontier may build side by side

A Feature's Tickets were built one after another on its one branch, even when their blocking links said two were independent, and a Feature was never in two Slots (ADR 0008). Slots already let separate Features build at once, but they don't shorten one Feature: three UI Tickets that hang off one model Ticket still wait for each other. So a repo may switch on `parallelTickets` in `factory.json` (a boolean, off by default, and a Workflow can never turn it on). With it on, every Ticket on the Feature's Frontier (open, ready, blockers closed or built on the branch) may build at once, each in a Slot of its own from the run's one pool. That amends ADR 0008: a Feature holds one Slot, or one for each of its Tickets building at once. `parallel` still caps the Sessions running at once, and `dailyUsd` holds as it does, because it already counts the cap of every Session running in the other Slots.

- **The Queue first.** A free Slot goes to a Feature waiting in the Queue before it goes to another Ticket of a Feature already building, so a Feature's extra Slots never hold a waiting Feature back.
- **Only blocking links decide.** The Frontier is read from blocking links alone, never from a guess at which files a Ticket touches. Siblings that collide are caught when they land.
- **A worktree per Ticket.** Each parallel Ticket builds in a worktree of its own, on a side branch cut from the Feature branch's tip at that moment, as a Take is (ADR 0027). It runs the repo's `setup` and has its own reserved ports, and its fix rounds, its check, its Takes (one after another, as now) and its `afterEachTicket` Steps all run there.
- **Landing.** Once a parallel Ticket is green, its one commit is replayed onto the Feature branch's tip, in the order the Tickets finish, with no merge commit, so the branch stays one commit per Ticket and is read for built Tickets as before. The check then runs on the Feature branch, and a red one gets fix rounds charged to the Ticket that just landed.
- **A conflicting landing.** A Session resolves the conflict in the Ticket's worktree, as a Conflict fix does for a pull request, and the check runs. If that fails, the Ticket is built once more from the new tip, and only then is the Feature stopped for a person.
- **A sibling that stays red.** The Tickets already running finish and land, no new Ticket of that Feature starts, and the Feature then stops as a red Ticket stops it today. The red Ticket's side branch stays as an attempt. A landed Ticket's worktree and side branch are deleted and never pushed: there is no losing Take to show.
- **Money.** Each Ticket keeps its `ticketUsd` cap, and the conflict Session and the fix rounds after landing count against it.
- **Pause and stop.** A usage-limit Pause cuts every running Ticket Session of the Feature, and each worktree keeps its own cut note and goes on from it. A person who stops the Feature stops them all.
- **The Review is unchanged.** It runs once, after every Ticket has landed and the `afterAllTickets` Steps have run, on the Feature's whole diff.
- **The run state.** A busy Slot's entry is known by its Feature and its Ticket, not by its Feature alone. That amends ADR 0015, whose readers took a Feature to be in one Slot, and ADR 0030's reason that a Feature's Builds never overlap still holds, since a Build is the whole Feature's.

## Considered Options

- **Each Feature gets its own workers on top of its Slot.** Rejected: `parallel 2` could then run six Sessions, and `dailyUsd`'s reckoning across Slots would need a second layer.
- **Merge each Ticket's side branch with a merge commit.** Rejected: the branch would stop being one commit per Ticket, which is how a build reads which Tickets are built.
- **Guess independence from the files a Ticket names.** Rejected: a Ticket's files are known only after it's built, and blocking links are what a person wrote down.
- **On whenever a run has spare Slots.** Rejected for now: a repo opts in until it has proven itself on Nightjar's own repo, and then the default can flip.

## Consequences

- One Feature's Tickets can now conflict with each other, which a Feature built one Ticket after another never did. Each landing costs a check run, and a conflict costs a Session.
- Each parallel Ticket pays for a `setup` of its own.
- A Feature's row and Status note show several Tickets building at once.
