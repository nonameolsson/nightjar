# Proof: a Ticket's tests run on the base

Have Nightjar run each Ticket's new tests on the code from before the Feature. A test that passes there shows nothing about the change. The idea, and what each verdict means, is in [A Proof run](learn/trusting-the-check.md#a-proof-run-does-the-new-test-fail-without-the-change).

## Turn it on

Proof is off until `factory.json` has [`tests`](reference/factory-json.md#tests). Add one entry for each test runner:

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

- **`files`** says which files are tests. A file that two entries match goes to the first.
- **`run`** runs some of them. Nightjar puts the test files where `{files}` stands.
- **`support`** names files the tests need beside them, such as fixtures. Nightjar copies the ones the Feature changed onto the base with the tests.

Then run [`nightjar doctor`](reference/cli.md#nightjar-doctor). It warns about a glob that matches no file, so a typo does not turn Proof off unnoticed.

### A runner other than Vitest

Nightjar finds the failing tests in the runner's output. By default it reads lines such as `FAIL src/date.spec.ts`, as Vitest prints them. For another runner, set these in `factory.json`'s [`gate`](reference/factory-json.md#gate):

- [`gate.failingTest`](reference/factory-json.md#gatefailingtest): a pattern that names each failing test with its file. Without it, every test that fails on the base comes out as not run.
- [`gate.loadFailure`](reference/factory-json.md#gateloadfailure): a pattern for a file that did not load. You need it when your runner reports such a file as a failing test.

## What you'll see

The draft's **Tests** fold gives the count in its title, such as "Tests: 3 of 5 files proven". In it, a **Proof** section lists the test files of each Ticket and of each Review round:

| Verdict | On the base | What to do |
| --- | --- | --- |
| **proven** | a test in the file fails | nothing |
| **not proven** | the file passes | read the reason beside it |
| **not run** | Nightjar could not tell: the file did not load, or the command or `setup` failed | read the reason beside it |

A file not proven that no Session gave a reason for is not in the fold. It is in view, under **Tests not proven**: ask what it shows, or change it.

`(shows: …)` after a file names the acceptance criterion the Session wrote it for.

Proof never stops a build and changes no Signal. It can change what the Review says of a criterion: see [Proof and the Review's Spec verdict](learn/trusting-the-check.md#proof-and-the-reviews-spec-verdict).

## When a test is not proven

Nightjar gives the Ticket's Session one [Proof round](learn/trusting-the-check.md#a-proof-round-make-the-test-prove-something): make the test fail without the change, or say why it cannot. The round counts toward the Ticket's money cap ([`limits.ticketUsd`](reference/factory-json.md#limitsticketusd)). It does not start when less than $1 is left of that cap or of the day's limit.

If the round fails or leaves the check red, Nightjar undoes it. The Ticket keeps its work from before the round.

## A Review round's tests

A [Review round](learn/the-review.md#a-review-round-the-fix-before-you-read) may add or change tests. Nightjar runs those test files on the base once the round is committed, before the next Review. This includes the last round, and a round that changed nothing but tests.

- The round names the Ticket and each acceptance criterion its test files show. A file keeps the criteria it already shows.
- The round's verdict for a file replaces the earlier one. Every other verdict stays.
- A **proven** file clears the Review's `unverified` issue. A file **not proven** or **not run** does not.
- A file **not run** raises no new issue. A file that cannot load on the base, such as a test of a new module, is not held against its criterion.
- No Proof round follows. The next Review raises the issue again, for the next Review round within [`review.fixRounds`](reference/factory-json.md#reviewfixrounds).
- A new file the round names no criterion for is listed under the Feature itself.

## When there is no Proof run

- `factory.json` has no [`tests`](reference/factory-json.md#tests).
- The Ticket's check stayed red.
- The Ticket changed only test and support files.
- The Feature's Workflow has `output: "note"`.

A Ticket built with [Takes](learn/shape-the-build.md#takes-build-a-hard-ticket-more-than-once) gets one Proof run, on the winning Take, and no Proof round.

<details>
<summary>How the Proof run works</summary>

- It runs outside the sandbox, with the check's shell and environment, in the same base worktree as the [Base run](red-check.md#the-base-run). It runs `setup` there when the worktree needs it, and removes the copied files afterwards.
- When a command ran several files and failed without naming a test in one of them, Nightjar runs that file again by itself. That run gives its verdict.
- After a Proof round that changed files, the check runs, and then the Proof run once more.
- The criterion a file shows is kept on the Ticket's commit, as a `Factory-Test: <file> :: <criterion>` trailer. Nightjar keeps it only when it matches one of the Ticket's acceptance criteria.
- A Review round's commit keeps the same trailer with the Ticket first: `Factory-Test: #<ticket> <file> :: <criterion>`.
- The [Logbook](logbook.md) has a `proof` decision for each Ticket, and one for each Ticket a Review round's run covers. The draft's cost lines show a Proof round as `Proof round`.

</details>

Next: [Verifier](verifier.md)
