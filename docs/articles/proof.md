# Proof: a Ticket's tests run on the base

Check that the tests a Ticket writes fail without the Feature's change. It is off until `factory.json` has `tests`.

A test that passes without the Feature's change shows nothing, yet it reads as green in the draft like one that does. With [`tests`](reference/factory-json.md#tests) in `factory.json`, Nightjar checks the tests each Ticket writes. Once a Ticket's check is green (green on Base failures too), the **Proof run** takes the test files the Ticket added or changed (those an entry's `files` match) and runs them on the base commit the branch holds, outside the sandbox, in the base worktree the Base run uses:

```json
"tests": [
  { "files": ["src/**/*.spec.ts"], "run": "npx vitest run {files}" },
  {
    "files": ["e2e/**/*.test.ts"],
    "run": "npx playwright test {files}",
    "support": ["e2e/fixtures/**", "e2e/pages/**"]
  }
]
```

- It waits its turn in the base worktree with the Base runs, runs `setup` there when the worktree needs it, copies in the Ticket's test files and every file the Feature changed that matches a `support` glob, and runs each entry's `run` with `{files}` replaced by its own files, each quoted for the shell and relative to the worktree's root. A file two entries match goes to the first. The commands get the check's shell and environment, reserved ports included. Afterwards the worktree is put back as the base commit has it, the copied files removed.
- Each file's verdict is read from its command's output with the repo's `gate`, as a red check's is:
  - **proven**: the command fails on the base and the gate names a failing test whose name holds the file's path. The test shows what the Feature changed.
  - **not proven**: the command passes on the base. The test passes without the change.
  - **not run**: the command fails on the base but names no failing test in the file (it did not load, the runner crashed), the command could not run, or `setup` failed there. The reason is kept.
- A command that ran several files can fail for one of them alone. So when it fails and names no failing test in a file, that file runs again by itself, in the same turn: the entry's `run` with `{files}` holding just that file, with the same copied files, shell and environment. That run gives its verdict, read the same way: passing alone, it is not proven (and gets the Proof round); failing with a test named in it, proven; failing with none named, not run. A file whose command ran it alone is not run again, nor is any file when the command could not run or `setup` failed. A Proof run after a Proof round, and the one Proof run on the winning Take of Takes, re-run files the same way.
- A runner whose output the default `failingTest` pattern (a `FAIL name` line, as Vitest prints) does not read needs a `gate` whose `failingTest` names its failing tests with their file, or every red file comes out not run. A runner that reports a file it could not load as a failing test needs [`gate.loadFailure`](reference/factory-json.md#gateloadfailure) too, a pattern whose first group is that file (the default reads Vitest's `x.spec.ts [ x.spec.ts ]`): a name it matches is not counted as proof, so the file is not run, not proven.
- [`nightjar doctor`](reference/cli.md#nightjar-doctor) warns, never fails, when a `tests` entry has `files` or `support` globs that match no file in the checkout, naming the entry and its globs, so a typo does not silently turn Proof off.
- There is no Proof run for a repo without `tests`, for a Ticket whose every changed file matches a `files` or `support` glob (a Ticket that only adds tests), for a Feature whose Workflow has `output: "note"`, or for a Ticket whose check stayed red. A Ticket built with Takes gets one on the winning Take only.

When a file is not proven, Nightjar resumes the Ticket's Session once, in a **Proof round**: these tests pass without your change, so make them fail without it, or say why they cannot. The Session is handed the files and the output of the commands that ran them on the base, cut from the middle as a fix round's report is: for a file run again alone, the shared command's output and its own run's.

- Its answer is the build answer, which may now list, per file, why it cannot fail on the base (a test of behaviour the base already has, say).
- After a round that changed files, the quick command, the check and its fix rounds run as after any Session, and then the Proof run once more; the Ticket's commit holds what the round changed. A round that changed nothing runs nothing again.
- A file still not proven keeps the Session's reason in the Proof section.
- A Ticket gets at most one Proof round, and none for a file not run or on the winning Take of Takes. It counts toward the Ticket's money cap ([`limits.ticketUsd`](reference/factory-json.md#limitsticketusd)), not its fix rounds, and it is not started when what is left of that cap, or of the day's limit, is under $1.
- Proof never stops a build: a round that gives up, fails, is paused, or leaves the check red after its fix rounds is undone, and the Ticket commits its green work from before the round with the first Proof run's verdicts. A pause then comes once the Ticket is committed.
- The ledger records the round and its fix rounds as step `proof`, and the draft's cost lines show it as `Proof round`. The status file, the live view and [`nightjar ui`](reference/cli.md#nightjar-ui) show it as `Proof round`; in the Steps bar the Tickets stage is passed after a round, as after a Quick round.

The Proof section names the acceptance criterion each test file shows. When the repo has `tests`, the build Session's prompt asks for an optional `tests` list in its answer, each entry a `{ file, criterion }`: a test file it added or changed, and the Ticket's acceptance criterion it shows, copied as the Ticket words it. A repo without `tests` is not asked, and a list it gets anyway is ignored.

- Nightjar keeps an entry whose file the Proof run covered (a test file the Ticket changed that an entry's `files` match, so none for a Ticket that only adds tests) and whose criterion is one of the Ticket's acceptance criteria, as the checklist under its "Acceptance criteria" heading words them. A leading `- [ ]` and the spacing are ignored when comparing, and the Ticket's own wording is what is kept. A file named twice keeps its first entry. The rest are dropped, without a word to the Session.
- The kept entries are written as `Factory-Test: <file> :: <criterion>` trailers on the Ticket's commit, one per file, so a later run reads them back from the branch (`git log --format=%B`). For a Ticket built with Takes they are on the winning Take's commit.
- The `bug` Workflow's `test` answer, and its "Test that shows the bug" section, are unchanged: `tests` is a separate list.

The draft gets a `## Proof` section listing, per Ticket, each test file and its verdict, with the reason beside one not run, or beside one not proven when the Proof round gave one, and `(shows: <criterion>)` after it when a criterion was named for the file; it is left out when no file ran. Each run writes the section again: a Ticket built on the branch that this run did not prove keeps the verdicts of its last Proof run, read from the Feature's Logbook. The Logbook gets a `proof` decision per Ticket, from its last Proof run, with how many files were proven, not proven and not run, and each file's verdict. Proof stops no build: it changes no Signal and no Publish decision. It reaches the [Review](learn/the-review.md#the-verdict-nightjar-decides-not-the-model) in one way: an acceptance criterion the Spec axis calls `met` counts as unverified when every Proof result that names it (by the criterion in its `(shows: …)`) is not proven, so it becomes an `agent` issue that holds the verdict and goes to a Review round, as one the axis calls `unverified` does. A criterion with a proven file among its results, or with none, adds no issue.
