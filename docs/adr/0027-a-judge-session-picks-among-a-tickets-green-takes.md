# A judge Session picks among a Ticket's green Takes

A Ticket with a `**Takes:**` line is built more than once, from the same commit, one Take after another in the Feature's worktree: each Take is a build Session and its fix rounds, kept as a commit on a side branch of its own, and the worktree goes back to where it started before the next. Nobody is at the keyboard to pick the best, so Nightjar picks. Only a Take whose check ends green can win. One green Take wins alone. Among several, one read-only Session, the judge, reads each green Take's diff against the Ticket and its acceptance criteria and names the winner with its reason; a judge that fails, reaches its cap or answers out of shape leaves the pick to a fixed rule, the fewest fix rounds and then the smallest diff. The winner becomes the Ticket's commit on the Feature's branch; every other Take stays on its side branch, and the pull request names each with why it lost. Takes cost what their Sessions cost, against the daily limit like any other Session: a Take that the allowance cannot cover is not started, and the pick is made among those that ran.

## Considered Options

- **A person picks, as Arco's bake-offs and Codex's attempts leave it.** Rejected: the build has nobody to ask, and stopping it to wait for a pick undoes what Takes are for.
- **The fixed rule alone.** Rejected: it prefers the smaller diff, and a smaller diff is often the one that does less of what the Ticket asks.
- **The Review picks.** Rejected: the Review reads the whole Feature after its last Ticket, while a later Ticket builds on the pick, so the pick must be made when the Ticket is built.
- **Takes side by side, each in its own worktree.** Rejected for now: each worktree runs `setup` and needs its own ports, and N Sessions' caps are held at once against the daily limit. One after another holds one Slot and one Session's cap at a time.
