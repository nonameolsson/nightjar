# When the check is red

What Nightjar does when your repo's check fails, whether the worktree's dependencies or tests the Feature did not touch are to blame, and how a red base reaches you once.

The first red check of a run goes through one more step before any fix round. When the repo has a [`setup`](configure.md#setup-install-what-the-build-needs) command, Nightjar runs it again in the Feature's worktree, outside the sandbox, and then runs the check again. It does this because a check that fails on dependencies that are missing or half installed (an install the network cut short, say) fails the same way whatever the Feature's code holds, and no fix round can mend it: a Session has no network to reinstall with. Nightjar matches no error text. The rerun tells the two apart:

- **The check is green.** The worktree was at fault. No fix round runs, and the Ticket counts as built. The Logbook records a `setup` decision that says setup ran again because the check was red, and that the check then passed.
- **The check is still red.** The code is at fault, and the fix rounds go on as below, with the Cause **Check failed** if they do not mend it.
- **Setup fails on the rerun.** The Feature stops before any fix round with the Cause **Machine problem** and the end of what setup printed. See [The check fails on missing dependencies](troubleshooting.md#the-check-fails-on-missing-dependencies).

It runs once per run, so a later red check goes straight to what follows. A repo with no `setup` command gets no rerun, and neither does a check that could not run at all (the shell could not find the command). The rerun's time counts toward the run, and it costs no Session.

Before a red check's first fix round, Nightjar tells a flaky test or an already red base from the Feature's own failure: why, and what each answer means, is in [Is the check telling the truth?](learn/trusting-the-check.md#a-flake-re-run-red-once-green-again).

Nightjar asks this before the first fix round of a piece of work (see [Limits](limits.md)). It reads the failing tests from the check's output (the [`gate`](reference/factory-json.md#gate)'s failing-test pattern, Vitest's by default), so a check that names no failing test goes straight to the fix rounds.

- **The Flake re-run.** It runs when no failing test is in a file the Feature's branch changed. A green re-run makes the Logbook record a `flaky` decision, and the draft lists the tests under "The check had a flake". A test whose name gives no file counts as in the change, so it gets no re-run.
- **The Base run.** The base commit is the branch's merge-base with the remote base branch. The check runs there in a base worktree of its own beside the Feature worktrees (`~/.nightjar/worktrees/<repo>-<hash>/.base`), outside the sandbox. That worktree is checked out detached at the base commit, reset and cleaned between Base runs, and runs `setup` only when it is new or a file setup installs from changed. The Base run gets no re-run of its own: a test the base fails once is the base's ([ADR 0029](../adr/0029-a-check-red-only-on-the-base-passes-and-the-base-is-run-to-tell.md)).
  - The fix rounds on the Feature's own failing tests are told the base passes them, and are given the Base failures as already red. Whether a round left "the same failure" is judged on the Feature's own failing tests alone.
  - A Base run that cannot answer (its `setup` fails, its check cannot run, or it names no failing test) leaves the fix rounds as they would be without it.

A later Ticket or Feature on the same base commit reuses the Base run's answer, one that answers nothing included, and one that arrives while it runs waits for it. The answers are kept per run in `.factory/base-runs.json` and dropped when the run ends, so a later run, on a machine that may have changed, judges afresh. Each Base run a piece of work is judged by is a `baseRun` decision in its Logbook: the base commit, the base's failing tests or why it had no answer, each test's verdict, and whether the answer was shared.

A Feature that ends its build with Base failures gets a publish mark that says `complete=no`, so [`publish`](reference/factory-json.md#publish) never takes it out of draft. It still references the Feature, so merging it by hand closes the Feature.

## The report Feature

A red base reaches you once per repo, as one report Feature on your Tracker: what it says and when it closes is in [The report Feature](learn/trusting-the-check.md#the-report-feature-a-red-base-told-once).

Each Base run the store records is watched by `src/base-report.ts`. It makes the report Feature through the Tracker's `createFeature`, and its body starts with the hidden marker `<!-- nightjar:base-red -->`. A second hidden line, `<!-- nightjar:source=base-red key=<repo> -->`, is what the Tracker's marker search finds it by, as it finds a [Source](sources.md)'s Features. So a run finds the report again, on this or any later run, and never makes a second one for the repo. It is written outside the sandbox, as a build's other Tracker calls are, and never from the end of a build.

- **A red Base run** on a commit of the base branch opens the report, or rewrites the one already open when the base commit or the tests changed. On a Code host that cannot read a commit's checks (the optional `commitChecks`, which GitHub has and Azure Repos does not), or when that read fails, it says only that the base is red here, and claims nothing about them.
- **A green Base run** on the head of the base branch closes it through the Tracker's optional `closeFeature`, unless it carries the Go: then it is your Feature, and Nightjar only rewrites its body to say the base is green. On a Tracker without `closeFeature`, or one that refuses, it rewrites the body to say the base is green and leaves it open for you to close.
- **A Base run that could not answer** changes nothing.

Give the report Feature the Go (and assign it to yourself) to have Nightjar fix the base: it is built like any Feature of one Ticket. A Tracker without `createFeature` and `featuresFrom` gets no report, only a line in the run's output; one without `rewriteFeature` keeps the text the report was made with. Do not name a Source `base-red`: its Features would be taken for the report.
