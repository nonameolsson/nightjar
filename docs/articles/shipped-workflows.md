# Ready-made Workflows

Copy a [Workflow](workflows.md) that ships with Nightjar instead of writing your own. Each one is a file in [`templates/workflows/`](../../templates/workflows/).

## Pick one

These change how each Ticket is built, or what the Feature gives you:

| Your Feature | Workflow |
| --- | --- |
| Fixes a bug | [`bug`](#bug-prove-it-then-fix-it) |
| Restructures code and changes nothing it does | [`refactor`](#refactor-change-the-structure-prove-nothing-else-changed) |
| Moves to a new library, version or API | [`migrate`](migrate.md) |
| Must have a test for every acceptance criterion | [`qa`](#qa-build-test-first-then-cover-every-acceptance-criterion) |
| Is a question, not a change | [`exploration`](#exploration-answer-a-question-change-no-code) |

These build the Tickets as usual, then run Steps on the whole Feature's diff before the [Review](learn/the-review.md):

| Workflow | What it does after the last Ticket | At most |
| --- | --- | --- |
| [`docs`](../../templates/workflows/docs.json) | Finds the docs the diff made wrong, and fixes them. | 3 rounds, $5 |
| [`tests`](../../templates/workflows/tests.json) | Writes tests for changed behaviour that none covers. | 3 rounds, $5 |
| [`properties`](../../templates/workflows/properties.json) | Tests what must hold for every input against many made-up ones, and fixes what the Feature broke. [It needs a library](#properties-what-must-hold-for-every-input). | 3 rounds, $5 |
| [`simplify`](../../templates/workflows/simplify.json) | Makes the diff's code simpler, with the same behaviour. | $5 |
| [`performance`](../../templates/workflows/performance.json) | Fixes code that gets slower as data grows. [It reads, and does not measure](#performance-a-reading-not-a-measurement). | 2 rounds, $5 |
| [`accessibility`](../../templates/workflows/accessibility.json) | Fixes WCAG 2.2 faults in the UI code. [It does not open the page](#accessibility-the-code-not-the-rendered-page). | 2 rounds, $5 |
| [`security`](../../templates/workflows/security.json) | Reads the diff as an attacker would, on `opus`, and fixes what it can. | 2 rounds, $5 |
| [`deps`](../../templates/workflows/deps.json) | Checks changed dependencies and licences, and removes what is not needed. [It has no network](#deps-and-the-network). | 2 rounds, $3 |
| [`code-review`](../../templates/workflows/code-review.json) | Reviews the Feature as one change, on `opus`, and fixes what it can. [Why, beside the Review](#code-review-fixes-before-the-review). | 2 rounds, $5 |
| [`changelog`](../../templates/workflows/changelog.json) | Adds the Feature to `CHANGELOG.md`. | $2 |
| [`design-review`](../../templates/workflows/design-review.json) | Looks at the changed screens in the running app, and polishes them. [It needs some setup](running-app.md#set-up-design-review). | 3 rounds, $8 |

The limits on rounds and cost hold for the Step that makes the changes. What a Step leaves for you goes in the pull request body.

**None of these can stop a Feature.** A scan that must pass goes in the [`check` command](workflows.md#a-scan-that-must-pass-doesnt-go-in-a-step).

## Add it to your repo

1. Open a file above, or use **Copy JSON** on the Workflows page of [`nightjar ui`](reference/cli.md#nightjar-ui).
2. Paste it as one entry of `factory.json`'s [`workflows`](reference/factory-json.md#workflows), under its name.
3. Name it in the Feature:

   ```markdown
   **Workflow:** tests
   ```

The prompts are yours once copied. Change them to fit your repo.

## Put several in one Workflow

A Feature picks one Workflow. To run several on every Feature, copy their Steps into one Workflow's `steps`, and make it your [`defaultWorkflow`](reference/factory-json.md#defaultworkflow).

Steps run in the order you list them. This order works: `tests`, `properties`, `simplify`, `performance`, `accessibility`, `design-review`, `security`, `deps`, `code-review`, `docs`, and `changelog` last.

Every Step costs money on every Feature, so take only the ones you need. Don't make `refactor` your default: it tells every Ticket to change no behaviour.

## `bug`: prove it, then fix it

The agent writes a test that shows the bug and sees it fail. Then it fixes the code and sees the test pass. The draft's Tests fold names the test under "Test that shows the bug".

The whole entry, from [`bug.json`](../../templates/workflows/bug.json):

```json
{
	"workflows": {
		"bug": {
			"prompt": "This Ticket is a bug. Reproduce it with a test before you fix it:\n\n1. Write a test that shows the problem, in the repo's own test setup and beside the code it covers.\n2. Run it and see it fail, for the reason the Ticket describes. A test that fails for another reason, or passes, does not show the bug: change it until it does.\n3. Fix the code, not the test.\n4. Run the test again and see it pass.\n5. Keep the test in the change.\n6. In your final answer, set \"test\" to the file and name of the test that shows the bug, and say in the summary how you saw it fail and then pass."
		}
	}
}
```

## `refactor`: change the structure, prove nothing else changed

Each Ticket's Session first makes sure tests pin what the code does. Then it changes the structure in small steps, and leaves every assertion as it was.

After the last Ticket, the `verify` Step reads the whole diff for changes of behaviour. It puts back what was plainly not meant, and lists the rest for you.

Use it for a Feature that [`nightjar survey`](survey.md) proposed. To tidy the code of any other Feature, use `simplify`. Copy it from [`refactor.json`](../../templates/workflows/refactor.json).

## `exploration`: answer a question, change no code

Each Ticket writes a note under `docs/research/` with the findings, their sources and a recommendation. The Feature then comes back to you to read it. Copy it from [`exploration.json`](../../templates/workflows/exploration.json).

## `qa`: build test-first, then cover every acceptance criterion

Each Ticket's Session writes a test for each acceptance criterion and sees it fail, before it writes the code.

After the last Ticket, the `cover-criteria` Step adds a test for any criterion that still has none. A criterion the code does not meet goes on the list for you. Copy it from [`qa.json`](../../templates/workflows/qa.json).

## `properties`: what must hold for every input

An ordinary test checks one example. A **property test** checks a **Property**: something that must hold for every input the code can get, such as "a file that is written reads back the same". A library makes up many inputs to find one that breaks it.

After the last Ticket, the `properties` Step:

1. lists the Properties the changed code must keep, or says there are none;
2. writes a property test for each, and runs it;
3. fixes the code where the Feature broke one, and keeps the input that showed it as an ordinary test.

The property tests stay in the branch, so your [`check`](configure.md#check-is-the-work-good) runs them from then on, for later Features too.

A fault that was there before the Feature is never fixed here, so the draft holds only what you asked for. The Step lists it for you, with the input that shows it, beside any case it can't settle.

**Your repo needs a property testing library first**, on the branch the Feature starts from, since a Session has no network to install one. Any will do, such as fast-check for JavaScript and TypeScript, Hypothesis for Python or proptest for Rust. Without one the Step changes nothing and names one that fits.

Set a fixed random seed for the runs in your check. Many libraries pick a new one each time, so a check could go red on a Feature that did nothing wrong.

Pick it for code that reads, writes, converts or orders data. It finds little in code that only draws a screen or calls another service.

## What each one can't see

A Session has no network ([The sandbox](learn/one-build.md#the-sandbox-what-the-agent-can-reach)), and most Steps have no running app. That limits a few of them.

### `performance`: a reading, not a measurement

It finds slow code by reading, and times nothing. If your repo has a benchmark command, add it to the Workflow's `allowedCommands` and name it in both prompts. A speed budget that must hold goes in the [`check` command](workflows.md#a-scan-that-must-pass-doesnt-go-in-a-step).

### `accessibility`: the code, not the rendered page

It can't see colours set at run time, the real focus order, or what a screen reader says. Put a check that must hold, such as axe in your tests, in the [`check` command](workflows.md#a-scan-that-must-pass-doesnt-go-in-a-step). To have an agent look at the page itself, use [`design-review`](running-app.md#set-up-design-review).

### `deps` and the network

It judges what the diff and the files on disk show. It can't tell whether a version has a known vulnerability, and it lists a licence it can't read as unverified.

Put `npm audit` or a licence checker in the [`check` command](workflows.md#a-scan-that-must-pass-doesnt-go-in-a-step), which has the network.

### `code-review` fixes before the Review

Every build ends with the [Review](learn/the-review.md) anyway. `code-review` runs before it and fixes what it finds, so fewer Features come back for a round. It also runs on another model than the build, which finds other faults. If your Tickets build on `opus`, give it a different model.

## Jobs that aren't a Workflow

A Workflow works on one Feature. For work on the whole repo:

| You want | Use |
| --- | --- |
| Red dependency bumps fixed | [A `botPulls` Source](dependency-bots.md) |
| A job every week, such as a pass over test coverage | [A `schedule` Source](sources.md#schedules) whose template names a Workflow |
| Alerts turned into Features | [A Source](sources.md) |
| Red CI on Nightjar's drafts fixed | [`pullChecks`](configure.md#pullchecks-fix-red-ci-on-the-drafts) |
| A Feature checked before it is built | [`nightjar preflight`](preflight.md) |
| Refactors suggested | [`nightjar survey`](survey.md) |
| Lessons from failed builds | [`nightjar retro`](retro.md) |

Next: [Move to a new library or version](migrate.md)
