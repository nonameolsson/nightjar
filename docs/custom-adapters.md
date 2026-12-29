# Custom Adapter modules

If your team uses another Tracker or Code host than the built-in ones, write its Adapter as a module. The two are separate, so you can write one and keep GitHub or Azure DevOps for the other.

1. [Name the module](#name-the-module) in `factory.json`.
2. [Write the module](#write-the-module) with the methods every Adapter needs.
3. [Test the module](#test-the-module) with [`nightjar contract`](articles/reference/cli.md#nightjar-contract).
4. Add optional methods to the [Tracker](#optional-tracker-methods) or the [Code host](#optional-code-host-methods), one at a time, for what your team wants.

## Name the module

```json
{
	"tracker": { "type": "module", "path": "./tools/my-tracker.js", "options": { "project": "web" } },
	"codeHost": { "type": "github" },
	"check": "make check",
	"allowedCommands": ["make check"]
}
```

[`codeHost`](articles/reference/factory-json.md#codehost) takes the same `{ "type": "module", "path": ... }`. The path starts at the repo's root. Your module gets `options` as you wrote it. Keep secrets out of it, and read them from the environment.

Nightjar refuses to start when it cannot load the module, or when a required method is missing. The message says which.

## Write the module

A Tracker module exports `createTracker`, and a Code host module exports `createCodeHost`. One module may export both. Nightjar calls each once with a context, and it returns the Adapter or a promise of it.

| Context field | What it is |
| --- | --- |
| `root` | The repo's root. |
| `options` | `options` from `factory.json`, or `{}`. |
| `signals` | The name each Signal has on your Tracker: `go`, `ready`, `working`, `needsInfo`, `human` and the rest. |
| `mark` | The name of the Nightjar mark, from [`mark`](articles/reference/factory-json.md#mark). |
| `trusted` | The logins in [`trusted`](articles/reference/factory-json.md#trusted). When it is left out, use your system's own rule, such as write access. |

The types are exported from `@nonameolsson/nightjar`. The Reference shows every method and field of [`Tracker`](articles/reference/package.md#tracker) and [`CodeHost`](articles/reference/package.md#codehost).

An id is a string, spelled as your Tracker spells it (`42`, `PROJ-123`). Nightjar reads no meaning into it. Throw when your system refuses a call, so that Nightjar can say why.

### A minimal Tracker

Replace each `todo` with a call to your system:

```js
// tools/my-tracker.js
/** @import { AdapterContext, Tracker } from '@nonameolsson/nightjar' */

/**
 * @param {AdapterContext} context
 * @returns {Tracker}
 */
export function createTracker({ options, signals, trusted }) {
	const todo = (what) => () => {
		throw new Error(`my-tracker: ${what} is not written yet`);
	};
	return {
		me: todo('me'),
		assignedFeatures: todo('assignedFeatures'),
		feature: todo('feature'),
		standing: todo('standing'),
		tickets: todo('tickets'),
		comments: todo('comments'),
		addSignal: todo('addSignal'),
		removeSignal: todo('removeSignal'),
		comment: todo('comment'),
		reference: (id) => ({ id, text: `#${id}` })
	};
}
```

| Method | What it does |
| --- | --- |
| `me()` | Gives the login of the signed-in person. |
| `assignedFeatures(person)` | Lists the open Features assigned to `person` that carry the Go, oldest first. |
| `feature(id)` | Reads one Feature: `{ id, title, body }`. |
| `standing(id)` | Gives the item's `{ assignees, signals }`. Add `closed: true` for a closed item, so that [`nightjar diagnose`](articles/reference/cli.md#nightjar-diagnose) can say so. |
| `tickets(featureId)` | Lists the Feature's Tickets in the order your Tracker shows them, each with its blockers. |
| `comments(id)` | Lists the comments, oldest first. `trusted` says whether the Coding agent may read one. |
| `addSignal(id, signal)` | Shows the Signal as a label or a tag, [never as a state](adr/0002-signals-are-labels-or-tags-never-states.md). |
| `removeSignal(id, signal)` | Takes the Signal off. One the item does not carry is no fault. |
| `comment(id, body)` | Posts a new comment with the body unchanged. Give back its web address, and the Status note can link to it. |
| `reference(id)` | Gives the text that links a Ticket from a pull request. |

### A minimal Code host

`createCodeHost` has the same shape. It returns these six methods:

| Method | What it does |
| --- | --- |
| `push(folder, branch)` | Pushes the `HEAD` of the worktree in `folder` to `branch`. |
| `openPull(branch)` | Gives the open pull request of `branch`, as `{ id, url }`, or `null`. |
| `createDraft({ title, head, base, body })` | Opens a draft pull request, and gives its `{ id, url }`. |
| `editBody(pull, body)` | Replaces the body, and keeps the references placed before in one block at its end. |
| `placeReferences(pull, references)` | Links each Ticket that is not linked yet. It never closes one or sets its state. |
| `comment(pull, body)` | Posts a comment with the body unchanged. |

## Test the module

Run the suite the built-in Adapters meet. It needs no test runner, only a module that exports a harness: a function that makes your Adapter over an empty, throwaway instance of your system.

```js
// tools/my-tracker.contract.js
import { DEFAULT_SIGNAL_NAMES } from '@nonameolsson/nightjar';
import { createTracker } from './my-tracker.js';

export async function trackerHarness(world) {
	const system = await startTestInstance(); // your own set-up
	await system.load(world.items);
	const tracker = await createTracker({
		root: process.cwd(),
		options: {},
		signals: DEFAULT_SIGNAL_NAMES,
		mark: 'nightjar',
		trusted: world.trusted
	});
	return {
		tracker,
		// the id your Tracker gave the item the world calls `key`
		id: (key) => system.idOf(key),
		// runs after the case, pass or fail
		close: () => system.stop()
	};
}
```

[`world`](articles/reference/package.md#trackerworld) is what your Tracker must hold for one case: the signed-in person, the people it trusts, and its items.

```bash
nightjar contract ./tools/my-tracker.contract.js
```

It prints each behaviour, and why one fails. Over the minimal module above, that is every one:

```text
Tracker contract
  FAIL  names the signed-in person
        my-tracker: me is not written yet
  FAIL  lists the open Features assigned to a person that carry the Go, oldest first
        my-tracker: assignedFeatures is not written yet
  ...

12 of 12 behaviours fail.
```

The exit code is 0 when every behaviour holds and 1 when one fails. It is 2 when the module cannot be loaded or exports no harness.

Most optional methods have a suite of their own, which runs when your Adapter has the method. Run the command before your first build, and again whenever you change the module. To use your own test runner instead, import the [contract suites](articles/reference/package.md#contract-suites): each case has a `name` and a `run(harness)`.

### The Code host's harness

Export `codeHostHarness`, a function with no arguments. The module may export `trackerHarness` too. It returns these fields:

| Field | What it is | Needed for |
| --- | --- | --- |
| [`codeHost`](articles/reference/factory-json.md#codehost) | Your Adapter, over a repo with only its base branch. | every Code host |
| `base` | The branch that pull requests can target. | every Code host |
| `commit(message)` | Makes one more commit in a worktree, on top of the earlier ones. Gives `{ folder, commit }`. | every Code host |
| `branch(name)` | Gives the commit that branch points at on the host, or `null`. | every Code host |
| `pull(pull)` | Gives the pull request as your host shows it, a [`PullView`](articles/reference/package.md#pullview). | every Code host |
| `close()` | Cleans up after a case. | optional |
| `drafts` | What people and the host do to a pull request ([below](#what-drafts-holds)). | `nightjarDrafts`, `openPulls`, `publish`, `botPulls`, `pullState`, `mergedNightjarPulls`, `releaseState`, `commitChecks`, `pushProtection` |
| `bench` | Gives feedback on a pull request ([below](#what-bench-reviews-evidence-and-release-hold)). | `feedback` and `reply`, `openPulls` |
| `reviews` | Shows the Reviews and Review threads. | `postReview` |
| `evidence` | Opens a screenshot's link. | `attachEvidence` |
| `release` | Cuts release branches. Without it, the suite is skipped. | `releaseState` |

[`src/fakes/harness.ts`](../src/fakes/harness.ts) holds a complete pair, for a Tracker and a Code host kept in memory.

### What `drafts` holds

| Function | What it does | Needed for |
| --- | --- | --- |
| `checks(pull, { pending, failed })` | Sets the Pull checks on the head commit. | every `drafts` |
| `passed(pull)` | Finishes one Pull check green. | every `drafts` |
| `annotated(pull, failed)` | Makes one check red, with its detail in annotations. Without it, that case is skipped. | `nightjarDrafts`, on a host that reads annotations |
| `engage(pull)` | Has another account comment. | every `drafts` |
| `ready(pull)` | Marks it ready for review. | every `drafts` |
| `closePull(pull)` | Closes it. | every `drafts` |
| `fork(pull)` | Moves its head branch to a fork. | `botPulls` |
| `behind(pull)` | Lands a commit on the base that its head lacks. Without it, that case is skipped. | `botPulls` |
| `merge(pull)` | Merges it, as a person does. | `pullState`, `mergedNightjarPulls`, `releaseState` |
| `commitChecks(commit, state)` | Brings the host's checks on that commit to `state`. | `commitChecks` |
| `pushProtection(state)` | Brings the repo's push protection to `state`. | `pushProtection` |

### What `bench`, `reviews`, `evidence` and `release` hold

| Function | What it does |
| --- | --- |
| `bench.give(pull, given)` | Puts feedback on the pull request, as a person or a check would. Gives the id `feedback` reads it back by. [`Given`](articles/reference/package.md#given) lists what it can be. |
| `bench.thread(pull, id)` | Gives the bodies of the replies to line comment `id`. |
| `bench.resolve(pull, id)`, `bench.reopen(pull, id)` | Resolves or reopens the thread of line comment `id`. Give both, or neither to skip those cases. |
| `reviews.diff(pull, files)` | Makes the pull request's diff hold these files and lines. |
| `reviews.reviews(pull)` | Lists the reviews posted, oldest first. |
| `reviews.threads(pull)` | Lists the threads on lines of the diff, oldest first. |
| `reviews.reply(pull, threadId, said)` | Has someone else reply in a thread. Gives the id `feedback` reads it back by. |
| `reviews.decisions(pull)`, `reviews.decide(pull, number, picked)` | Lists the places that ask an issue with no line, and picks a Choice there. Give both, or neither to skip those cases. |
| `evidence.open(url)` | Gives what a person who opens the link gets, as text, or `null`. |
| `evidence.worktree(folder)` | Gives a stamp of the worktree's `HEAD`, index and files, to see that nothing changed. |
| `release.cut(name)` | Cuts the branch `name` from the base as it stands. |
| `release.commit(name, message)` | Lands a commit on that branch. |
| `release.pick(name, pull, line)` | Cherry-picks a merged pull request onto it. With `line`, the message names the merge commit, as `git cherry-pick -x` writes it. |

The types are in the Reference: [`FeedbackBench`](articles/reference/package.md#feedbackbench), [`ReviewBench`](articles/reference/package.md#reviewbench), [`EvidenceBench`](articles/reference/package.md#evidencebench) and [`ReleaseWorld`](articles/reference/package.md#releaseworld).

## Optional Tracker methods

Add the ones whose result your team wants. Nightjar builds without any of them.

| You want | Add |
| --- | --- |
| [`nightjar create`](articles/reference/cli.md#nightjar-create) to make Features | [`createFeature`, `createTicket`, `block`](#make-features) |
| [`nightjar sweep`](articles/reference/cli.md#nightjar-sweep) to make a Sweep | [`sweep`, `createFeatureUnder`, `sweeps`](#make-sweeps) |
| A single issue built as a Feature | [`loneIssues`](#build-a-lone-issue) |
| The page to list what waits and what is shelved | [`waitingOn`, `shelf`, `ticketCounts`, `readMany`](#fill-the-page) |
| One comment per Feature that says how it goes | [`statusNote`](#keep-a-status-note) |
| Sources that make Features | [`featuresFrom`, `assign`, `trusts`](#serve-sources) |
| The report of a red base kept current | [`rewriteFeature`, `closeFeature`](#keep-the-report-of-a-red-base-current) |
| Explorations | [`explorations`, `referenced`](#run-explorations) |
| A Shortlist of what to do next | [`openItems`, `closeItem`](#serve-a-shortlist) |
| To be told why a Go does not build | [`carryingGo`, `goGivenBy`, `featureOf`](#explain-a-go-that-does-not-build) |
| The Nightjar mark, or a status people can filter on | [`addMark`, `mirrorStanding`](#show-nightjars-work-in-the-tracker) |
| Nightjar to act as a login of its own | [`owner`, `account`](#say-who-nightjar-acts-for) |

### Make Features

Add all three, and [`nightjar create`](articles/reference/cli.md#nightjar-create) works on your Tracker ([the Ticket contract](ticket-contract.md)). Nightjar refuses to start with only some of them.

- `createFeature({ title, body })` makes a Feature with no Signal and no assignee, and gives its id.
- `createTicket(featureId, { title, body })` makes a Ticket as the Feature's last child, with no Signal, and gives its id.
- `block(id, blocker)` links `id` as blocked by `blocker`, so that `tickets` reads it back.

### Make Sweeps

Add these three beside the ones that [make Features](#make-features), and [`nightjar sweep`](articles/reference/cli.md#nightjar-sweep) works ([One change for many repos](articles/many-repos.md#one-change-for-many-repos-a-sweep)). Without them it refuses, and the Fleet draws no Sweep grid.

- `sweep(id)` reads the item as a [`Sweep`](articles/reference/package.md#sweep): its Tickets in Build order and the Features already under it. When the item is no Sweep, give a string that says why.
- `createFeatureUnder(sweepId, { title, body })` makes a Feature as a child of the Sweep, as `createFeature` does.
- `sweeps()` gives the ids of the open Sweeps, oldest first: the items one level above a Feature that carry a `**Repos:**` line.

In the suite's worlds, a Sweep is an item with a `**Repos:**` line, and a Feature under it has a `**Repo:**` line that names `r`. If your Tracker tells a Sweep by its type, give those items that type.

### Build a lone issue

Set `loneIssues: true` when your Tracker can tell whether an issue has sub-issues. An issue with no sub-issues and no parent is then a Feature of one Ticket, itself:

- `assignedFeatures` and `feature` give it with `lone: true`.
- `tickets` gives the issue itself as its one Ticket, ready with or without the ready Signal.
- `standing` gives the `parent` of an item that is another Feature's Ticket and has none of its own.

### Fill the page

Each of these fills one part of [`nightjar ui`](articles/reference/cli.md#nightjar-ui). Without it, the page says what your Tracker cannot list.

- `waitingOn(person)` lists the open Features assigned to `person` that wait on them, oldest first. Each has `signal: 'needsInfo'` or `'human'`, and `needsInfo` when it carries both.
- `shelf(person, max)` gives `{ features, total }`: the open Features assigned to `person` with no Signal, last updated first. A stray ready counts as no Signal, and `total` counts those past `max` too.
- `ticketCounts(ids)` gives a `Map` from each id to `{ total, closed }`, or to `null` when it cannot be read.
- `readMany(ids, ask)` reads many items in a few calls, as a `Map` from id to `{ feature, standing, comments, tickets, featureOf }`. Without it, the page reads them one at a time, every minute.

On the Shelf, `hasTickets` says whether a Feature has Tickets, open or closed. `updated` must move with every change to the item, its Signals included. A Ticket is never on the Shelf.

In `readMany`, `feature` and `standing` are what those methods give. Give `comments`, `tickets` and `featureOf` (an id, or `null`) only when `ask` has them `true`. A Ticket here needs only `{ id, title, open, blockedBy }`. Leave out an item you cannot read, and reject only when you can read none.

When `ask` has `state` true, also give `state`: `{ updatedAt, labels, milestone, tickets }`, as `openItems` gives them. `tickets` holds the open ones, each `{ id, updatedAt }`. The [Shortlist tab](articles/shortlist.md#the-shortlist-tab) tells from it what changed. Without it, the tab marks only a closed issue and a new Signal.

### Keep a Status note

Add `statusNote(id, body)`, and each Feature gets one comment that Nightjar rewrites as the build goes on ([ADR 0012](adr/0012-one-status-note-per-feature-edited-in-place.md)).

- The first call posts a comment as the signed-in person.
- Each later call edits that comment in place, which notifies nobody.
- Find it with `statusNoteOf`, exported from the package. It looks for the first comment by the signed-in person that opens with the hidden marker.
- Never edit a comment someone else wrote, even one with the marker.

### Serve Sources

- `featuresFrom(source)` finds the Features a Source made, open or closed, oldest first, as `{ id, key, open, at }`. Without it, intake cannot tell what it made before.
- `assign(id, person)` assigns the Feature. A Source with `"go": true` is refused without it.
- `trusts(person)` says whether `person` is trusted: on `trusted` when it is set, else by your Tracker's own rule. Without it, only [`trusted`](articles/reference/factory-json.md#trusted) counts.

To find a Source's Features, search for the text `nightjar:source=NAME`. Then read the first marker of each body, `<!-- nightjar:source=NAME key=KEY -->`, as a search can match more.

### Keep the report of a red base current

Nightjar makes a Feature that reports a red base ([ADR 0029](adr/0029-a-check-red-only-on-the-base-passes-and-the-base-is-run-to-tell.md)), and needs `createFeature` and `featuresFrom` for it. Two more methods keep it true. Without them it goes stale or stays open, and Nightjar says so.

- `rewriteFeature(id, { title, body })` replaces the title and body, and nothing else.
- `closeFeature(id)` closes the Feature as done, never as "not planned" or Removed. Leave its Tickets alone, and a Feature that is already closed as it is.

### Run Explorations

- `explorations(person)` lists the open items assigned to `person` that carry the explore Signal and not the working Signal, oldest first, as `{ id, title, createdAt }`. Any item will do, but not a pull request.

  Without it, [`--watch`](articles/reference/cli.md#nightjar-build) runs no Exploration, and [`nightjar doctor`](articles/reference/cli.md#nightjar-doctor) says `explore: not supported`.
- `referenced(id, max)` reads up to `max` items that the body or a comment of `id` refers to, as `{ id, title, body, comments }`. Without it, an Exploration still runs, with no referenced issues.

For `referenced`, keep the order of first mention, the body before the comments, and give each item once. Do not follow what those items refer to. Skip one you cannot read, and read the next in its place.

The suite makes each of its worlds twice, so your harness must give an item the same id both times.

### Serve a Shortlist

Add `openItems()`, which gives every open item your Tracker reaches, oldest first, each as an [`OpenItem`](articles/reference/package.md#openitem). A Shortlist is made from them ([ADR 1635](adr/1635-a-shortlist-ranks-by-what-was-recorded-and-closes-nothing.md)). Without it, your Tracker has no Shortlist.

- List Features, Tickets and every other issue, whoever has them. Leave out pull requests.
- Give each item's whole body and every comment, read past the first page.
- Set `trusted` on the item and on each comment by the rule `comments` uses. Nightjar marks the text of anyone else as untrusted data.
- Throw when you cannot read an item's comments or blockers. An empty list would say there are none.

For this suite, your harness also sets the `author`, `labels` and `milestone` of an item that names them.

Add `closeItem(id, as)` too, and the Shortlist tab gets its [**Close** button](articles/shortlist.md#close-an-issue) ([ADR 1658](adr/1658-the-person-closes-an-issue-of-the-shortlist-from-the-page.md)).

- `as` is `'done'` or `'not planned'`. Close the item in the way your Tracker says that.
- Close any open item, a Feature or not. Leave its Tickets alone, and an item that is already closed as it is.
- Post no comment. The page posts the person's own with `comment` first.

The button also needs [`readMany`](#fill-the-page) to give `state`, which tells the page that the issue has not changed. Without either, each row links to the issue instead.

### Explain a Go that does not build

- `carryingGo()` lists every open item that carries the Go, whoever has it, oldest first, as `{ id, title, body, kind, feature, assignees }`. [`nightjar doctor`](articles/reference/cli.md#nightjar-doctor) and the page then name the ones that are not building.
- `goGivenBy(id)` gives the login that last put the Go on the item, or `null` when your Tracker keeps no record. Add it with `trusts`, and a run can move [a Go on a Ticket](articles/the-go.md#a-go-on-a-ticket) to its Feature.
- `featureOf(id)` gives the Feature that owns the item: itself, its parent, or `null`. A Ticket that waits on another Feature is then explained by that Feature, not only by the blocking item.

In `carryingGo`, `kind` is `'feature'`, `'ticket'` or `'lone'`. Give a Ticket's `feature` only when your Tracker reaches it and it is a Feature, as a run moves the Go there.

### Show Nightjar's work in the Tracker

When your Tracker refuses one of these, throw. Nightjar writes the refusal to the Logbook and goes on.

- `addMark(id)` puts the Nightjar mark on a Feature as a label or a tag, under the context's `mark`. An item that has it already is no fault.
- `mirrorStanding(id, standing)` writes the Feature's Standing to the item's own status, when [`issueStatus`](articles/configure.md#issuestatus-show-the-standing-on-the-issue) is on.

`standing` is one of four. Map them to your own status names, and never to one that closes the item:

| Standing | The Feature | On GitHub |
| --- | --- | --- |
| `'queue'` | has the Go, or is paused | Todo |
| `'building'` | is being built | In progress |
| `'waiting'` | needs info, needs a person, or was stopped | In progress |
| `'pull'` | has its draft pull request open | In review |

### Say who Nightjar acts for

- `owner` is a field, not a method: set it to the person's login when `me` gives another one, as with a [Nightjar App](articles/nightjar-app.md). Nightjar then @mentions that person when a Feature waits on them.
- `account()` gives `{ name, id }`: the name `me` gives, and your Tracker's own id for it, or `null`. A client of the run state compares by the id, or by name without it.

## Optional Code host methods

Nightjar opens draft pull requests without any of these.

| You want | Add |
| --- | --- |
| Failed Pull checks fixed | [`nightjarDrafts`](#fix-failed-pull-checks) |
| Conflicts with the base fixed | [`conflicts`](#fix-conflicts-with-the-base) |
| Drafts taken out of draft | [`publish`, `requestReview`](#publish-a-draft) |
| Comments on a draft answered | [`feedback`, `reply`](#answer-feedback) |
| A round to start with no new Go | [`openPulls`](#start-a-round-with-no-new-go) |
| The Review on the lines it is about | [`postReview`](#post-the-review-on-the-lines) |
| A Review's questions answered with a letter | [`questions`, `answer`](#let-a-person-pick-a-choice) |
| Screenshots shown in the draft | [`attachEvidence`](#show-screenshots-in-the-draft) |
| Nightjar to know what merged | [`pullState`, `mergedNightjarPulls`, `mergedPulls`, `releaseState`](#follow-a-merge) |
| Dependency-bot pull requests fixed | [`botPulls`](#serve-dependency-bots) |
| To hear what the host's own checks and settings say | [`commitChecks`, `pushProtection`](#read-the-hosts-checks-and-settings) |
| The Nightjar mark on each draft | [`markPull`](#mark-each-draft) |

Nightjar's branches start with `factory/`. When [`branchPrefix`](articles/reference/factory-json.md#branchprefix) names another, give your Code host a `branchPrefixes` field too, such as `['nightjar/', 'factory/']`.

### Fix failed Pull checks

Add `nightjarDrafts(listing)` for [`pullChecks.enabled`](articles/reference/factory-json.md#pullchecksenabled). It lists Nightjar's open draft pull requests, oldest first, each as a [`NightjarDraft`](articles/reference/package.md#nightjardraft).

| Field | What to give |
| --- | --- |
| `checks.pending` | `true` while a check on the head commit runs. |
| `checks.failed` | Every check that finished red, as `{ check, job, step, logTail, log }`. |
| `logTail` | The end of the failed job's log, without the time of each line. The last 2,000 lines is plenty. |
| `log` | The whole log, when you could read it. The Session can then search it. |
| `personEngaged` | `true` once another account reviewed or commented. A review your code scanner posts to report an alert does not count. |
| `openedAt`, `checkCount`, `commits` | What [Publish](#publish-a-draft) reads. List the commits only when called with `{ commits: true }`. |
| `conflicts` | What [`conflicts`](#fix-conflicts-with-the-base) answers. |
| `author` | The login that opened it. Publish then asks no review of its own author. |

A check such as code scanning may mark lines of files and have no log. Put each mark in its `logTail`, after the check's summary: `path:line  title`, then the message.

Leave out a pull request that is closed, merged or marked ready. Keep one whose body holds `<!-- nightjar-published -->`, as Nightjar published that one itself.

### Fix conflicts with the base

Add `conflicts(pull)` beside `nightjarDrafts` for [`conflicts.enabled`](articles/reference/factory-json.md#conflictsenabled). It gives `'yes'`, `'no'`, or `'unknown'` while your host has not worked it out. Give the same answer in each draft's `conflicts`, which [`--watch`](articles/reference/cli.md#nightjar-build) picks drafts by.

A draft gets its fix [at its turn](articles/learn/talk-back.md#a-conflict-fix-nightjar-merges-your-base-in). While one waits, a run lists your pull requests with [`openPulls`](#start-a-round-with-no-new-go), so one you marked ready counts in the order too. It calls `conflicts(pull)` for each that `nightjarDrafts` leaves out. Without `openPulls`, the order holds only the drafts.

[`nightjar ui`](articles/reference/cli.md#nightjar-ui) calls `conflicts(pull)` once a minute for each of your open pull requests that `nightjarDrafts` leaves out, such as one you marked ready. Without it, the page cannot say whether those conflict.

### Publish a draft

Add `publish(pull)` beside `nightjarDrafts` for [`publish`](articles/reference/factory-json.md#publish). It takes the draft out of draft, as a person does. One already out stays so. Never merge, approve or close it, and never turn one back into a draft.

Nightjar decides when. It needs `openedAt`, `checkCount` and `commits` on each draft, and never publishes one without them.

Add `requestReview(pull, reviewer)` when your Tracker names an [`owner`](#say-who-nightjar-acts-for). It asks that person to review the draft, so your host notifies them. Asking twice is no fault.

### Answer feedback

Add `feedback(pull)` and `reply(pull, feedbackId, body)`, and Nightjar answers comments on a draft in a Feedback round. Nightjar refuses to start with only one of them.

`feedback` gives every piece, from all pages, in any order:

| Field | What it is |
| --- | --- |
| `id` | The kind, a colon and your host's own id: `comment:123`, `review:45` or `check:678`. |
| `kind` | `comment`, `review` or `check`. |
| `author` | The person, or the app that ran the check. |
| `body` | The text. For a check, its name and the last 4 KB of its output. |
| `at` | When it was said. |
| `trusted` | Whether the author is trusted, by the rule the Tracker uses. Only trusted feedback reaches the Coding agent. |
| `path`, `line` | A line comment's file and line. |
| `outdated` | `true` when the line is gone from the head commit. Give `path` and no `line`. |

Give line comments, comments in the conversation, reviews with a body, and checks that failed or timed out. Leave these out:

- **Nightjar's own words.** Skip whatever ends with the footer, whoever wrote it, as Nightjar often posts as the reviewer's own login. The older `_Built by Nightjar._` counts too.
- **A resolved Review thread**, with every reply in it, until someone reopens it. Keep a trusted reply that [picks a Choice](#let-a-person-pick-a-choice).

  If your host cannot say whether a thread is resolved, throw.

A check's author is an app. Trust the ones in [`codeHost.trustedChecks`](articles/reference/factory-json.md#codehosttrustedchecks), as the GitHub Code host does.

`reply` answers a line comment in its thread. It answers anything else in the conversation, and quotes the start of what it answers. End the body with the footer, or Nightjar reads its own answer as feedback. Throw when the host has no such feedback.

### Start a round with no new Go

Add `openPulls(prefix)` beside `feedback` and `reply`. A trusted request for changes then starts a Feedback round under [`--watch`](articles/reference/cli.md#nightjar-build). Without it, only a new Go does.

It lists the open pull requests, draft or not, on this repo's own branches that start with `prefix`, oldest first, each as an [`OpenPull`](articles/reference/package.md#openpull):

- `commits` holds those the base lacks, oldest first, each with its whole message, trailers too. Give each its `id`, the full hash, so the page can tell whether a red draft's [head commit is Nightjar's](articles/feature-page.md#failed-pull-checks).
- `changesRequested` holds every review that requested changes, oldest first, with the same `id` and `trusted` as in `feedback`.
- `headCommit` is the commit the branch points at on your host. When Nightjar answers no more requests for changes, its Status note names this commit, or none if you leave it out.

The Settings page of [`nightjar ui`](articles/reference/cli.md#nightjar-ui) calls it too, with `nightjar-settings/`, to find an open pull request that [changes Repo settings](articles/settings-page.md#change-repo-settings). The next save goes into that one, and `body` must hold its whole description, as the page rewrites the list in it. Without `openPulls`, each save opens a new pull request.

### Post the Review on the lines

Add `postReview(pull, review)`, and each issue of the last Review starts a Review thread on its line. Without it, the Review is one plain comment. The package exports the functions the built-in Code hosts use, so yours sorts and words the Review as they do:

1. Read the pull request's diff, and sort the issues with `placeIssues(issues, onDiff)`.
2. Resolve each open thread that `resolvedByLaterReview(comments, login)` holds for, without a reply. A thread a person started or replied in stays open.
3. Post one code review on the head commit, with `reviewText(review, apart, earlier)` as its top text. `earlier` is the link to the last review this method posted, if there is one.
4. Start one thread for each issue on the diff, with `threadText(issue)` as its first comment. Two issues on one line are two threads.
5. Post each of the `decisions` that `placeIssues` gave, with `decisionText(issue, reviewUrl)`. These are a person's issues with Choices and no line on the diff.
6. Give back `{ url }`, the link to the review.

Never approve or request changes, whatever the verdict. Never edit or dismiss an earlier review.

If your host can hold a thread with no file, start one with `threadText(issue)` for a Decision instead. Then pass `reviewText` your own pointer to it as a fourth argument.

### Let a person pick a Choice

Add `questions(pull, scope)` beside `postReview`, `feedback` and `reply`. A person can then answer a Review's issue with a letter. With [`openPulls`](#start-a-round-with-no-new-go) too, a round starts with no Go once every issue has a pick.

It lists each person's issue with Choices, in the Review's order: the threads on a line first, then the Decisions. By default it reads the last Review. With `'every'`, it reads every Review, oldest first. Each is a [`ChoiceQuestion`](articles/reference/package.md#choicequestion):

| Field | What to give |
| --- | --- |
| `id` | The id of the comment that asks it, spelled as in `feedback`. Keep it the same on every read. |
| `problem`, `choices` | What `readQuestion(body)` reads from that comment, or `readDecision(body)` for a Decision. |
| `pick` | The latest trusted feedback that picks one of its Choices. |
| `picks` | Every such pick, oldest first. Nightjar needs them all to tell a new comment from a pick. |
| `url` | Where a person replies in a browser. |
| `decision` | A Decision's number. |

`feedback` must set `pick` on those replies too. `pickedIn(reply, { id, choices })` does it for a thread, and `pickedInDecision(comment, decisionsAbove)` for a comment such as `2B`. `questionsWith(asked, feedback)` then puts the list together.

An issue with no pick holds the Go when a build leaves you [more than one move](articles/the-go.md#when-a-build-leaves-you-more-than-one-move). The page reads the picks through `openPulls`. Without `questions`, no Review issue holds the Go.

Add `answer(pull, question, body)`, and a person can pick from [`nightjar ui`](articles/reference/cli.md#nightjar-ui). Post the body as it is, with no footer, in the question's thread, or as a comment on the pull request for a Decision. The signed-in account must be the person's own ([ADR 0054](adr/0054-the-feature-page-posts-a-persons-pick-as-their-reply.md)).

### Show screenshots in the draft

Add `attachEvidence(folder, branch, files)`, and the draft shows a Workflow's `capture` screenshots as images. Without it, the draft names each file, which stays on the machine that built it.

Give one entry per file: `{ file, url }` when you attached it, and `{ file, why }` when you could not. Never throw, and never touch the Feature's branch, its index or its working tree.

If your host attaches files to a pull request, give `[]` while the branch has none open. Nightjar calls again once the draft is open. If you push the images to a branch, keep it out of `factory/`, where Nightjar looks for Features.

### Follow a merge

| Method | What it gives | What you get |
| --- | --- | --- |
| `pullState(pull)` | `{ merged, mergedAt, title, commits }`, whatever the pull request's state | Merged on the Board, and Autonomy, merges and spend in [Measures](articles/measures.md) |
| `mergedNightjarPulls(since)` | The pull requests on Nightjar's branches that merged at or after `since`, newest first, each with its whole body | The next run writes Merged on the Status note and takes the Signals off |
| `mergedPulls(branch)` | The merged pull requests of `branch`, newest first: `{ head, mergeCommit, url, mergedAt }` | [A new Go after a merge](articles/the-go.md#a-go-on-a-feature-whose-pull-request-merged) starts from the merged base, not the old commits |
| `releaseState(pull)` | `'in release'`, `'not yet'` or `'no release branch'` | The release cell of the Fleet's Sweep grid |

- One closed without merging is not merged. Leave it out of the lists, and leave out one from a fork.
- Give each commit's whole message. A commit is Nightjar's when it carries a `Factory-` trailer, as its author is the person.
- A run calls `mergedNightjarPulls` on every poll, so make it one list read, newest change first, that stops at `since`.
- The Board needs `openPulls` beside `pullState`. So does the Settings page, to say what is left to do [after a settings pull request merged](articles/settings-page.md#change-repo-settings).

For `releaseState`, the newest branch is the `release/` one whose name sorts last, with numbers read as numbers: `release/2.10` comes after `release/2.9`. A change is in release when its merge commit is on that branch. It also is when a commit there names it, as `git cherry-pick -x` does. Only read: never move a change there.

### Serve dependency bots

Add `botPulls(prefixes)` for a [`botPulls` Source](articles/dependency-bots.md), which is refused without it. It lists the open pull requests, draft or not, on this repo's own branches that start with one of `prefixes`, oldest first, each as a [`BotPull`](articles/reference/package.md#botpull).

- Leave out one from a fork, so that only someone with push access can start a build.
- Give `checks` as in [`nightjarDrafts`](#fix-failed-pull-checks). A failed check with no `job`, `step` or `logTail` counts as one that never started, and makes no Feature.
- Set `behind: true` when the base has commits the head lacks, and Nightjar waits until the branch is brought up to date. Leave it out when your host cannot tell.

### Read the host's checks and settings

- `commitChecks(commit)` says what your host's checks say of one commit: `'passed'`, `'failed'`, `'pending'` or `'none'`. One red check is `'failed'`, even while others run.

  The report of a red base then says whether the failure is only on your machine.
- `pushProtection()` says whether your host refuses a push that holds a secret: `'yes'`, `'no'` or `'unknown'`. [`nightjar doctor`](articles/reference/cli.md#nightjar-doctor) warns on `'no'`.

Both only read. Throw when the answer cannot be read, which Nightjar treats as not knowing.

### Mark each draft

Add `markPull(pull)`, which puts the Nightjar mark on the draft as a label or a tag, under the context's `mark`. A draft that has it already is no fault. Nightjar calls it for its own drafts only.
