# Is the check telling the truth?

Green is not proof. A test can flake, the base can already be red, a new test can pass without the change, and the branch can change what judges it.

Your check is red on a test the Feature never touched, and the agent spends its fix rounds on someone else's bug. Or it is green, and the new test would have passed without the change. Or the check is green because the branch quietly skipped the test that failed. Nobody was there to notice.

So Nightjar asks a few questions before it trusts the check's answer:

- Whose failure is this?
- Was it red before?
- Does the new test show anything?
- Did the branch change the check itself?

## A Flake re-run: red once, green again

A test can fail once and pass the next time, with no change to the code. That is a flaky test, and it is not the Feature's fault.

So before the first fix round, Nightjar looks at the failing tests. When none is in a file the Feature's branch changed, it runs the check once more, on the same commit: a **Flake re-run**. Green, the tests were flaky. No fix round is spent, the [Logbook](watching.md#the-logbook-what-nightjar-did) records it, and the draft's Tests fold lists the flaky tests.

Red again, Nightjar goes on to ask the base.

<details>
<summary>How Nightjar finds the failing tests</summary>

- It reads them from your check's output, with `factory.json`'s [`gate`](../reference/factory-json.md#gate). The default reads Vitest's output.
- A check whose output names no failing test gets no re-run. Nightjar may [run `setup` again](../red-check.md#setup-runs-again), and then the fix rounds start.
- A failing test whose name gives no file counts as in the change, so it gets no re-run.

The rest of the mechanics: [When the check is red](../red-check.md).

</details>

## A Base run: was it red before?

Your base branch can be red already. Then a test fails on the Feature's branch because it failed before the Feature began.

So when the re-run is still red, and every failing test is outside the change, Nightjar runs your check once on the base commit: the commit the Feature's branch started from. That is the **Base run**. It runs apart from the Feature, outside the sandbox.

Then each failing test is judged on its own:

- **The base fails it too.** It is a **Base failure**: red before the Feature, and outside its files, so not the Feature's to fix.
- **The base passes it.** It is the Feature's own, even outside the Feature's files. The fix rounds run on it, and are told which tests were already red.

One Base run serves the whole run. Every later Ticket and Feature on the same base commit is judged against the same answer.

## Base failures: red on the base too

A check whose only failing tests are Base failures passes. No fix round is spent, and the Feature goes on to its next Ticket.

A Base failure excuses only a test in a file the Feature did not change. Say you give a Feature the Go to fix a red test. If that test could pass as a Base failure, the Feature would be done with its own work undone.

So a red test in a file the Feature changed gets fix rounds, however red the base was. The agent is told when Nightjar knows the test was red before. If it stays red, the Feature is handed back to you, and the draft says it is red on the base too.

An excused test still holds the Feature: it is not complete while the base is red. When its build ends with Base failures:

- the draft pull request's Build fold gets a **Red on the base too** section, with the excused tests and the base commit, and Your move links it;
- the Status note says the Feature is built, and the check is red on the base too;
- it is not handed back to you, and its Review runs as for any built Feature;
- it is never [Published](talk-back.md#publish-out-of-draft), though you can still merge it.

## The report Feature: a red base, told once

A red base would show on every Feature built on it. You need to hear about it once, not on every draft.

So Nightjar keeps one **report Feature** per repo on your Tracker. It names the base branch, the base commit and its Base failures. It also says what your Code host's own checks say of that commit. When they pass there, the cause is this machine, such as an OS limit or a tool version, not the code.

The report Feature is made with no Go, no Signal and no assignee. Nightjar rewrites it when the base commit or its failures change. When a Base run on the head of the base branch is green, it closes it.

To have Nightjar fix the base, give the report Feature the Go and assign it to yourself. It is built like any Feature. The steps and the Tracker's part: [The report Feature](../red-check.md#the-report-feature).

## A Proof run: does the new test fail without the change?

A test that passes without the change shows nothing. Yet it reads as green in the draft, like one that does.

So with [`tests`](../reference/factory-json.md#tests) in `factory.json`, Nightjar checks the tests each Ticket writes. Once a Ticket's check is green, it takes the test files the Ticket added or changed, and runs them on the base commit, without the change. That is the **Proof run**.

Each test file comes out with one of three verdicts:

- **proven**: it fails on the base, on a test in that file. It shows what the Feature changed.
- **not proven**: it passes on the base. It passes without the change, so it shows nothing of it.
- **not run**: Nightjar could not judge it, such as a file that did not load. It is never counted as proof.

The draft's Tests fold has a **Proof** section that lists each test file and its verdict. A file not proven that no Session gave a reason for stays in view instead, under **Tests not proven**. Without [`tests`](../reference/factory-json.md#tests), there is no Proof run. The steps: [Proof](../proof.md).

## A Proof round: make the test prove something

A test file not proven is worth one more try. So Nightjar resumes the Ticket's Session in a **Proof round**: these tests pass without your change, so make them fail without it, or say why they cannot.

After a round that changed files, your check runs, with its fix rounds, and then the Proof run once more. A file still not proven keeps the Session's reason beside it, in the Tests fold. A good reason exists: a test of behaviour the base already has, say.

Proof never stops a build. A Proof round that fails is undone, and the Ticket keeps its green work from before the round. It changes no Signal.

<details>
<summary>What a Proof round costs</summary>

- A Ticket gets one Proof round at most, and none for a file not run.
- It counts toward the Ticket's money cap, not its fix rounds ([The caps on a Ticket](spending-and-waiting.md#the-caps-on-a-ticket-what-one-ticket-may-spend)).
- It does not start when too little of that cap, or of the Daily limit, is left.

</details>

## Proof and the Review's Spec verdict

A criterion can look met on tests that prove nothing. Proof tells the [Review](the-review.md) when that is so.

When the repo has [`tests`](../reference/factory-json.md#tests), each Ticket's Session names the acceptance criterion each of its test files shows. The draft shows it beside the file. Then, when Spec calls a criterion `met`, but every test that names it is not proven, the criterion counts as `unverified`. As the [verdict](the-review.md#the-verdict-nightjar-decides-not-the-model) goes, that is an `agent` issue, and a Review round adds a test that shows it.

A criterion with a proven test, or with no test that names it, adds no issue.

[A Review round's tests](../proof.md#a-review-rounds-tests) are Proof-run too, so the next Review can see whether the issue is settled.

## A Tripwire: the branch changed what judges it

The check judges the branch. But the branch can change the check: loosen a lint rule, skip a failing test, or edit the CI workflow. Then green means nothing, and no Session or Review would tell you so.

A **Tripwire** is a change no Ticket asked for to what judges the branch. Two things trip one:

- **A guarded file** that the branch changes, adds or deletes: your check's config, the CI workflows, `factory.json`, or a rules file the Review reads. Add your own with [`tripwires`](../reference/factory-json.md#tripwires).
- **An added line that skips a test or quiets a check**, such as `.skip(` or `eslint-disable`. Text inside quotes does not count, and outside a test file `.skip(` and `.only(` count only on a test function, by [the rules for Tripwires](../pull-request.md#tripwires).

Nightjar's own code looks for them on every push. No Session decides it, so nothing in the diff can talk Nightjar out of one.

A Tripwire refuses nothing. The push goes up, the Review runs, and the draft's Your move has a line for each Tripwire, with the full list in its Build fold. Then the Feature gets [needs a person](signals-and-the-go.md#needs-info-and-needs-a-person-nightjar-hands-it-back), with the Cause **Tripwire** ([Five families](the-cause.md#five-families-what-kind-of-move)). The draft is never Published while one holds.

A Ticket or the Feature that names the file lifts its Tripwire. Every guarded file, and the ways to lift one: [Tripwires](../pull-request.md#tripwires). Why it was built this way: [ADR 0050](../../adr/0050-a-tripwire-holds-a-feature-for-a-person.md).

## One Feature, four questions

Nightjar builds #42 in `acme/widgets`, a dark theme and its toggle, with [`tests`](../reference/factory-json.md#tests) set. Here is what the check is asked:

| What happened | What Nightjar did | Your move |
| --- | --- | --- |
| The check is red on `date.spec.ts`, which the Feature never touched | a Flake re-run: green, so no fix round, and the draft lists the flake | none |
| The check is red on `export.spec.ts`, outside the change, twice | a Base run: the base fails it too, a Base failure, so the check passes and the report Feature opens | give the report Feature the Go, or fix the base yourself |
| The toggle's new test passes on the base | not proven, so a Proof round: the test now reloads the page, and it is proven | none |
| A Session adds `.skip(` to a slow test | a Tripwire: the draft lists it, and the Feature gets needs a person | undo the line, or name it in a Ticket, then give the Go |

## What it unlocks

A red check is the Feature's own, or Nightjar tells you why it is not. Fix rounds go only to failures the Feature caused, or that sit in files it changed. A red base reaches you once, as one Feature to fix.

A green check means something too. Each new test is shown to fail without the change, or the draft says it does not. And if the branch changed what judges it, the Feature waits for you to look.

Next: [Shape the build: Workflows](shape-the-build.md)
