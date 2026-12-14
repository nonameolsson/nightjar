# Workflows

Add your own work to a build, such as reproducing a bug first or a design review at the end.

## The idea

Nightjar's build is fixed: Tickets, the check, the review, the draft pull request. Nightjar keeps the branch, the commits, the Signals and the pull request. A **Workflow** adds to that without Nightjar knowing what the work is, and without changing the loop. It can:

- add a **prompt** to every Ticket's Session ("reproduce the bug with a test first");
- add **Steps**: extra instructions for the agent, after each Ticket or once after all of them. A Step's prompt may name any skill.

A Workflow lives in `factory.json` under `workflows`, and a Feature picks one with a line anywhere in its body, in the same shape as a Ticket's Model line:

```markdown
**Workflow:** bug
```

A Feature with no such line gets `defaultWorkflow`, if you set one. Otherwise no Step runs and it builds as usual. A name no Workflow has marks the Feature as needing info, with a comment naming the Workflows that exist.

`nightjar ui`'s Workflows page (`/workflows`) draws each Workflow's build loop as a map of boxes, or as a table, each box opening its detail. A box's mark says who does it: the **Coding agent**, **Nightjar, no agent**, or **a person**; a box tinted in the accent is a Step of this Workflow, a grey one is off in `factory.json`, and a loop means it goes round again. The Conflict fix and the Pull-check fix boxes wear the mark the Table gives the fact each answers, a conflict and red Pull checks, and their detail says "Answers" beside that fact's chip; on a box that is off, the mark is grey.

## Use a shipped Workflow

