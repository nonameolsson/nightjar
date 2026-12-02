# A build takes in the base that holds its merged pull request

A person may merge a Feature's draft while some of its Tickets are still to build, and give the Go again. The next build reuses the Feature's branch, whose name comes from the Feature alone. After a squash or rebase merge, the base holds the merged commits under other hashes, so the old branch is behind its base and clashes with it on every file it changed. Its new draft conflicts with the base, its check runs over the old base (an old lock file is enough to turn it red), and a Conflict fix would have to resolve, by hand, the branch's work against its own merged copy.

So a build that opens a branch whose pull request merged under other hashes first takes in the base with one merge commit, before any Ticket. Its parents are the branch's head and the base; its content is the base plus what the branch did after the merged head, found by replaying those commits onto the base off the branch. The commit carries a `Factory-Merged` trailer that names the merge's commit on the base. The Code host says which pull requests of a branch merged, through the optional `mergedPulls`; one without it, or a replay that clashes with the base, leaves the branch as it was, as before.

## Considered Options

- **Rebase the branch onto the base and force-push it.** Rejected, as in ADR 0011: it drops the `Factory-` trailers that record which Tickets were built, so a Ticket still open after the merge would be built again, and a force push is the step ADR 0010 reads as a person's.
- **Start a new branch from the base.** Rejected: the branch name is the Feature's, the Status note and the Logbook follow it, and the old branch would still be there with its trailers.
- **Leave it to the Conflict fix.** Rejected: it runs only under `--watch` on an open draft, and it would spend a Session resolving the branch against a copy of itself.
