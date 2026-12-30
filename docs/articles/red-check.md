# When the check is red

What Nightjar does when your repo's check fails, when it skips the check, and what you do when the base branch is red.

A red check is not always the Feature's fault. Before Nightjar spends a fix round, it asks these questions, in this order:

1. **Are the dependencies broken?** Asked only when the check names no failing test. It runs `setup` again, then the check.
2. **Is it already known to be red on the base?** A Base run made earlier on the same base commit can answer at once, for tests in files the Feature did not change.
3. **Is the test flaky?** It runs the check once more on the same commit.
4. **Was it red before the Feature?** It runs the check on the base commit.

Only what is left goes to the fix rounds, up to [the limit](limits.md#every-limit-its-default-and-its-key). Why it asks, and what each answer means, is in [Is the check telling the truth?](learn/trusting-the-check.md).

Nightjar finds the failing tests in the check's output, with [`gate.failingTest`](reference/factory-json.md#gatefailingtest). The default reads Vitest's output. So set the pattern if your check runs another test runner. A run time at the end of a name your pattern finds, such as `(12 ms)`, is left out.

Two failing tests are the same test only when their names are the same. `waits 5s` and `waits 10s` are two tests.

## Setup runs again

An install that the network cut short makes the check fail, whatever the code holds. Such a check usually names no failing test. A Session has no network, so it cannot reinstall.

So when a red check names no failing test, Nightjar runs your [`setup`](configure.md#setup-install-what-the-build-needs) command and the check again, before any fix round. It does this at most once in a build.

- **The check is green:** the dependencies were at fault. The build goes on, with no fix round spent.
- **The check is still red:** Nightjar goes on to the next question.
- **Setup fails:** the Feature stops with the Cause **Machine problem**. See [The check fails on missing dependencies](troubleshooting.md#the-check-fails-on-missing-dependencies).

A check that names a failing test gets no second `setup`. That holds for a test that fails on a missing package too: the Flake re-run and the Base run tell whose it is. A repo with no `setup` command skips this, and so does a check that could not run.

## The Flake re-run

Nightjar runs the check once more when no failing test is in a file the Feature changed. If it is green now, the draft's Tests fold lists the tests under "The check had a flake".

When the output names no failing test, Nightjar skips this question and the ones on the base, and starts the fix rounds.

## The Base run

If the check is still red outside the Feature's files, Nightjar runs it on the commit the branch started from.

- **A test the base fails too** is a Base failure. When only those are left, the check counts as passed.
- **A test the base passes** is the Feature's to fix. The fix rounds are told which other tests were already red.

**A test in a file the Feature changed is always the Feature's to fix,** even when the base fails it too. So is a test whose name gives no file. Nightjar never runs the base to ask about one, and the result does not depend on which build came first.

When a Base run has already shown such a test red, the fix round is told to look for an old fault. If the rounds cannot fix it, the Feature is [handed back](troubleshooting.md#the-check-stayed-red-after-a-ticket). The draft's **The check fails** section then says the test is red on the base too.

A Feature with Base failures stays a draft: [`publish`](reference/factory-json.md#publish) never takes it out. You can still merge it, and that closes the Feature.

<details>
<summary>How the Base run works</summary>

- It runs outside the sandbox, in a worktree of its own: `~/.nightjar/worktrees/<repo>-<hash>/.base`. It runs `setup` there when the worktree is new or a file setup installs from changed.
- In a [Conflict fix](learn/talk-back.md#a-conflict-fix-nightjar-merges-your-base-in) it checks the base commit being merged in. A file that only the base changed is not one the Feature changed.
- Every Ticket and Feature on the same base commit shares one answer. The answers are in `.factory/base-runs.json`, and go when the run ends.
- It also runs after a fix round that leaves only tests outside the Feature's files red, when the base commit has no answer yet.
- When the Base run gives no answer, such as when its `setup` fails, the fix rounds go on without it.
- The Logbook has a `baseRun` decision for each one, with how long it took. A shared answer has no length.

Why it was built this way: [ADR 0029](../adr/0029-a-check-red-only-on-the-base-passes-and-the-base-is-run-to-tell.md). Why it excuses no test in a changed file: [ADR 0070](../adr/0070-a-check-is-skipped-on-files-already-green-and-a-known-red-base-excuses-less.md).

</details>

## When Nightjar skips the check

A Session can end with every file as the last green check found it. A Review round that declines every issue is one. Nightjar then runs neither [`quickCheck`](reference/factory-json.md#quickcheck) nor the [`check`](reference/factory-json.md#check), and goes on as after a green one. The terminal and the [Logbook](logbook.md#what-each-check-did) say so.

Both commands run again when any of these is true:

- A file was added, changed or removed. A file git ignores does not count.
- Someone made a commit, or the base branch was merged in. Nightjar's own commit of the checked work does not count.
- The last check was red, or passed only on Base failures.
- [`setup`](reference/factory-json.md#setup) ran.
- The `check` command is another one.
- The last green check was on a Ticket and this one is on the whole Feature, or the other way round.
- The build is new, or Nightjar started again.

Three checks always run: the repeat after `setup`, the Flake re-run, and the check on a [Conflict fix](learn/talk-back.md#a-conflict-fix-nightjar-merges-your-base-in) whose merge had no conflict.

Why: [ADR 0070](../adr/0070-a-check-is-skipped-on-files-already-green-and-a-known-red-base-excuses-less.md).

## The report Feature

When the base branch is red, Nightjar makes one Feature about it on your Tracker, and keeps it up to date. What it says is in [The report Feature](learn/trusting-the-check.md#the-report-feature-a-red-base-told-once).

**To have Nightjar fix the base,** assign the report Feature to yourself and give it the Go. It is built like any Feature of one Ticket.

**To fix it yourself,** mend the base branch. Nightjar closes the report after a Base run on the head of the branch is green. A report that carries the Go stays open, as it is your Feature then.

Do not name a [Source](sources.md) `base-red`: Nightjar would take its Features for the report.

With a [Tracker module of your own](another-tracker.md), what you get depends on what it can do:

| The module lacks | What happens |
| --- | --- |
| `createFeature` or `featuresFrom` | no report, only a line in the run's output |
| `rewriteFeature` | the report keeps its first text |
| `closeFeature` | the report says the base is green, and you close it |

Next: [Proof](proof.md)