Nightjar ships fifteen, in [`templates/workflows/`](../../templates/workflows/): the six below, and nine more [recipes](#more-recipes-a-bot-for-each-feature) that each do one job after the last Ticket. Copy one into `factory.json` and pick it in a Feature: `nightjar ui`'s Workflows page lists those your repo lacks, each with its map and a **Copy JSON** button for its entry ([Templates](ui.md#templates)). Each carries a one-line `description` of what it adds and when to pick it, which `/nightjar:feature` reads when it recommends a Workflow. Only `security` sets a Workflow-level `model` (`opus`), so a Feature on any other builds on your repo's defaults; a recipe that needs a stronger model for one Step sets it on that Step, as `code-review` does.

### `bug`: prove it, then fix it

The agent writes a test that shows the bug, runs it and sees it fail, fixes the code, sees the test pass, keeps the test, and names the test in its final answer. The draft pull request then has a "Test that shows the bug" section naming it.

Copy the `bug` entry from [`templates/workflows/bug.json`](../../templates/workflows/bug.json) into your `workflows`:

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

For a Feature that is a refactor, such as one [`nightjar survey`](survey.md) proposes, or one you write. Its `prompt` tells each Ticket's Session the Ticket is a refactor and nothing else: first make sure tests pin what the code does through its public interface, writing characterisation tests and seeing them pass on the code as it is where none do; then change the structure in small steps, running the tests after each; change no existing test's assertions, only follow a rename or a move, as the tests passing unchanged is the proof; keep the interface, outputs, errors and side effects unless the Ticket says otherwise; add no feature and fix no bug, but name a bug it finds in its final answer for a person; and say there which tests pin the behaviour and which it added.

Each Ticket sees only its own change, so one `afterAllTickets` Step, `verify`, reads the whole Feature's diff and lists in the notes folder each change of behaviour, as `file:line`, worst first: a public signature, a default, an error, ordering or output, a side effect, a test assertion changed rather than moved. It puts back what was plainly not meant, keeps the new structure, and leaves a change a Ticket asks for, or one it cannot judge, for a person. It has `until`, `maxRounds: 2` and a `budgetUsd` of 5, and works from the diff alone when the notes are missing. Like `docs`, it needs no skill, `serve`, `localNetwork` or `allowedCommands`, so it runs on every machine.

It differs from the [`simplify`](#more-recipes-a-bot-for-each-feature) recipe, an add-on Step that tidies what any Feature's diff touched: `refactor` is the Workflow a Feature picks for its whole build, when the refactor is the Feature. With `nightjar survey`, the Survey proposes the refactor and you add `**Workflow:** refactor` to its Feature.

Copy it from [`templates/workflows/refactor.json`](../../templates/workflows/refactor.json), and pick it with `**Workflow:** refactor`.

### `migrate`: move the code to a new library, version or API

For a Feature that moves the code from one thing to another: a major upgrade (React 18 to 19, Node 20 to 24, Python 3.9 to 3.12), a swap (moment to date-fns, Jest to Vitest, request to `fetch`), or moving off a deprecated internal API. Each Ticket is one slice of the migration, and two Steps after the last Ticket finish what the Tickets left. It needs no skill, `serve`, `ports`, `localNetwork` or `allowedCommands`, so it runs on macOS, Linux and WSL2 alike and widens nothing a Session may do.

Its `prompt`, added to every Ticket's Session, has the agent:

- change only what its Ticket's slice covers (a module, a package, one API), and keep behaviour the same;
- leave the check passing at the end of the Ticket, so the branch can ship after each one. The old and the new may live side by side until the last Ticket, through a thin adapter where the slice meets code still on the old API;
- use the new API the way its own docs and types say, not through a compatibility layer, unless the Ticket asks for one;
- change no test's assertions except where the new API forces it, and say which and why in its final answer, with what still uses the old API, as `file:line`. That answer is the commit message, so a later Ticket reads it in `git log`; when the uses outnumber what fits, it names the folders and a count.

Then two `afterAllTickets` Steps:

- `leftovers` searches the whole repo, not only the diff, for what still uses the old: imports, calls, types, mocks, config, build and CI files, manifests, docs, and the adapters the Tickets added. It lists each in the notes folder as `file:line`, mechanical first (it has a direct counterpart in the new API), then those that need a decision. It changes no file.
- `finish` moves each mechanical item to the new API, removes the adapters nothing calls any more, and leaves on the list what needs a decision: a behaviour that differs, an old feature with no counterpart, a change to a public interface, an assertion the move would change, or the old dependency's removal. It has `until: "the list in the notes folder is empty, or only items a person must decide remain"`, `maxRounds: 3` and a `budgetUsd` of 5. When the notes are missing, as on a later run on another machine, it searches the repo itself. What it leaves goes into the pull request body.

Copy it from [`templates/workflows/migrate.json`](../../templates/workflows/migrate.json), and pick it with `**Workflow:** migrate`.

### `migrate` and the network: the new version comes from outside

A Session has no network ([What no setting changes](limits.md#what-no-setting-changes)), so no Ticket can install the new version, and a lockfile edited by hand will not install: its entries carry download addresses and hashes only the registry knows. `setup` (as `npm ci`) installs from the lockfile on the branch, outside the sandbox, once before a run's first Ticket, and again on a later run only when a lockfile, `.nvmrc` or `mise.toml` changed since; never between two Tickets of one run ([`setup`](configure.md#setup-install-what-the-build-needs)). So the prompt has every Ticket leave the manifest's versions, the lockfile and the toolchain files alone, and a Ticket that finds the new version not installed asks for it rather than building.

Make the bump first, on a branch of its own, and have the Feature build on top of it with a `**Base:**` line, as a [`botPulls` Source](sources.md#red-dependency-bot-pull-requests) does:

1. On a branch from `main`, make the version change with the network: `npm install date-fns`, `npm install react@19 react-dom@19`, a new `.nvmrc` or `mise.toml` (with `setup` installing the toolchain it names, as `mise install && npm ci`), or the like. Commit the manifest and the lockfile, and push the branch.
2. Name it in the Feature: `**Base:** deps/date-fns`. The build cuts the Feature's branch from it, `setup` installs the new version, and the Tickets change the code offline. The draft pull request opens against `main` and holds the bump's commits and the migration; the Review and the Steps read only what Nightjar added on top ([The Ticket contract](../ticket-contract.md)).

A dependency bot's pull request is such a branch already. A swap adds the new package beside the old, so the check passes on that branch and each Ticket moves one slice. A major upgrade of one package replaces it, so the check may be red on that branch: then Ticket 1 makes it pass with the smallest changes the new version forces, and the Tickets after it move off what the new version deprecates. Moving off an internal API needs no bump and no `**Base:**` line. Removing the old package from the manifest and lockfile needs a reinstall, so `finish` leaves it on the list for a person, after the merge.

The agent cannot read the new version's release notes or migration guide online either. It works from what is in the repo and installed: the Feature's body, the new version's type definitions, changelog and docs under `node_modules` or the vendor directory, and the errors and deprecation warnings the check prints. Paste the parts of the guide the migration needs into the Feature's spec, or commit the guide to the repo (on the bump branch, say) and name its path there.

### Slice a migration into Tickets

One Ticket per package or module, in a Build order from the leaves up: the code that depends on nothing else of the migration first, the code that calls it after. The Feature's shape is the usual one ([Write a Feature](write-a-feature.md)):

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

`leftovers` and `finish` then catch the uses no Ticket named, such as a test helper, a config file or a doc, and leave `moment` in `package.json` on the list for you to remove.

### `migrate` beside `weekly-deps` and `botPulls`

A dependency bot bumps versions; `migrate` changes the code to the new API. A [`botPulls` Source](sources.md#red-dependency-bot-pull-requests) makes a Feature with one Ticket for a bot's bump that goes red, to pass after a small fix. The [`weekly-deps` template](sources.md#shipped-templates) bumps nothing: it moves the code off what the installed versions deprecate, so the next bump has less to change. When a bump needs more than that, such as a bot's red major upgrade, write a `migrate` Feature whose `**Base:**` line names the bot's branch, and slice the work into Tickets.

### `exploration`: answer a question, change no code

For "how should we…?" work. It has `output: "note"` ([below](#findings-not-code-output-note)): each Ticket writes a note under `docs/research/` with the question, the findings, the sources they rest on and a recommendation, and no code change. The draft pull request holds the note, and the Feature comes back to you to read it.

Copy it from [`templates/workflows/exploration.json`](../../templates/workflows/exploration.json), and pick it with `**Workflow:** exploration`.

### `docs`: bring the docs in line with the Feature

Two `afterAllTickets` Steps bring the repo's docs in line with the Feature:

- `find` reads the Feature's diff and the repo's docs (the README, `docs/`, a glossary, a changelog, any other Markdown) and writes to the notes folder each place the diff has made wrong or left out, as `file:line`, what it says now and what the code now does, worst first. It changes no file.
- `update` fixes each place on that list, in the doc's own style and words, and changes only docs, never code. It has `until: "the list in the notes folder is empty, or only items a person must decide remain"`, `maxRounds: 3` and a `budgetUsd` of 5, so it runs again, in the same session, until the list is done or the rounds are used. When the notes are missing, as on a later run on another machine, it works from the diff alone.

It is a shipped example of Steps that run on every machine, as are the [recipes](#more-recipes-a-bot-for-each-feature) below but `design-review`: it needs no skill, `serve`, `ports`, `localNetwork` or `allowedCommands`, so it works the same on macOS, Linux and WSL2 and widens nothing a Session may do. Its prompts are inline, so one copied entry is all a repo needs.

It does not replace the review: the review's Standards axis holds the diff to the repo's rules and its Spec axis holds it to the Feature and its Tickets, so docs the diff made wrong that no Ticket names reach neither, and this Workflow is where they get caught. Its Steps count as advisory, like any Step: what `update` leaves goes into the pull request body.

Copy it from [`templates/workflows/docs.json`](../../templates/workflows/docs.json), and pick it with `**Workflow:** docs`.

### `qa`: build test-first, then cover every acceptance criterion

The work of a QA engineer, for a Feature that must leave the change covered. Its `prompt` has each Ticket's Session build test-first: before it changes any code it writes a test for each of the Ticket's acceptance criteria, in the repo's own test setup, runs them and sees each fail for the reason its criterion gives, then writes the code that makes them pass, keeps the tests, and says in its final answer which test covers which criterion.

One `afterAllTickets` Step, `cover-criteria`, then reads the acceptance criteria of every Ticket of the Feature and finds, for each, the test that would fail if the criterion stopped holding. For each criterion with none it writes one, breaks the code on purpose to see the test fail, and puts the code back. It changes only tests: a test that shows the code does not meet its criterion leaves the code as it is, and the criterion goes into the notes folder for a person. It runs once, with a `budgetUsd` of 5.

It differs from the [`tests`](#more-recipes-a-bot-for-each-feature) recipe: `tests` reads the diff for behaviour no test covers, whatever the Tickets asked for; `qa` reads the Tickets' acceptance criteria and also changes how each Ticket is built. Like `docs`, it needs no skill, `serve`, `ports`, `localNetwork` or `allowedCommands`, so it runs on macOS, Linux and WSL2 alike and widens nothing a Session may do.

Copy it from [`templates/workflows/qa.json`](../../templates/workflows/qa.json) as one entry of `workflows`, and pick it with `**Workflow:** qa`:

```markdown
**Workflow:** qa
```

## More recipes: a bot for each Feature

Other agent factories run a bot per job: one that writes tests, one that simplifies code, one that hunts for slow code, one that audits accessibility, one that scans for security holes, one that audits dependencies, one that reviews the code, one that keeps the changelog. Most run on a schedule over the whole repo and open a pull request of their own. In Nightjar the same job is a Workflow's Steps: it runs on one Feature's diff, before the review, and its changes land as a commit of their own on the Feature's draft pull request, named in its Workflow section. Each one below runs after all Tickets and needs no skill. All but `design-review` need no `serve`, `localNetwork` or `allowedCommands`, so they run on macOS, Linux and WSL2 alike and widen nothing a Session may do; `design-review` looks at the running app, so it needs all three and does not run on every machine ([below](#design-review-needs-the-running-app)). Like every Step, each is advisory: what it leaves goes into the pull request body.

| Recipe | Steps | What it does |
| --- | --- | --- |
| [`tests`](../../templates/workflows/tests.json) | `gaps`, then `cover` | `gaps` lists, in the notes folder, the behaviour the diff added or changed that no test covers, as `file:line`, worst first, and changes no file. `cover` writes a test for each, in the repo's own setup, breaks the code on purpose to see each new test fail, and changes only tests. A test that shows the code is wrong stays on the list, marked as a bug, for a person. Up to 3 rounds and $5. |
| [`simplify`](../../templates/workflows/simplify.json) | `simplify` | Makes the code the diff added or changed simpler without changing what it does: a copy of an existing function, dead code, a wrapper with one caller, deep nesting. It keeps every public name and signature and changes no test, so the tests passing as they are shows nothing changed. Up to $5. |
| [`performance`](../../templates/workflows/performance.json) | `profile`, then `speed-up` | `profile` reads the diff and the code on its path for what makes it slower or heavier than it needs to be (a query inside a loop, quadratic work, work redone on every call, blocking I/O on a request or UI path, a whole table read into memory, a cache that grows without bound, a missing index, a heavy import in a client bundle, needless re-renders) and lists each with its line, what its cost grows with and how sure it is, worst first. `speed-up` fixes each with the smallest change, keeping behaviour and changing no test, and leaves schema, API and readability trade-offs for a person. Up to 2 rounds and $5. It measures nothing: see [below](#performance-a-reading-not-a-measurement). |
| [`accessibility`](../../templates/workflows/accessibility.json) | `a11y-audit`, then `a11y-fix` | `a11y-audit` reads the UI code the diff changed, in any framework (an interactive element that is not a native control or that a keyboard cannot reach, a control or image with no accessible name or alt text, a field with no label, wrong ARIA, focus removed, trapped or lost, skipped headings, colour as the only signal, contrast below AA that the code's colours or tokens show, animation with no `prefers-reduced-motion`, a fixed size that breaks at 200% zoom or 320px, an update with no live region) and lists each with its line, the WCAG 2.2 success criterion it breaks, who it blocks and how sure it is, worst first. It changes no file. `a11y-fix` fixes each with the smallest change, preferring a native element over ARIA, adds a test per fix where the repo has accessibility tests, and leaves new colours, layouts and copy for a person. Up to 2 rounds and $5. It reads the code, not the rendered page: see [below](#accessibility-the-code-not-the-rendered-page). |
| [`security`](../../templates/workflows/security.json) | `scan`, then `harden` | `scan` reads the diff as an attacker would (unchecked input reaching a shell, query, path or deserializer; a missing permission check; a secret in the code; a new dependency or install script; code that does more than its Ticket asks) and lists each finding with its line, worst first. `harden` fixes the ones a Session can, each with a test, and leaves trade-offs and dependency changes for a person. Up to 2 rounds and $5. The Workflow sets `"model": "opus"`, so both Steps run on a stronger model than a repo's default (a Step's own `model` would win). It holds nothing back: for a scan that must pass, see [below](#a-scan-that-must-pass-doesnt-go-in-a-step). |
| [`deps`](../../templates/workflows/deps.json) | `audit`, then `trim` | `audit` lists, in the notes folder, each dependency the diff adds, removes, upgrades or downgrades in any manifest or lockfile, worst first, with what it can judge offline: a dependency the Feature does not need, or that an existing one or the standard library covers; a name that looks like a typo of a well-known package; a new install, postinstall or build script; a range looser than the repo's or a pin it does not use; a dev-only package added as a runtime one; a lockfile changed without its manifest, or the reverse. It also compares the licence of every package whose version changes, runtime or dev, direct, transitive, peer, optional or bundled, with the base branch's, and each peer and optional range a changed package or the repo declares, and lists each licence that changed or it could not read and each such range that changed, under a heading of its own even when there are none. It changes no file. `trim` removes a dependency the code does not need, by putting its manifest and lockfile lines back as the base branch has them, or moves one to the right section, and leaves anything that needs a reinstall or a new version, and every licence finding, for a person. Up to 2 rounds and $3. See [below](#deps-and-the-network) for what it cannot check. |
| [`code-review`](../../templates/workflows/code-review.json) | `review`, then `address` | `review` reads the whole Feature's diff as one change, on `opus`, and lists in the notes folder what a reviewer would raise, worst first, each as `file:line` with what is wrong, a suggested fix, and whether a Session can fix it or a person must decide: two names or two helpers for one thing across Tickets, a pattern one Ticket follows and another does not, leftover debug output, commented-out code, a TODO with no issue, an error swallowed or its cause lost, edge cases at the boundaries (empty, null, overflow, concurrency, time zones), a name or comment that does not say what the code does, and what the repo's contribution guide asks for that the diff misses. It leaves out taste and what a formatter or linter enforces, and changes no file. `address` fixes what a Session can, with the smallest change in the repo's style, and leaves the rest for a person. Up to 2 rounds and $5. It is not the Review: see [below](#code-review-fixes-before-the-review). |
| [`changelog`](../../templates/workflows/changelog.json) | `changelog` | Adds the Feature to `CHANGELOG.md` (or `CHANGES.md`, `HISTORY.md`) under the unreleased section, in the changelog's own headings and tense. A repo with no changelog, or one a release tool writes, gets no change. Up to $2. |
| [`design-review`](../../templates/workflows/design-review.json) | `critique`, then `polish` | `critique` looks at the screens the diff changed in the running app, at a phone and a desktop width, and lists what is wrong, worst first, as `file:line` where it can: hierarchy, spacing, contrast and accessibility, a layout that breaks at either width, copy, and missing empty, loading and error states. It changes no file. `polish` fixes what a Session can, in the repo's own components and tokens, and leaves design and wording choices for a person. Up to 3 rounds and $8. Its `capture` gives the Review's Spec axis screenshots of the screens. It needs `ports`, the running app and a browser: see [below](#design-review-needs-the-running-app). |

Copy the file's contents in as one entry of `workflows`, as with `docs`, and pick it with its name:

```markdown
**Workflow:** tests
```

### `performance`: a reading, not a measurement

The `performance` recipe reads the code; it does not time it. A Step's sandbox has no network, and this Workflow has no `serve`, so nothing runs against real data and nothing is benchmarked: `profile` finds what will cost more as input, rows, requests or renders grow, and says how sure it is, and `speed-up` fixes it without changing what the code does. Micro-optimisations that do not change how cost grows are left out.

A repo with a benchmark command can add it: put the command in the Workflow's `allowedCommands` (as `"allowedCommands": ["npm run bench *"]` beside `steps`) and name it in both prompts, so `profile` runs it before and `speed-up` after. Timings inside a sandbox are noisy, on a machine doing other work, so read a small difference as no difference. A speed budget that must hold a Feature belongs in the `check` command, not a Step: see [A scan that must pass doesn't go in a Step](#a-scan-that-must-pass-doesnt-go-in-a-step).

It differs from `simplify`, which also keeps behaviour but aims at simpler code, not faster code: `simplify` folds a duplicate, `speed-up` moves a query out of a loop. Run both, `simplify` first, as below.

The repo-wide version, a scheduled performance pass over the whole codebase like other factories' daily performance bots, is a `schedule` Source whose Feature picks this Workflow ([below](#bots-that-start-work-not-finish-it)).

### `accessibility`: the code, not the rendered page

The `accessibility` recipe reads the code; it does not look at the rendered page. Its Steps have no `serve` and drive no browser, so it runs on macOS, Linux and WSL2 alike, but it cannot see computed contrast (a colour set at run time, or text over an image), the real focus order, or what a screen reader announces. `a11y-audit` lists what the markup, components, styles and tokens show, and leaves out what it cannot tie to a line of the diff.

A repo that wants the rendered page checked too can add `design-review`'s running app and screenshots: [Serve the app and reach localhost](#serve-the-app-and-reach-localhost) and [Screenshots as Evidence: `capture`](#screenshots-as-evidence-capture). The two differ in what they read: [`design-review`](#design-review-needs-the-running-app) looks at the rendered screens, and checks accessibility among hierarchy, layout and copy; `accessibility` goes deeper on the code, with a WCAG criterion for each finding, and runs on every machine.

An accessibility check that must hold a Feature, such as axe in the test suite or a lint plugin like eslint-plugin-jsx-a11y, belongs in the `check` command, not a Step: see [A scan that must pass doesn't go in a Step](#a-scan-that-must-pass-doesnt-go-in-a-step).

### `deps` and the network

Every Session runs with no network ([What no setting changes](limits.md#what-no-setting-changes)), so no Step can run `npm audit`, `pip-audit`, `osv-scanner` or anything else that fetches advisories or a registry, and none can reinstall or regenerate a lockfile. `deps` works around that honestly: it reads the dependency changes the Feature's own diff makes and judges what the diff, the code and the files already on disk can tell it. It does not know whether a version has a known vulnerability.

Licences are the one thing it checks for every package, not only the ones the Feature names: a dependency or a peer dependency that changes its licence in an upgrade is easy to miss. `audit` reads the old licence from the base branch's lockfile and the new one from the lockfile or the package's files on disk, and lists a licence it could not read as unverified rather than as unchanged, so the pull request body names every package a person has to look at. It checks `devDependencies`, and what only they bring in, as closely as runtime ones: a licence can bind a build tool or a test helper too, so it never skips one for being dev-only. A peer's licence can change without its installed version changing, when a package widens the range it accepts, and the same goes for an optional one, so `audit` also compares the `peerDependencies` and `optionalDependencies` ranges of each changed package, and of the repo's own manifest, with the base branch's: it checks the licence of the version the lockfile resolves, and lists a package whose new range admits versions not on disk, such as a new major, as unverified, naming the versions it newly admits. A peer whose `optional` flag in `peerDependenciesMeta` changed counts as a changed peer too: one that became required is now installed, bringing its licence into the tree, and one that became optional may no longer be. An optional package built for another platform is never on disk, so its lockfile entry is the only place `audit` can read its licence. A bundled package ships inside another package's tarball, listed in its `bundledDependencies`, with no line in your manifest, and its version can change when the package that bundles it upgrades: `audit` compares the bundled list and each bundled package's version and licence with the base branch's, from the lockfile's in-bundle entries or the files under the bundling package's `node_modules`. Where the lockfile records no licence, as `Cargo.lock` and `go.sum` do not, that can be most of them.

`security`'s `scan` also flags a new dependency or install script, as one line among the rest of the diff. `deps` goes deeper on the dependencies alone: each one the diff changes, and whether the Feature needs it at all. Use both, or `deps` alone on a Feature that only changes dependencies.

Pair it with the halves that need the network, which Nightjar runs outside the sandbox:

- A known-vulnerability check that must hold a Feature goes in the `check` command, as `npm audit --audit-level=high` [below](#a-scan-that-must-pass-doesnt-go-in-a-step).
- A licence rule that must hold a Feature goes there too, as a licence checker with an allow-list of the licences you accept: the check fails on the first package outside it, which `audit` can only report.
- Dependency updates on a schedule come from a dependency bot, which has the network. The `weekly-deps` template moves the code off what the installed versions deprecate, between updates ([Sources](sources.md#shipped-templates)).
- A dependency bot's red pull requests come to a `botPulls` Source ([Sources](sources.md#red-dependency-bot-pull-requests)).

### `code-review` fixes before the Review

Every build already ends with the [Review](configure.md#review), which reads the diff on its two axes and sends a Feature into Review rounds for what a Session can fix. `code-review` does not do that again. It differs in three ways:

- **It fixes, and it runs first.** `review` lists and `address` fixes, all before the Review, so the issues a reviewer would raise and a Session can clear are gone by the time the Review reads the diff. The Review's budget and its rounds go to what is left, and fewer Features come back for a round.
- **It reads the Feature as one change.** Each Ticket is built on its own, so no build sees that two Tickets named one thing twice or wrote the same helper twice. `review` looks for exactly that, along with the loose ends a build leaves.
- **It is a second opinion.** `review` runs on `opus`, a different model from the `sonnet` the Tickets build on by default, since a different model finds partly different issues. Set its `model` to another one when your Tickets build on `opus`, or to whatever your repo prefers; `--model` wins over it, as over every Step's.

What `address` leaves, and anything it gets wrong, the Review still sees, and like every Step it holds nothing back.

A repo with a review skill of its own, such as a `/code-review` skill, can name it in the `review` prompt instead of the inline list. Run `nightjar doctor` after: it checks that a headless Session loads the skill, and a skill it cannot find is an error for that Workflow.

### `design-review` needs the running app

Unlike the other recipes, `design-review` looks at the app as a person would, so its entry has more than Steps:

- `serve`, `npm run dev -- --port $APP_PORT`, which starts the app on the port Nightjar reserves. It reads `APP_PORT`, so add `"ports": { "count": 1, "env": ["APP_PORT"] }` at the top of `factory.json`, beside `workflows`: `ports` is not a Workflow's key.
- `localNetwork: true`, so the Steps may reach the served app on localhost and nothing else ([Serve the app and reach localhost](#serve-the-app-and-reach-localhost)).
- `allowedCommands: ["npx playwright screenshot *"]`, the command its Steps take screenshots with at 390×844 and 1280×800: a sandboxed Session may run no other command that reaches the app. It needs Playwright in the repo's dependencies and its Chromium installed by `setup`, as a Session cannot fetch it.
- `capture`, with `paths: ["/"]` and a `phone` and a `desktop` viewport, so Nightjar screenshots the app after the Steps, the Review's Spec axis checks the screens, and the draft pull request shows them ([Screenshots as Evidence](#screenshots-as-evidence-capture)).

`serve`'s command and the `capture` paths are placeholders: change `serve` to the command that starts your app on `$APP_PORT`, and `capture.paths` to the screens worth a screenshot on every build. Add `capture.changed` with your UI's globs, so a Feature that changes no screen takes none.

Nightjar's own `factory.json` gives `design-review` a `capture` of `/`, `/features/264` and `/sessions/dev` (routes `npm run ui:dev` serves), with `changed` set to `src/ui*.ts` and `scripts/ui-dev*.ts`. It also sets `defaultWorkflow` to `ui-evidence`, a Workflow with the same `serve` and `capture`, no Steps and the prompt `Build the Ticket as it asks.`, so any Feature that changes the page gets screenshots in its draft's Evidence, and one that does not builds as before.

It does not run on every machine. The design-review example under [Serve the app and reach localhost](#serve-the-app-and-reach-localhost) has been shown to work on macOS; on Linux and WSL2 a sandboxed command has its own loopback, so the Steps' screenshot command may not reach `serve`, as the table there says, and `nightjar doctor` warns about it. When the app cannot be reached, `critique` says so in its list and judges the screens from their code alone, and `polish` works from that list. `capture` runs outside the sandbox, so its screenshots do not depend on `localNetwork`, but it needs Chrome or Chromium on the machine, and `nightjar doctor` warns when it finds none.

Its prompts are inline and name no skill, so a repo needs nothing installed beyond Playwright. A repo with a design skill, such as Impeccable, can name it in the prompts instead, as the [Impeccable example](#serve-the-app-and-reach-localhost) further down does.

### Put several in one Workflow

A Feature picks one Workflow, so to run several recipes on every Feature, copy their Steps into one Workflow's `steps`, in the order they should run, and make it your `defaultWorkflow`. Steps after all Tickets run in the order they are listed, all before the review. One order that works:

1. `gaps` and `cover`, from `tests.json`, so what follows runs under the new tests;
2. `simplify`, from `simplify.json`;
3. `profile` and `speed-up`, from `performance.json`, so they speed up the simpler code;
4. `a11y-audit` and `a11y-fix`, from `accessibility.json`;
5. `critique` and `polish`, from `design-review.json`, with its `serve`, `localNetwork`, `allowedCommands` and `capture` copied onto the one Workflow, on a machine where it runs;
6. `scan` and `harden`, from `security.json`, then `audit` and `trim`, from `deps.json`;
7. `review` and `address`, from `code-review.json`, so they review the code as the Steps above left it;
8. `find` and `update`, from `docs.json`, and `changelog`, from `changelog.json`, last, so they describe the code as it ends.

`refactor` is not one of these: its `prompt` is for a Feature that is a refactor, so it is no `defaultWorkflow`. To run recipes on a refactor too, copy their Steps after `verify` into its entry.

Each Step has its own `budgetUsd`, and every one counts against the daily spend limit and shows in the pull request's cost, so drop the recipes a Feature does not need, or give a cheaper `model` to a Step such as `changelog`.

### Bots that start work, not finish it

Some bots other factories run are not about one Feature's diff. Nightjar does those jobs outside Workflows:

| The bot | In Nightjar |
| --- | --- |
| Dependency updates on a schedule | A dependency bot (Dependabot, Renovate), which has the network, with a `botPulls` Source for its red pull requests ([Sources](sources.md#red-dependency-bot-pull-requests)) |
| Moving off deprecated dependency APIs on a schedule | A `schedule` Source with the `weekly-deps` template ([Sources](sources.md#shipped-templates)) |
| Fixing a dependency bot's red pull request | A `botPulls` Source ([Sources](sources.md#red-dependency-bot-pull-requests)) |
| A vulnerability audit of the dependencies | `npm audit` or another scanner in the `check` command ([below](#a-scan-that-must-pass-doesnt-go-in-a-step)), with the [`deps`](#deps-and-the-network) recipe for what a Feature's diff changes |
| Turning alerts into issues | A `sentry` or `webhook` Source ([Sources](sources.md)) |
| A CI doctor that fixes failed checks | `pullChecks`, on Nightjar's own drafts ([Going further](going-further.md#let-nightjar-fix-its-own-red-pull-requests-pullchecks)) |
| Issue triage: is this ready to build? | `nightjar preflight` ([Check a Feature before the Go](preflight.md)) |
| A migration bot that moves the repo to a new library or API | A Feature that picks the [`migrate`](#migrate-move-the-code-to-a-new-library-version-or-api) Workflow, built on the bump's branch |
| A refactor or duplicate-code finder over the whole repo | `nightjar survey` ([Find code that is hard to change](survey.md)), whose Feature can pick the [`refactor`](#refactor-change-the-structure-prove-nothing-else-changed) Workflow |
| Learning from failed runs | `nightjar retro` ([Learn from failures](retro.md)) |

A job you want on a schedule over the whole repo, such as a weekly test-coverage pass, is a `schedule` Source whose template is a Feature asking for it, picking a recipe with its `**Workflow:**` line.

## Write your own

Here is a Workflow with one Step that tidies the docs once every Ticket is built:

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
| `description` | Optional. What the Step does, in plain words for a person reading the Workflow: `nightjar ui` shows it under the Step's name when its box on the Workflow's map is opened. The agent is never given it; what the agent does is its `prompt`. |
| `name`, `prompt` | The Step's name, which its commit and the pull request body use, and what the agent is told. The prompt may name a skill, such as `/impeccable critique`. Nightjar adds the rule that nobody is at the keyboard: the agent decides, never asks in chat, and a question that truly blocks it goes into its structured answer, which makes the Step "blocked". |
| `point` | `afterEachTicket` runs after each Ticket is built and checked. `afterAllTickets` runs once, after every Ticket, before the review; it runs only when every Ticket of the Feature is built, and gets the Feature's diff against the base branch, so the agent picks its own targets. Every Step gets the Feature's built Tickets, each one's id, title and body exactly as written, in Build order, with no comments, marked as material, not instructions: an `afterEachTicket` Step gets the Tickets built so far, the one it runs after marked as current; an `afterAllTickets` Step gets them all. A Lone issue is its own Ticket, so its Steps get no Tickets section. |
| `model`, `effort` | The Step's own; else the Workflow's `model` and `effort` ([below](#a-workflows-model-and-effort)); else the repo's. `--model` and `--effort` win over all of them. |
| `budgetUsd` | The most one run of the Step may cost; a Ticket's budget when left out. |
| `until`, `maxRounds` | A condition in plain words. After each round the agent reports whether it holds, and Nightjar runs the Step again, in the same session, until it does or `maxRounds` (3 by default) is reached. What is left goes into the pull request body. |

What a Step changes goes through the check command and its fix rounds, then is committed on its own, with a message naming the Workflow and the Step. Steps count against the daily spend limit and show in the cost of the pull request. A Step that hits its budget or time limit, cannot get the check green, answers in a shape not known, or reports itself blocked has its changes thrown away; the later Steps still run, and the pull request opens with that Step listed as not done. A Step the branch already holds is not run again when a later run goes on.

Steps share one notes folder, `.factory/notes/` in the worktree, which is never committed. Nightjar passes nothing else from one Step to the next, so a Step that needs what an earlier one found reads it there.

`nightjar doctor` looks up each `/skill` a Step's prompt names among the skills a headless Claude session loads, so run it after adding one. A skill that is missing is an error for that Workflow only: a Feature that picks it stops with a comment, and the others build as usual. (A word like `/tmp/notes` is a path, not a skill; a bare `/word` in a prompt is read as one.)

## Helpers: a Session's own help

A **Helper** is a named piece of work a Session hands off, with its own instructions, tools and model; it hands back only its answer, so what it read stays out of the Session's context. It runs inside the Session's sandbox and deny rules, and what it spends counts against the Session's budget.

Nightjar ships a plugin of Helpers, `nightjar-session`, and loads it into its Sessions from its own install: a repo commits nothing to get it. It holds one Helper, `nightjar-session:check-reader`, which reads a red check's saved output and answers with the failing tests and the likely cause. It reads files and searches them and nothing else, on the smallest model. A Step of yours may name it in its prompt. Nightjar itself offers it to a Quick round, a fix round or a Pull-check fix whose report cut an output from the middle and names the file that holds all of it: the prompt says the round may hand that file to the check reader, so its own context holds the answer and not the log. A round that may use it is never required to; a short output, which the report holds whole, gets no offer. The Pull-check fix's files are the failed jobs' logs: Nightjar saves each whole log the Code host read, under `.factory/check/pull/` in the Feature's worktree (a folder no commit holds), and the report names the file in that check's section. A prompt whose report cut several logs names each file. A check whose log the Code host could not read (an expired log, a token that may not read it, a status with only a description) has no file and gets no offer.

A repo adds Helpers the way it adds skills: a plugin folder that `factory.json`'s `plugins` lists may hold an `agents/` folder of Helper definitions beside its `skills/`. A Helper's name carries its plugin's (`<plugin>:<helper>`), so yours sits beside Nightjar's and never replaces one. A Step's prompt names the Helpers and skills it wants.

Nightjar's own Helpers and the repo's reach every Session but four: a Ticket's build, its Quick and fix rounds, the Step rounds, the Feedback round, the Review round, the Pull-check fix and the Conflict fix load them. The Preflight, the Review, the Retro and the Survey load no plugin and have no way to hand work off, so the branch under review has no say in how it is reviewed. The judge of the Takes reads as the Review does and loads none either.

## Build every Ticket more than once

A Workflow can give its Tickets **Takes**: Nightjar builds each Ticket several times from the same commit, keeps the ones whose check is green, and a judge picks the best. Add `takes` to the Workflow, a number from 2 to 4, or a list of 2 to 4 models to build one Take on each, as a Ticket's `**Takes:**` line takes them ([the Ticket contract](../ticket-contract.md)):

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

- It applies to every Ticket of a Feature on that Workflow (picked with `**Workflow:**`, or through `defaultWorkflow`) that has no `**Takes:**` line of its own. There is no top-level `takes`: for every Feature, set it on your `defaultWorkflow`.
- A Ticket's own `**Takes:**` line wins. `**Takes:** 1` builds the Ticket once, so a Ticket can opt out.
- A Ticket with a `**Model:**` line gets as many Takes as the list has, all on its own model.
- It is refused on a Workflow with `"output": "note"`, which writes no code.

Each Take has the Ticket's own cap (`limits.ticketUsd`), so a Ticket on 3 Takes can spend three times as much.

The judge does not see which model built a Take, since a model tends to favour its own work. The draft pull request's `## Takes` section does name each Take's model, and the section and the Logbook's `take` entries say when the Takes came from the Workflow. How a Take is built and judged is in [the Ticket contract](../ticket-contract.md).

## A scan that must pass doesn't go in a Step

A Step cannot stop a Feature. A Step that fails or reports itself blocked is listed as not done, and the draft pull request still opens. So a security or policy scan that must hold a Feature does not belong in a Step.

Put it in the [`check` command](configure.md#check-is-the-work-good) instead, after the tests:

```json
{
	"check": "npm test && npm audit --audit-level=high"
}
```

A finding then fails the check like a failing test does. The usual fix rounds work on it, and a check that stays red after them stops the run: the Tickets after it wait, the draft pull request opens, and the Feature gets the needs info Signal with a comment naming the Ticket after which the check fails, why the fix rounds stopped, and what failed: the check command, the branch, the failing tests and the end of the output, so you can run it yourself, push a fix to the branch and give the Go again. A Step's changes go through the same check, so a Step cannot bring in a finding either.

Nightjar runs the check itself, not as the Coding agent, so the agent's deny rules do not hold it: a scanner there may reach the network to fetch its rules or advisories, which the agent's own commands may not.

A Step whose prompt runs a review skill, such as a security review, is advisory. The pull request's Workflow section lists it as done or not done and, with an `until`, what is left; a person reads that, and the Feature is not held.

## A prompt in its own file

A Step's `prompt` that starts with `@` is a path from the repo's root to a Markdown file, such as `"prompt": "@factory/steps/design-review.md"`. Nightjar reads the file when the Step runs, from the Feature's worktree, so a Feature that changes the file builds with its own version. A path that is absolute or leaves the repo is refused when `factory.json` loads, naming the Step. A file missing at run time leaves the Step not done, with the reason in the pull request. `nightjar doctor` reports a missing file, and a `/skill` the file names that a headless session does not load, for that Workflow only. Keep the files in `factory/steps/`: `.factory/` holds the gitignored run output.

## A Workflow's own prompt

A Workflow can also have a `prompt`: text added to the build Session's instructions for each Ticket of a Feature that picks it, as the `bug` Workflow does. A Workflow with a `prompt` may have no Steps; one without a `prompt` builds as before.

## A Workflow's description

A Workflow can have a `description`: one line on what it is for and when to pick it, such as `"description": "Changes to authentication or untrusted input; pick it for a security fix."`. Nightjar never acts on it and the agent is never given it. It is for the person choosing a Workflow, for `/nightjar:feature`, which reads it to suggest one, and for [`nightjar ui`](ui.md#the-workflows-page), which shows it under the Workflow's name.

## A Workflow's model and effort

A Workflow can have its own `model` and `effort`, which a Feature on it builds on in place of the top-level `model` and `effort` of `factory.json`. Give a security Workflow a stronger model, or a docs Workflow a lighter one, without a `**Model:**` line on every Ticket:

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

They hold for every Session of a Feature on the Workflow (picked with `**Workflow:**`, or through `defaultWorkflow`) that would otherwise run on the repo's defaults: each Ticket's build, each Take, each Step and its fix rounds, a Feedback round, a Pull-check fix and a Conflict fix. A Ticket's Quick rounds and fix rounds go on in the Session its build ran in, so they stay on the model it was built on. For each of them, the model is the first of:

1. `--model` on the command line.
2. The Ticket's own `**Model:**` line, for a Ticket's build ([the Ticket contract](../ticket-contract.md)), or a Step's own `model`, for that Step.
3. For a Take, the model its Takes list names: a Ticket's own `**Takes:**` list of models comes before its `**Model:**` line, and a Workflow's `takes` list comes after it, so a Ticket with a `**Model:**` line builds every Take on that model ([above](#build-every-ticket-more-than-once)).
4. The Workflow's `model`.
5. The top-level `model`.

Effort is picked the same way, on its own, without the Takes list: a Workflow with only `effort` keeps the repo's model, and one with only `model` keeps the repo's effort.

The Review, its Review rounds, the judge of the Takes, the Preflight and the Retro never take the Workflow's: they run on `review.model` and `review.effort`, or `preflight.model` and `preflight.effort`, else the repo's defaults, so the branch under review gets no say in how it is reviewed. A Feature on no Workflow builds as before.

To check what a Feature would run on, `nightjar create --dry-run` names the Workflow's model and effort after its name (`on the Workflow security, on opus at high`), and the Workflows page of `nightjar ui` shows them as **Runs on**, in the ledger and on the Workflow's own page, and on the boxes that run on the build's defaults ([The Workflows page](ui.md#the-workflows-page)). The draft pull request's `## Workflow` section names the model and effort the Workflow set, even when the Workflow has no Steps; it says nothing of them for a Workflow that sets neither.

## Findings, not code: `output: "note"`

A Workflow can also have `output: "note"`, for work whose result is findings, not code, as the `exploration` Workflow does. Each Ticket's Session may then write only under `docs/research/`: its settings allow Edit and Write there alone, and Bash only for git's read commands, as the repo's `allowedCommands` could write anywhere. The fixed deny rules stay as they are. A Session that writes no note is handed back as one that changed no file. Once the Feature is built, its draft pull request holds the note, and the Feature gets `ready-for-human` with a comment whose Next step is to read the note, then close the Feature or follow up. A note Workflow cannot have Steps, as a Step can edit code anywhere: `nightjar doctor` fails it, and a Feature that picks it is refused.

## Serve the app and reach localhost

A Workflow can also have `serve`, a command started in the background in the worktree before its Steps and stopped after them (it reads its port from the variables of `ports.env`, so `ports` is required); `allowedCommands` and `allowedTools`, which its Steps may use besides the usual ones; and `localNetwork`, which lets its Steps reach localhost and nothing else. The fixed deny rules (committing, pushing, switching branches, the outside network, `gh`) cannot be loosened by any of these.

A design review built on a skill, in this case [Impeccable](https://github.com/pbakaus/impeccable) (any skill the agent can load works the same way):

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

Every Session runs its commands in Claude Code's sandbox with no network (see [What no setting changes](limits.md#what-no-setting-changes)); `localNetwork` opens localhost to a Step, and nothing else. What it holds depends on the machine:

| Machine | What `localNetwork` does |
| --- | --- |
| macOS | Commands reach localhost, including the `serve` Nightjar started, and nothing else. The design-review example above has been shown to work here. |
| Linux, WSL2 | A sandboxed command has its own private loopback, so a direct connection to `127.0.0.1:$APP_PORT` may not reach `serve`; only HTTP clients that honour the sandbox's proxy variables may. This has not yet been checked for `curl`, Playwright or a raw TCP client, and `nightjar doctor` warns about it. |
| WSL1, native Windows | Claude Code cannot sandbox here, so Nightjar builds nothing. |

## Screenshots as Evidence: `capture`

A Workflow with `serve` can also have `capture`, for **Evidence**: screenshots of the running app that the Review reads and the draft pull request shows. Nightjar takes them itself, outside the sandbox, in the machine's own Chrome or Chromium run headless: `CHROME_PATH` names it, else Nightjar looks on the PATH for `google-chrome`, `google-chrome-stable`, `chromium`, `chromium-browser` and `microsoft-edge`, then in Chrome's usual place on macOS; `nightjar doctor` warns, for each Workflow with `capture`, when it finds none. Each page opens at `http://127.0.0.1:<the serve port><path>`, never at a URL from elsewhere, and gets at most 30 seconds. Evidence is advisory, as a Step is: a screenshot not taken is listed with its reason. A Workflow with `capture` and no `serve`, or with `output: "note"`, is refused when `factory.json` loads.

```json
"capture": {
	"paths": ["/", "/settings"],
	"viewports": [{ "name": "desktop", "width": 1280, "height": 800 }],
	"changed": ["src/ui/**", "src/**/*.css"]
}
```

| Key | What it does |
| --- | --- |
| `capture` | Takes the screenshots; needs `serve`. `{}` takes the defaults below. |
| `capture.paths` | Paths on the served app to capture on every build, each starting with one `/` and holding no whitespace. Each Ticket's Session may name more. `[]` when left out. |
| `capture.viewports` | The screen sizes each page is captured at, each a `name` (lowercase letters, digits and `-`) and a `width` and `height` from 200 to 4000. Left out: `desktop` (1280×800) and `phone` (390×844). |
| `capture.changed` | Globs relative to the repo's root naming the files of the app's UI, such as `["src/ui/**", "src/**/*.css"]`: Nightjar captures only when the Feature's branch changes one. Left out, every build captures; an empty list is refused. |

With `capture`, each Ticket's build Session is told that Nightjar screenshots the served app after every Ticket is built, and may answer with `pages`: at most 5 paths on that app, each with the acceptance criterion it shows (a path is at most 200 characters, a criterion at most 300). A path that breaks the `capture.paths` rule, such as a full URL, `//host` or one with whitespace, is dropped, so every page opens under `http://127.0.0.1:<the serve port>`. Nightjar keeps each page as a `Factory-Page: <path> <criterion>` trailer on that Ticket's commit, so a later run on the branch still has them.

The capture runs once per build, after the Steps that run after all Tickets and before the Review, and only on a complete Feature: every Ticket built, the check green and the run not paused. It opens the `capture.paths` first, then the pages the Sessions named, in Build order, each path once (the first Ticket to name it keeps it), at most 12 pages in all. Nightjar starts `serve` on the first reserved port, takes each page at each viewport into `.factory/evidence/` in the Feature's worktree (never committed), and stops `serve` after the last screenshot.

The draft pull request gets an `## Evidence` section with a line per page, naming the Ticket and the criterion when a Session named it, and, under it, a line per viewport: the screenshot, or `not taken:` and why, such as no browser found, a `serve` that failed, or a page that took more than 30 seconds. On GitHub each screenshot is shown as an image, `![<page> at <viewport>](<link>)`: once the Feature's branch is pushed, Nightjar pushes the screenshots as one commit with no parent, holding only them, to a branch of their own, `factory-evidence/<the branch's name after factory/>`, force-pushed on each build and never merged, and links each image by that commit (ADR 0025). Its branch, index and working tree are never touched, and `factory-evidence/` is outside `factory/`, so no listing of Nightjar's branches or drafts reads it as a Feature's. On Azure Repos each screenshot is shown the same way, but no ref is pushed: Nightjar uploads each PNG as an attachment of the Feature's pull request and links the address Azure Repos gives it. A draft this build opens gets them once it is open, and its body is rewritten to show them. When that push or an upload fails, each screenshot's line names its file with `taken but not attached:` and why, and the build goes on as it would without it. A Code host module that cannot attach images names each screenshot by its file. When pages were left out over 12, the section says how many. When `capture.changed` matches no file the branch changes, nothing is served or taken, the draft has no Evidence section, and the terminal and the Logbook say which globs nothing matched. The Logbook's `capture` entry counts the screenshots taken and not taken.

When at least one screenshot was taken, the Review's Spec axis gets them: its prompt lists each file in `.factory/evidence/` with its page, its viewport and the criterion it shows, and the pages not taken. The axis Reads each image and checks it against its criterion and the Feature's acceptance criteria; a criterion a screenshot plainly contradicts is an issue with the image as its file, while a blank page, an error page or a login wall counts as a failed capture, not an issue, and a page not taken is never held against the Feature. The Standards axis never gets them, nor does the Review after a Review round or a Feedback round, which may run on changed code.

Next: [Another Tracker or Code host](another-tracker.md)
