# A Go on a merged branch that clashes with its base is handed back

ADR 0017 has a build take in the base that holds the branch's merged pull request, and a replay that clashes leaves the branch as it was and the build goes on. ADR 0034 then merges the base into a branch behind it, and a merge that would conflict is undone, so the run builds on the branch as it stood and the conflict is the Conflict fix's. Together they let a Go on a merged branch that cannot take its base in build on old code. On Feature #1005 a Go started a build on a branch whose pull request had merged eight days before and that was 152 commits behind its base: 18 Sessions and $10.23 repeated work the base already held, and its last Review round could not go on without a rebase a Session may not make. A Conflict fix cannot help such a branch: it holds work the base has, and resolving the branch against its own merged copy is the job ADR 0017 rejected for it.

So a Go on a branch whose pull request merged is handed back, before setup, Preflight or any Session, when the branch cannot take its base in while its merged work is not taken in: the branch holds the merged pull request's head and not its merge commit, the base holds the merge commit with that head only under other hashes (a squash or rebase merge), and the catch-up clashes, or the Base merge after it is undone for a conflict while that still holds. With git the catch-up replays every such branch, so it is the catch-up that clashes; the build loop holds the Base merge to the same rule. The run takes the Go off, puts needs info on the Feature, and comments with the Cause `outOfReach`: the merged pull request linked and dated, that nothing was built or spent, and three next steps (close the Feature, write a new one for what is left, or delete the branch and its worktree and give the Go again to build from the base). The Logbook records the catch-up's result (`catchUp`: merged, conflicts or none) and the hand-back.

- **Staleness is a clash, not a count.** A branch far behind its base that takes it in cleanly builds as before.
- **A branch with nothing outstanding keeps the Conflict fix.** One that took the base in on an earlier Go holds the merge commit, one rebuilt from the base lacks the merged head, one whose pull request was merged with a merge commit has its head on the base, so a Base merge takes the merged work in, and one whose base lacks the merge commit (the pull request merged into another branch) holds nothing the base has; a Base merge that clashes on any of them goes on as ADR 0034 says.
- **No flag or Signal to build anyway.** Deleting the branch is how a person says it: the build then starts from the base.
- **A Feature with no merged pull request is untouched**, and so are the revisit passes, which make neither the catch-up nor the Base merge.

This replaces ADR 0017's "a replay that clashes with the base, leaves the branch as it was, as before" for a Go, and ADR 0034's "the conflict is the Conflict fix's" for a branch whose merged work is not taken in; the rest of both stands.

## Considered Options

- **Refuse a Go on any merged branch that is far behind.** Rejected: a count of commits says nothing of whether the branch can take the base in, and a Feature whose Ticket was left out of the merge should build it on the new base.
- **Go on and leave it to the Conflict fix**, as before. Rejected: the fix would resolve the branch against its own merged copy, the job ADR 0017 already turned down, and the build spends its Sessions first.
- **Rebuild from the base by itself.** Rejected: it throws away the branch the person may still want, and the branch name, the Status note and the Logbook follow it (ADR 0017). Deleting the branch leaves that choice to the person.
- **A new Cause or view for it.** Rejected: `outOfReach` is the Cause for work Nightjar cannot build as it stands, and the Status note and the page already show a hand-back with its reason.

Settled in Feature #1351, after Feature #1005's third build.
