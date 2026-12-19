# A build run merges the base into a branch behind it

ADR 0007 had Nightjar never merge the base into a Feature's branch, and only say in the draft's body that the base had moved (a note never built). A Feature can be built over many runs and many hours, and every run went on from the base the branch was cut from. A fix on the base never reached it: a branch cut at 10:00 built its next Ticket at 18:00 over a spec the base had fixed at 10:09, and three fix rounds spent themselves on a failure the base no longer had. The Flake re-run and the Base run did not catch it, as the Feature had changed that spec file.

Now each build run (`--watch`, `--once`, `nightjar build`) starts with a Base merge: right after it opens the Feature's worktree and takes in a merged pull request's base (ADR 0017), and before setup, Nightjar merges the base into the branch when the branch is behind it. A clean merge is committed as `Merge <base> into the branch`, with a `Factory-Base` trailer naming the base commit, and goes out with the run's next push; setup runs again when the merge changed a file it installs from. A merge that would conflict is undone, and the run builds on the branch as it stood: the conflict is the Conflict fix's (ADR 0011). No check runs for the merge alone: the run's next check covers it, and a failure it brings is the Feature's to fix, as making the Feature work on today's base is part of the work. A base with Base failures is merged all the same: ADR 0029 holds the Feature back from complete while they remain. The Logbook records each Base merge, merged or undone, and the live view says so; the draft's body does not.

A branch with no commit of its own is the one exception: it is fast-forwarded to the base with no merge commit and no `Factory-Base` trailer, and the Logbook records it as a merged Base merge all the same. A merge commit on an untouched branch would look like work, and drafts and counts that read the branch's own commits would see it.

It runs whether or not the Feature has a draft, and whether or not a person engaged with one: the Go is the person handing the branch back to Nightjar, and the run pushes Ticket commits to it anyway. It is always on, with no `factory.json` key. It runs before any Ticket, so every Take of a Ticket starts from the same commit (ADR 0027). A worktree that keeps a Session the usage limit cut off gets no Base merge, as it gets no catch-up: the work that Session left waits for it to go on. The revisit passes (Pull-check fix, Feedback round under `--watch`, Conflict fix) do not merge the base. ADR 0029's merge of a base that turned green on its Base failures, before Nightjar publishes, stays its own step.

This replaces ADR 0007's last sentence; the rest of ADR 0007 stands.

## Considered Options

- **Rebase onto the base.** Rejected, as in ADR 0011: it rewrites pushed commits, a person's checkout and Nightjar's own worktree diverge from the branch, and Take side branches no longer start from the branch.
- **Merge only when a red check's failing tests are in files the base changed since the fork.** Rejected: it acts only after a fix round is spent, and guesses which base changes matter.
- **Merge before every Ticket, not once per run.** Rejected for now: more merges and checks for a case a run that lasts hours rarely meets; a new run is when a branch is most often stale.
- **Check engagement first, and leave an engaged draft alone.** Rejected: a build run runs only on the person's Go, and pushes to the draft anyway; ADR 0004's rule is about pushes Nightjar makes unasked, in the revisit pass.
- **Run the check right after the merge.** Rejected: a whole check to tell "the merge broke it" from "the Ticket broke it", when the fix is the Feature's either way.
- **Resolve a conflicting merge with a Session at the start of the run.** Rejected: the Conflict fix does that, within its own limits, and a run should not stop before its first Ticket for it.
- **Hold the merge while the base has Base failures.** Rejected: the branch's own base may be as red, and ADR 0029 already keeps such a Feature from complete.
- **A `factory.json` key to turn it off**, or folding it under `conflicts.enabled`. Rejected: a clean merge is the low-risk step, and a Conflict fix is a different one.

Grilled after Feature #720's branch failed its check on a spec the base had already fixed; how other software factories handle a moving base is in `docs/research/feature-queue-branching.md` (none updates a branch on its own).
