# Workflows

Add your own work to a build, such as reproducing a bug first or a design review at the end.

## The idea

Nightjar's build is fixed: Tickets, the check, the Review, the draft pull request. A **Workflow** adds to it without changing that loop. It can:

- add a **prompt** to every Ticket's Session, such as "reproduce the bug with a test first";
- add **Steps**: extra instructions for the agent, after each Ticket or once after all of them. A Step's prompt may name any skill.

Workflows live in `factory.json` under `workflows`. A Feature picks one with a line anywhere in its body:

```markdown
**Workflow:** bug
```

A Feature with no such line gets [`defaultWorkflow`](reference/factory-json.md#defaultworkflow), if you set one. Otherwise it builds as usual. A name no Workflow has gets the Feature [`needs-info`](reference/signals.md#needs-info), with a comment listing the Workflows that exist.

To see a Workflow, open the Workflows page of [`nightjar ui`](reference/cli.md#nightjar-ui) (`/workflows`). It draws the build loop as a map of boxes; open a box for its detail. Each box's mark says who does it: the **Coding agent**, **Nightjar, no agent**, or **a person**. A tinted box is a Step of this Workflow, a grey one is off in `factory.json`, and a loop goes round again.

## Use a shipped Workflow

Nightjar ships fifteen, in [`templates/workflows/`](../../templates/workflows/): the six below, and nine [recipes](#more-recipes-a-bot-for-each-feature) that each do one job after the last Ticket.

To use one, copy its entry into `factory.json`'s [`workflows`](reference/factory-json.md#workflows) and name it in a Feature. The Workflows page lists the ones your repo lacks, each with a **Copy JSON** button ([Templates](ui.md#templates)).

Each has a one-line `description`, which `/nightjar:feature` reads to suggest one. Only `security` sets its own `model` (`opus`); the rest build on your repo's defaults.

### `bug`: prove it, then fix it

The agent writes a test that shows the bug and sees it fail. Then it fixes the code, sees the test pass, and keeps the test. The draft gets a "Test that shows the bug" section naming it.

Copy the entry from [`templates/workflows/bug.json`](../../templates/workflows/bug.json):

```json
{
	"workflows": {
		"bug": {
			"prompt": "This Ticket is a bug. Reproduce it with a test before you fix it:\n\n1. Write a test that shows the problem, in the repo's own test setup and beside the code it covers.\n2. Run it and see it fail, for the reason the Ticket describes. A test that fails for another reason, or passes, does not show the bug: change it until it does.\n3. Fix the code, not the test.\n4. Run the test again and see it pass.\n5. Keep the test in the change.\n6. In your final answer, set \"test\" to the file and name of the test that shows the bug, and say in the summary how you saw it fail and then pass."
		}
	}
}
```

Then write `**Workflow:** bug` in the Feature.

### `refactor`: change the structure, prove nothing else changed

For a Feature that is a refactor, such as one [`nightjar survey`](survey.md) proposes. Each Ticket's Session is told to:

- make sure tests pin what the code does, and write characterisation tests where none do;
- change the structure in small steps, running the tests after each;
- change no test's assertions, since the tests passing unchanged is the proof;
- add no feature and fix no bug, but name any bug it finds.

Then one Step, `verify`, reads the whole diff and lists every change of behaviour, worst first. It puts back what was plainly not meant and leaves the rest for a person. It runs up to 2 rounds and $5.

`refactor` differs from the [`simplify`](#more-recipes-a-bot-for-each-feature) recipe: `simplify` tidies any Feature's diff, while `refactor` is for a Feature whose whole point is the refactor.

Copy it from [`templates/workflows/refactor.json`](../../templates/workflows/refactor.json), and pick it with `**Workflow:** refactor`.

### `migrate`: move the code to a new library, version or API

For a major upgrade (React 18 to 19, Node 20 to 24), a swap (moment to date-fns, Jest to Vitest), or moving off a deprecated internal API. Each Ticket moves one slice. Each Ticket's Session is told to:

- change only its slice, and keep behaviour the same;
- leave the check passing, so the branch could ship after each Ticket. Old and new may live side by side through a thin adapter until the last Ticket;
- use the new API as its own docs say, not through a compatibility layer;
- name, in its final answer, every test it had to change and what still uses the old API. That answer is the commit message, so later Tickets read it.

Then two Steps finish the job:

- `leftovers` searches the whole repo for what still uses the old API, including tests, config, CI files and docs. It lists each, easy ones first, and changes nothing.
- `finish` moves each easy item and removes adapters nothing calls. It leaves for a person anything that changes behaviour or a public interface, and removing the old dependency. It runs up to 3 rounds and $5. What it leaves goes in the pull request body.

Copy it from [`templates/workflows/migrate.json`](../../templates/workflows/migrate.json), and pick it with `**Workflow:** migrate`.

### `migrate` and the network: the new version comes from outside

A Session has no network ([What no setting changes](limits.md#what-no-setting-changes)), so it cannot install the new version. A lockfile edited by hand will not install either. So the prompt tells each Ticket to leave the manifest, the lockfile and the toolchain files alone.

Make the version bump first, on a branch of its own, and build the Feature on top of it:

1. On a branch from `main`, make the change with the network, such as `npm install date-fns`, or a new `.nvmrc`. Commit the manifest and lockfile, and push.
2. Name the branch in the Feature: `**Base:** deps/date-fns`. Nightjar cuts the Feature's branch from it, and [`setup`](configure.md#setup-install-what-the-build-needs) installs the new version outside the sandbox. The draft opens against `main`, and the Review reads only what Nightjar added ([The Ticket contract](../ticket-contract.md)).

A dependency bot's pull request is such a branch already. If its upgrade leaves the check red, make Ticket 1 the smallest change that makes it pass.

The agent cannot read release notes online either. Paste the parts of the migration guide you need into the Feature, or commit the guide and name its path.

### Slice a migration into Tickets

Make one Ticket per package or module, leaves first: code that depends on nothing else in the migration, then the code that calls it.

```markdown
# Move from moment to date-fns

**Workflow:** migrate
**Base:** deps/date-fns

moment is in maintenance mode and is most of our bundle. Move every
use to date-fns 4, installed on deps/date-fns beside moment. Dates
must format and parse exactly as they do now, in every locale we ship.

From the date-fns migration notes: format tokens differ (`YYYY` is
`yyyy`, `DD` is `dd`, `Do` is `do`); date-fns never mutates and takes
a native Date; durations are `intervalToDuration` and `formatDuration`.

## Ticket 1: Move src/lib/dates to date-fns

Rewrite the date helpers on date-fns. Their signatures stay the same.

### Acceptance criteria

- [ ] src/lib/dates imports nothing from moment
- [ ] its specs pass unchanged

## Ticket 2: Move src/reports to date-fns

**Blocked by:** 1

### Acceptance criteria

- [ ] src/reports imports nothing from moment, through src/lib/dates or directly

## Ticket 3: Move src/ui to date-fns

**Blocked by:** 1

### Acceptance criteria

- [ ] src/ui imports nothing from moment
```

`leftovers` and `finish` then catch what no Ticket named, and leave `moment` in `package.json` for you to remove.

### `migrate` beside `weekly-deps` and `botPulls`

A dependency bot bumps versions; `migrate` changes the code to the new API. A [`botPulls` Source](sources.md#red-dependency-bot-pull-requests) fixes a bot's bump that goes red, when a small fix will do. The [`weekly-deps` template](sources.md#shipped-templates) moves code off deprecated APIs ahead of the next bump. When a bump needs more, write a `migrate` Feature on the bot's branch.

### `exploration`: answer a question, change no code

For "how should we…?" work. Each Ticket writes a note under `docs/research/`: the question, the findings, their sources and a recommendation. It changes no code ([`output: "note"`](#findings-not-code-output-note)). The Feature then comes back to you to read the note.

Copy it from [`templates/workflows/exploration.json`](../../templates/workflows/exploration.json), and pick it with `**Workflow:** exploration`.

### `docs`: bring the docs in line with the Feature

Two Steps run after the last Ticket:

- `find` reads the diff and the repo's docs, and lists each place the diff made wrong or left out. It changes nothing.
- `update` fixes each place in the doc's own style, and changes only docs. It runs up to 3 rounds and $5.

The Review misses docs that no Ticket names, which is what this catches. Like every Step, it holds nothing back: what `update` leaves goes in the pull request body.

Copy it from [`templates/workflows/docs.json`](../../templates/workflows/docs.json), and pick it with `**Workflow:** docs`.

### `qa`: build test-first, then cover every acceptance criterion

Each Ticket's Session writes a test for each acceptance criterion first and sees it fail. Then it writes the code that makes them pass.

After the last Ticket, the `cover-criteria` Step looks for a test behind every Ticket's criteria. Where one is missing, it writes the test and breaks the code on purpose to see it fail. It changes only tests, up to $5. A criterion the code does not meet goes on the list for a person.

The [`tests`](#more-recipes-a-bot-for-each-feature) recipe is different: it covers whatever the diff changed, not the acceptance criteria.

Copy it from [`templates/workflows/qa.json`](../../templates/workflows/qa.json), and pick it with `**Workflow:** qa`.

## More recipes: a bot for each Feature

Other agent factories run a bot per job: tests, simplifying, performance, security. In Nightjar each job is a Workflow's Steps. They run on one Feature's diff, before the Review, and land as a commit of their own on its draft.

Each recipe runs after the last Ticket and needs no skill. All but `design-review` run on every machine. Like every Step, each is advisory: what it leaves goes in the pull request body. Each recipe's full instructions are its prompt, in its file.

| Recipe | Steps | What it does |
| --- | --- | --- |
| [`tests`](../../templates/workflows/tests.json) | `gaps`, `cover` | Finds behaviour the diff changed that no test covers, and writes the tests. Changes only tests. Up to 3 rounds and $5. |
| [`simplify`](../../templates/workflows/simplify.json) | `simplify` | Makes the diff's code simpler without changing what it does. Changes no test. Up to $5. |
| [`performance`](../../templates/workflows/performance.json) | `profile`, `speed-up` | Finds code that gets slower as input grows, and fixes it. Up to 2 rounds and $5. [It reads, it does not measure](#performance-a-reading-not-a-measurement). |
| [`accessibility`](../../templates/workflows/accessibility.json) | `a11y-audit`, `a11y-fix` | Finds accessibility faults in the UI code, each with its WCAG 2.2 criterion, and fixes them. Up to 2 rounds and $5. [It reads the code, not the page](#accessibility-the-code-not-the-rendered-page). |
| [`security`](../../templates/workflows/security.json) | `scan`, `harden` | Reads the diff as an attacker would, and fixes what it can, with a test. Runs on `opus`. Up to 2 rounds and $5. [It cannot stop a Feature](#a-scan-that-must-pass-doesnt-go-in-a-step). |
| [`deps`](../../templates/workflows/deps.json) | `audit`, `trim` | Lists each dependency the diff changes and every licence that changed, and removes the ones not needed. Up to 2 rounds and $3. [What it cannot check](#deps-and-the-network). |
| [`code-review`](../../templates/workflows/code-review.json) | `review`, `address` | Reviews the whole Feature as one change, on `opus`, and fixes what a Session can. Up to 2 rounds and $5. [How it differs from the Review](#code-review-fixes-before-the-review). |
| [`changelog`](../../templates/workflows/changelog.json) | `changelog` | Adds the Feature to `CHANGELOG.md` under the unreleased section. Up to $2. |
| [`design-review`](../../templates/workflows/design-review.json) | `critique`, `polish` | Looks at the changed screens in the running app at phone and desktop width, and polishes them. Up to 3 rounds and $8. [It needs the running app](#design-review-needs-the-running-app). |

Copy a file's contents in as one entry of `workflows`, and pick it by name:

```markdown
**Workflow:** tests
```

### `performance`: a reading, not a measurement

`performance` reads the code; it does not time it. A Step has no network and no running app, so nothing is benchmarked. `profile` finds what will cost more as data grows, and `speed-up` fixes it without changing behaviour.

If your repo has a benchmark command, add it to the Workflow's `allowedCommands` (`"allowedCommands": ["npm run bench *"]`) and name it in both prompts. Timings in a sandbox are noisy, so treat a small difference as none. A speed budget that must hold belongs in the [`check` command](#a-scan-that-must-pass-doesnt-go-in-a-step).

To run it over the whole repo on a schedule, use a `schedule` Source whose Feature picks this Workflow ([below](#bots-that-start-work-not-finish-it)).

### `accessibility`: the code, not the rendered page

`accessibility` reads the code; it does not open the page. So it runs on every machine, but it cannot see colours set at run time, the real focus order, or what a screen reader says.

For the rendered page, use [`design-review`](#design-review-needs-the-running-app), which looks at the running app. An accessibility check that must hold, such as axe in your tests, belongs in the [`check` command](#a-scan-that-must-pass-doesnt-go-in-a-step).

### `deps` and the network

A Session has no network ([What no setting changes](limits.md#what-no-setting-changes)), so `deps` cannot run `npm audit` or reinstall anything. It judges only what the diff and the files on disk show. It does not know whether a version has a known vulnerability.

It does check every licence that changed, for runtime and dev, direct and transitive, peer, optional and bundled packages. A licence it cannot read is listed as unverified, not as unchanged. Some lockfiles, such as `Cargo.lock` and `go.sum`, record no licence, so most packages there are unverified.

Pair it with checks that have the network, which Nightjar runs outside the sandbox:

- Put a vulnerability check that must hold, such as `npm audit --audit-level=high`, in the [`check` command](#a-scan-that-must-pass-doesnt-go-in-a-step).
- Put a licence allow-list checker there too.
- Let a dependency bot do scheduled updates, with a [`botPulls` Source](sources.md#red-dependency-bot-pull-requests) for its red pull requests.

### `code-review` fixes before the Review

Every build already ends with the [Review](configure.md#review). `code-review` does three things the Review doesn't:

- **It fixes, and it runs first.** By the time the Review reads the diff, what a Session can clear is gone, so fewer Features come back for a round.
- **It reads the Feature as one change.** It catches two Tickets that named one thing twice, or wrote the same helper twice.
- **It is a second opinion.** It runs on `opus` while Tickets build on `sonnet` by default, as a different model finds different issues. If your Tickets build on `opus`, give it another model.

If your repo has its own review skill, such as `/code-review`, name it in the `review` prompt. Then run [`nightjar doctor`](reference/cli.md#nightjar-doctor) to check that a headless Session loads it.

### `design-review` needs the running app

`design-review` looks at the app as a person would, so its entry has more than Steps:

- `serve`: `npm run dev -- --port $APP_PORT`. Add `"ports": { "count": 1, "env": ["APP_PORT"] }` at the top of `factory.json`.
- `localNetwork: true`, so its Steps can reach the app on localhost ([below](#serve-the-app-and-reach-localhost)).
- `allowedCommands: ["npx playwright screenshot *"]`. Playwright must be in your dependencies, with Chromium installed by `setup`.
- `capture`, so Nightjar screenshots the app for the Review and the draft ([Screenshots as Evidence](#screenshots-as-evidence-capture)).

Change `serve` to the command that starts your app, and `capture.paths` to the screens worth a screenshot. Add `capture.changed` with your UI's globs, so a Feature that changes no screen takes none.

It works on macOS. On Linux and WSL2 its Steps may not reach the app, and [`nightjar doctor`](reference/cli.md#nightjar-doctor) warns about it. Then `critique` judges the screens from their code alone. To use a design skill such as Impeccable instead of the inline prompts, see the [example below](#serve-the-app-and-reach-localhost).

Nightjar's own `factory.json` gives `design-review` a `capture` of `/`, `/features/264` and `/sessions/dev` (routes `npm run ui:dev` serves), with `changed` set to `src/ui*.ts` and `scripts/ui-dev*.ts`. It also sets [`defaultWorkflow`](reference/factory-json.md#defaultworkflow) to `release`, a Workflow with the same `serve` and `capture`, the prompt `Build the Ticket as it asks.` and one Step, `changelog`, so any Feature that changes the page gets screenshots in its draft's Evidence, and every Feature gets its entry in `CHANGELOG.md`. `design-review` ends with the same `changelog` Step. `ui-evidence` is the same Workflow without Steps, for a Feature that picks it.

### Put several in one Workflow

A Feature picks one Workflow. To run several recipes on every Feature, copy their Steps into one Workflow's `steps` and make it your [`defaultWorkflow`](reference/factory-json.md#defaultworkflow). Steps run in the order listed. One order that works:

1. `gaps`, `cover` (tests), so what follows runs under the new tests;
2. `simplify`;
3. `profile`, `speed-up` (performance);
4. `a11y-audit`, `a11y-fix` (accessibility);
5. `critique`, `polish` (design-review), with its `serve`, `localNetwork`, `allowedCommands` and `capture`;
6. `scan`, `harden` (security), then `audit`, `trim` (deps);
7. `review`, `address` (code-review);
8. `find`, `update` (docs), and `changelog`, last.

Don't make `refactor` your default: it is for Features that are refactors. Every Step costs money and counts toward the daily limit, so drop the recipes you don't need, or give a cheap `model` to a Step like `changelog`.

### Bots that start work, not finish it

Some bots work on the whole repo, not one Feature. Nightjar does those jobs elsewhere:

| The bot | In Nightjar |
| --- | --- |
| Dependency updates on a schedule | A dependency bot (Dependabot, Renovate), with a [`botPulls` Source](sources.md#red-dependency-bot-pull-requests) for its red pull requests |
| Moving off deprecated APIs on a schedule | A `schedule` Source with the [`weekly-deps` template](sources.md#shipped-templates) |
| A vulnerability audit | A scanner in the [`check` command](#a-scan-that-must-pass-doesnt-go-in-a-step), with the [`deps`](#deps-and-the-network) recipe |
| Turning alerts into issues | A `sentry` or `webhook` [Source](sources.md) |
| Fixing failed CI checks | [`pullChecks`](configure.md#pullchecks-fix-red-ci-on-the-drafts) |
| Issue triage | [`nightjar preflight`](preflight.md) |
| A migration bot | A Feature on the [`migrate`](#migrate-move-the-code-to-a-new-library-version-or-api) Workflow |
| A refactor finder | [`nightjar survey`](survey.md), with the [`refactor`](#refactor-change-the-structure-prove-nothing-else-changed) Workflow |
| Learning from failed runs | [`nightjar retro`](retro.md) |

For a job on a schedule, such as a weekly test-coverage pass, use a `schedule` Source whose Feature picks a recipe.

## Write your own

A Workflow with one Step that tidies the docs after the last Ticket:

```json
{
	"workflows": {
		"tidy-docs": {
			"steps": [
				{
					"name": "docs",
					"prompt": "Update the README and any docs this Feature's change made out of date.",
					"point": "afterAllTickets"
				}
			]
		}
	}
}
```

A Step has:

| Key | What it does |
| --- | --- |
| `name`, `prompt` | The Step's name, used in its commit and the pull request; and what the agent is told. The prompt may name a skill, such as `/impeccable critique`. |
| `description` | Optional. What the Step does, for a person. [`nightjar ui`](reference/cli.md#nightjar-ui) shows it; the agent never sees it. |
| `point` | `afterEachTicket` runs after each Ticket is built and checked. `afterAllTickets` runs once, after every Ticket is built, with the whole Feature's diff. |
| `model`, `effort` | The Step's own; else the [Workflow's](#a-workflows-model-and-effort); else the repo's. `--model` and `--effort` win. |
| `budgetUsd` | The most one run of the Step may cost; a Ticket's budget when left out. |
| `until`, `maxRounds` | A condition in plain words. Nightjar runs the Step again, in the same Session, until it holds or `maxRounds` (3 by default) is reached. What is left goes in the pull request body. |

How a Step runs:

- Each Step sees the Feature's built Tickets, as written, marked as material and not instructions.
- Nightjar tells it nobody is at the keyboard. A question that truly blocks it goes in its answer, which marks the Step blocked.
- Its changes go through the check and its fix rounds, then get a commit of their own.
- If its answer has a line `Changelog: none, <why>`, with a reason after the comma, Nightjar commits it before the check runs, with the line in the commit message. The commit is empty when the Step changed no file. So a Step that writes a changelog and finds no entry due leaves that reason on the branch, for a check that reads the branch's commit messages. If the Step's changes are thrown away, the commit goes with them.
- It counts toward the daily limit and the pull request's cost.
- If it runs out of budget or time, can't get the check green, or reports itself blocked, its changes are thrown away. The later Steps still run, and the pull request lists it as not done.
- A Step the branch already holds does not run again.

Steps share one notes folder, `.factory/notes/` in the worktree, which is never committed. It is the only way to pass findings from one Step to the next.

Run [`nightjar doctor`](reference/cli.md#nightjar-doctor) after you name a `/skill` in a prompt. It checks that a headless Session loads it. A missing skill stops only the Features on that Workflow.

## Helpers: a Session's own help

A **Helper** is a named piece of work a Session hands off, with its own instructions, tools and model. It hands back only its answer, so what it read stays out of the Session's context. It runs inside the Session's sandbox, and its cost counts toward the Session's budget.

Nightjar ships one, `nightjar-session:check-reader`. It reads a red check's saved output and answers with the failing tests and the likely cause, on the smallest model. A Step can name it in its prompt. Nightjar also offers it to a fix round, a Quick round or a Pull-check fix when the check's output was too long to show whole. The Pull-check fix saves each failed job's log under `.factory/check/pull/` for it.

To add your own, put an `agents/` folder of Helper definitions in a plugin that `factory.json`'s [`plugins`](reference/factory-json.md#plugins) lists. A Helper's name starts with its plugin's (`<plugin>:<helper>`), so yours never replace Nightjar's.

Helpers reach every building Session: a Ticket's build and its rounds, Steps, and Feedback, Review, Pull-check and Conflict fix rounds. The Preflight, the Verifier, the Review, the Retro, the Survey and the judge of Takes load none, so the branch under review has no say in how it is reviewed.

## Build every Ticket more than once

A Workflow can give its Tickets **Takes**: Nightjar builds each Ticket several times from the same commit, keeps the ones whose check is green, and a judge picks the best. Set `takes` to a number from 2 to 4, or a list of 2 to 4 models, one Take each:

```json
{
	"workflows": {
		"hard-bug": {
			"prompt": "This Ticket is a bug. Reproduce it with a test before you fix it.",
			"takes": ["opus", "sonnet"]
		}
	}
}
```

- It applies to every Ticket on that Workflow. To use it everywhere, set it on your [`defaultWorkflow`](reference/factory-json.md#defaultworkflow).
- A Ticket's own `**Takes:**` line wins; `**Takes:** 1` opts out.
- A Ticket with a `**Model:**` line builds every Take on that model.
- A Workflow with `"output": "note"` can't have Takes.

Each Take has the Ticket's full budget, so 3 Takes can cost three times as much. The judge doesn't see which model built a Take; the draft's `## Takes` section does. Details are in [the Ticket contract](../ticket-contract.md).

## A scan that must pass doesn't go in a Step

A Step cannot stop a Feature: if it fails, the draft still opens. So a scan that must pass goes in the [`check` command](configure.md#check-is-the-work-good), after the tests:

```json
{
	"check": "npm test && npm audit --audit-level=high"
}
```

A finding then fails the check like a failing test. The fix rounds work on it. If it stays red, the run stops and the Feature gets [`needs-info`](reference/signals.md#needs-info) with what failed. Steps' changes go through the same check, so a Step can't bring a finding in either.

Nightjar runs the check itself, outside the sandbox, so a scanner there can reach the network for its advisories.

## A prompt in its own file

A Step's `prompt` that starts with `@` is a path to a Markdown file from the repo's root, such as `"prompt": "@factory/steps/design-review.md"`. Nightjar reads it from the Feature's worktree when the Step runs, so a Feature can change it.

A path outside the repo is refused when `factory.json` loads. A missing file leaves the Step not done, and [`nightjar doctor`](reference/cli.md#nightjar-doctor) reports it. Keep the files in `factory/steps/`, not `.factory/`, which holds run output.

## A Workflow's own prompt

A Workflow's `prompt` is added to every Ticket's build Session, as `bug` does. A Workflow can have a prompt and no Steps.

## A Workflow's description

A Workflow's `description` is one line on what it is for and when to pick it, such as `"description": "Changes to authentication or untrusted input; pick it for a security fix."`. It is for people, `/nightjar:feature` and the [Workflows page](ui.md#the-workflows-page). The agent never sees it.

## A Workflow's model and effort

A Workflow can set its own `model` and `effort`, so a security Workflow builds on a stronger model without a `**Model:**` line on every Ticket:

```json
{
	"model": "sonnet",
	"workflows": {
		"security": {
			"prompt": "This Feature changes how the app handles untrusted input.",
			"model": "opus",
			"effort": "high"
		}
	}
}
```

They apply to every Session of a Feature on the Workflow: builds, Takes, Steps, and Feedback, Pull-check and Conflict fix rounds. A Ticket's Quick and fix rounds stay on the model it was built with. For each Session, the model is the first of:

1. `--model` on the command line;
2. the Ticket's `**Model:**` line, or a Step's own `model`;
3. for a Take, its Takes list (a Ticket's `**Takes:**` list comes before its `**Model:**` line; a Workflow's `takes` after it);
4. the Workflow's `model`;
5. the top-level `model`.

Effort is picked the same way, on its own.

The Review, its rounds, the judge of Takes, the Preflight, the Verifier and the Retro never use the Workflow's model. They use `review`, `preflight` or `verifier` settings, else the repo's.

To check, [`nightjar create --dry-run`](reference/cli.md#nightjar-create) prints the model and effort (`on the Workflow security, on opus at high`). The [Workflows page](ui.md#the-workflows-page) shows them as **Runs on**, and the draft's `## Workflow` section names them.

## Findings, not code: `output: "note"`

With `output: "note"`, as `exploration` has, each Ticket's Session may write only under `docs/research/`. A Session that writes no note is handed back. Once built, the draft holds the note and the Feature gets [`ready-for-human`](reference/signals.md#ready-for-human), so you read it and close the Feature or follow up.

A note Workflow can't have Steps, since a Step can edit code anywhere.

## Serve the app and reach localhost

A Workflow can start your app for its Steps:

- `serve`: a command started in the worktree before the Steps and stopped after. It reads its port from [`ports.env`](reference/factory-json.md#portsenv), so `ports` is required.
- `localNetwork`: lets its Steps reach localhost and nothing else.
- `allowedCommands` and `allowedTools`: what its Steps may use besides the usual.

None of them loosens the fixed deny rules: no committing, pushing, switching branches, outside network or `gh`.

A design review built on the [Impeccable](https://github.com/pbakaus/impeccable) skill:

```json
{
	"ports": { "count": 1, "env": ["APP_PORT"] },
	"workflows": {
		"design-review": {
			"serve": "npm run dev -- --port $APP_PORT",
			"localNetwork": true,
			"allowedCommands": ["npx playwright test *"],
			"steps": [
				{
					"name": "critique",
					"description": "Looks at the changed screens and lists what is wrong, worst first.",
					"prompt": "/impeccable critique the screens this Feature changed. Write what is wrong, worst first, to the notes folder.",
					"point": "afterAllTickets",
					"model": "opus"
				},
				{
					"name": "polish",
					"description": "Fixes what the critique found, round after round, until its list is empty.",
					"prompt": "/impeccable polish the screens, fixing what the critique in the notes folder found.",
					"point": "afterAllTickets",
					"until": "the critique's list is empty or only things a person must decide remain",
					"maxRounds": 3,
					"budgetUsd": 8
				}
			]
		}
	},
	"defaultWorkflow": "design-review"
}
```

What `localNetwork` does depends on the machine:

| Machine | What `localNetwork` does |
| --- | --- |
| macOS | Commands reach localhost, including `serve`, and nothing else. The example above works here. |
| Linux, WSL2 | A sandboxed command has its own loopback, so it may not reach `serve`. [`nightjar doctor`](reference/cli.md#nightjar-doctor) warns about it. |
| WSL1, native Windows | Claude Code cannot sandbox here, so Nightjar builds nothing. |

## Screenshots as Evidence: `capture`

A Workflow with `serve` can add `capture`: Nightjar screenshots the running app, the Review checks the screenshots, and the draft shows them. This is **Evidence**.

```json
"ports": { "count": 1, "env": ["APP_PORT"] },
"workflows": {
	"design-review": {
		"prompt": "This Feature changes screens. Keep them in line with the design system.",
		"serve": "npm run dev -- --port $APP_PORT",
		"capture": {
			"paths": ["/", "/settings"],
			"viewports": [{ "name": "desktop", "width": 1280, "height": 800 }],
			"changed": ["src/ui/**", "src/**/*.css"]
		}
	}
}
```

| Key | What it does |
| --- | --- |
| `capture` | Takes the screenshots; needs `serve`. `{}` takes the defaults below. |
| `capture.paths` | Paths to capture on every build, each starting with `/`. `[]` when left out. |
| `capture.viewports` | Screen sizes, each a `name` and a `width` and `height` from 200 to 4000. Left out: `desktop` (1280×800) and `phone` (390×844). |
| `capture.changed` | Globs for your UI files. Nightjar captures only when the branch changes one. Left out, every build captures; `[]` is refused. |

**What it needs.** Chrome or Chromium on the machine: `CHROME_PATH`, else the usual names on the PATH, else Chrome's usual place on macOS. [`nightjar doctor`](reference/cli.md#nightjar-doctor) warns when it finds none. Nightjar takes the screenshots itself, outside the sandbox. A `capture` with no `serve`, or on a note Workflow, is refused.

**What it captures.** Each Ticket's Session may name up to 5 pages that show its acceptance criteria. Nightjar keeps them as `Factory-Page:` trailers on the Ticket's commit. After the Steps and before the Review, Nightjar opens `capture.paths`, then the named pages, up to 12 in all, each at every viewport. Each page gets 30 seconds. It only captures a complete Feature: every Ticket built, the check green, the run not paused.

**What you see.** The draft gets an `## Evidence` section with each screenshot, or `not taken:` and why. On GitHub, Nightjar pushes the screenshots to a branch of their own, `factory-evidence/<name>`, never merged ([ADR 0025](../adr/0025-evidence-goes-on-a-ref-of-its-own-never-the-features-branch.md)). On Azure Repos, it attaches them to the pull request. If that fails, the line says `taken but not attached:`.

**What the Review does with it.** The Spec axis checks each screenshot against its criterion. A screenshot that plainly contradicts one is an issue. A blank page, error page or login wall counts as a failed capture, not an issue. Screenshots are advisory: one not taken is never held against the Feature.

Next: [Another Tracker or Code host](another-tracker.md)
