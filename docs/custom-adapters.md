# Custom Adapter modules

Nightjar reads Tickets from a Tracker and opens pull requests on a Code host through an Adapter for each. GitHub is built in. A team on another Tracker or host writes its own Adapter as a module, names it in `factory.json`, and checks it with [`nightjar contract`](articles/reference/cli.md#nightjar-contract) before trusting it with a build. The words are defined in [GLOSSARY.md](../GLOSSARY.md); the two Adapters are separate on purpose ([ADR 0001](adr/0001-tracker-and-code-host-are-separate-adapters.md)), so you can write one and keep GitHub for the other.

## Name the module

```json
{
	"tracker": { "type": "module", "path": "./tools/my-tracker.js", "options": { "project": "web" } },
	"codeHost": { "type": "github" },
	"check": "make check",
	"allowedCommands": ["make check"]
}
```

[`codeHost`](articles/reference/factory-json.md#codehost) takes the same `{ "type": "module", "path": ... }`. The path is resolved from the repo's root. `options` is optional and is handed to the module as written, for its own settings; keep secrets out of it and read them from the environment.

Nightjar loads the module when it starts and refuses to go on if the module cannot be loaded, if it lacks the export below, or if what it builds lacks a method of the interface. The message names the field and what is missing.

## Write the module

A Tracker module exports `createTracker`, a Code host module exports `createCodeHost`; one module may export both. Each is called once with a context and returns the Adapter, or a promise of it.

| Context field | What it is                                                                                    |
| ------------- | --------------------------------------------------------------------------------------------- |
| `root`        | The repo's root.                                                                              |
| `options`     | `options` from `factory.json`, or `{}`.                                                       |
| `signals`     | The name each Signal has on your Tracker (`go`, `ready`, `working`, `needsInfo`, `human`).    |
| `mark`        | The name of the Nightjar mark, from `factory.json`'s [`mark`](articles/reference/factory-json.md#mark) (`nightjar` when left out).       |
| `trusted`     | [`trusted`](articles/reference/factory-json.md#trusted) from `factory.json`. Left out, your Tracker's own default applies.                 |

The interfaces are `Tracker` and `CodeHost`, exported as types from `@nonameolsson/nightjar` (`dist/tracker.d.ts` and `dist/code-host.d.ts` hold each method's meaning). A minimal Tracker module, to be filled in with calls to your system:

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
		// the signed-in person
		me: todo('me'),
		// the open Features assigned to a person that carry the Go, oldest first
		assignedFeatures: todo('assignedFeatures'),
		feature: todo('feature'),
		// { assignees, signals } of a Feature, which `nightjar <id>` reads before it claims one
		standing: todo('standing'),
		// the Feature's Tickets in its own child order, each with its blockers
		tickets: todo('tickets'),
		// oldest first; `trusted` says whether the Coding agent may read the comment
		comments: todo('comments'),
		// show a Signal as a label, a tag, whatever your Tracker has; never as a state
		addSignal: todo('addSignal'),
		// a Signal the item does not carry is no fault
		removeSignal: todo('removeSignal'),
		// posts a new comment, which notifies people. It may resolve with the web address of the
		// comment it made (or of the item it made it on) as a string: the Status note links a
		// handed-back Ticket to it. Resolve with nothing and the link is left out.
		comment: todo('comment'),
		// the text the Code host puts in a pull request to link a Ticket
		reference: (id) => ({ id, text: `#${id}` })
	};
}
```

To let [`nightjar create`](articles/reference/cli.md#nightjar-create) make Features on your Tracker ([ticket-contract.md](ticket-contract.md)), give it the three methods of the optional `FeatureWriter` interface too. A Tracker with none of them builds as before; one with some and not all is refused at start.

```js
		// a Feature that carries no Signal and is assigned to no one; resolves to its id
		createFeature: todo('createFeature'),
		// a Ticket made the Feature's last child, carrying no Signal; resolves to its id
		createTicket: todo('createTicket'),
		// links the first id as blocked by the second, so tickets() reads the blocker back
		block: todo('block'),
```

To let [`nightjar sweep`](articles/reference/cli.md#nightjar-sweep) make a Sweep's Features on your Tracker ([One change for many repos](articles/many-repos.md#one-change-for-many-repos-a-sweep)), give it the three methods of the optional `SweepMaker` interface as well, on top of `FeatureWriter`. A Tracker without them builds as before, and [`nightjar sweep`](articles/reference/cli.md#nightjar-sweep) refuses with the reason; the Fleet in [`nightjar ui`](articles/reference/cli.md#nightjar-ui) draws no Sweep grid. `sweepMakerContract`, exported beside the other suites, checks them: in its worlds a Sweep is an item with a `**Repos:**` line and a Feature under it one with a `**Repo:**` line naming `r`, the repo your harness's Tracker reads, so a Tracker that tells a Sweep by more, such as its type, gives the world's Sweeps that type. The built-in GitHub Tracker meets it, and the Feature `createFeatureUnder` makes there is opened in the repo its `**Repo:**` line names.

```js
		// the item `id` as a Sweep: its title and body, its Tickets in Build order (each as tickets() gives it, with its blockers) and the Features already under it
		// ({ id, title, body, tickets, features: [{ id, title, body }] }); or a string saying why it is no Sweep, such as that it is not one level above the Feature's type
		sweep: todo('sweep'),
		// a Feature made a child of the Sweep, carrying no Signal and assigned to no one, as createFeature makes one; resolves to its id
		createFeatureUnder: todo('createFeatureUnder'),
		// the open Sweeps, oldest first: the open items one level above the Feature's type that carry a **Repos:** line; resolves to their ids
		sweeps: todo('sweeps'),
```

To let Waiting on you in the live views list Features, give the Tracker one more optional method. A Tracker without it builds as before, and Waiting on you says the Tracker cannot list Features.

```js
		// the open Features assigned to a person that carry the needs info or needs a person Signal,
		// oldest first, each with `signal: 'needsInfo'` or `'human'` (needsInfo when it carries both);
		// read the Signal names from `signals`, never a tracker state
		waitingOn: todo('waitingOn'),
```

To let a Source's Features be found again on your Tracker, give it one more optional method. Without it, [`nightjar doctor`](articles/reference/cli.md#nightjar-doctor) still reads the Sources, but intake cannot tell what a Source made before.

```js
		// the Features, open or closed, whose body holds the marker `<!-- nightjar:source=NAME key=KEY -->`
		// of the Source `NAME`, oldest first, each as `{ id, key, open, at }` with `at` an ISO date;
		// search for the text `nightjar:source=NAME`, then read the first marker of each body yourself,
		// as a search may match more than that
		featuresFrom: todo('featuresFrom'),
```

Have `standing` say `closed: true` for an item closed on your Tracker: the Case file of [`nightjar diagnose`](articles/reference/cli.md#nightjar-diagnose) says so first. Without it the Case file says nothing of it.

To let a Tracker build a lone issue (an issue with no sub-issues, open or closed, and no parent) as a Feature of one Ticket, set `loneIssues: true` on it. Then `assignedFeatures` and `feature` list such an issue with `lone: true`; `tickets` returns the issue itself as its one Ticket, ready whether or not it carries the ready Signal; and `standing` gives `parent` for an item with no Tickets of its own that is a Ticket of another. Without `loneIssues` the Tracker lists no such issue and builds nothing for one: say it only when the Tracker can tell whether an issue has sub-issues.

To let a Source with `"go": true` give its Features the Go ([ADR 0003](adr/0003-a-source-may-give-a-standing-go.md)), give the Tracker two more optional methods. Without `assign`, intake and [`nightjar doctor`](articles/reference/cli.md#nightjar-doctor) refuse such a Source and name the method. Without `trusts`, they take the owner only from `factory.json`'s [`trusted`](articles/reference/factory-json.md#trusted) list.

```js
		// assigns the Feature to `person`, so that with the Go it is among assignedFeatures(person)
		assign: todo('assign'),
		// whether `person` is trusted: on `trusted` when it is set, else by your Tracker's own default
		// (as write access is on GitHub); a person your Tracker does not know is not trusted
		trusts: todo('trusts'),
```

To let [`nightjar ui`](articles/reference/cli.md#nightjar-ui) show a person's Shelf, the open Features assigned to them that carry no Signal, a stray ready counting as none (`featureSignals` in `src/signals.ts`) ([ADR 0009](adr/0009-the-page-reads-the-tracker.md)), give the Tracker one more optional method. A Tracker without it builds as before, and the page says the Tracker cannot list the Shelf.

```js
		// the open Features assigned to `person` that carry no Signal, a stray ready counting as none (read the names from
		// `signals`), most recently updated first, at most `max` of them (the page asks for 50), as
		// { features: [{ id, title, body, hasTickets, updated }], total }: `hasTickets` says whether
		// the Feature has Tickets, open or closed; `updated` is when it last changed, as an ISO time;
		// `total` counts every Feature on the Shelf, those past `max` too. A Ticket of a Feature is
		// no Feature here, even when it is assigned to the person. With `loneIssues`, give `lone: true`
		// as `assignedFeatures` does.
		shelf: todo('shelf'),
```

Its suite tells which Feature changed last by adding a Signal and taking it off again, one Feature after another, so `updated` must move on with every change to an item, its Signals included.

To let Nightjar keep one Status note on each Feature ([ADR 0012](adr/0012-one-status-note-per-feature-edited-in-place.md)), the comment it rewrites as the build goes on, give the Tracker one more optional method. A Tracker without it builds as before: it gets no note, and the comments that tell a person they are needed stay as they were.

```js
		// writes the Feature's Status note: `body` opens with the hidden marker
		// `<!-- nightjar:status -->` (STATUS_MARKER, exported from @nonameolsson/nightjar) and ends
		// with the footer. The first call comments as the signed-in person; each later one edits that
		// same comment in place, so it keeps its place and when it was made, and notifies no one. Find
		// the note as the first comment by the signed-in person whose body opens with the marker
		// (statusNoteOf does this over `comments`); never touch a comment anyone else wrote, even one
		// that opens with the marker. Keep the body as it is, as `comment` does.
		statusNote: todo('statusNote'),
```

A Tracker that acts as a login other than its person, as GitHub's does through a [Nightjar App](articles/nightjar-app.md), names that person as its `owner` field. Nightjar then reads the owner's own note, marker and footer both, as the Feature's until it has written one as `me`, and carries its Earlier runs into that new note. `statusNote` still edits only `me`'s note. A Tracker whose `me` is its person leaves `owner` out.

To let Nightjar close a Feature it made as done, such as the one that reports a red base ([ADR 0029](adr/0029-a-check-red-only-on-the-base-passes-and-the-base-is-run-to-tell.md)), give the Tracker one more optional method. A Tracker without it builds as before, and a Feature Nightjar would have closed stays open: Nightjar rewrites it to say what changed, and a person closes it.

```js
		// closes the Feature as done, not as ruled out: the way a person closes an item that is
		// finished. GitHub closes the issue as completed; Azure DevOps moves the work item to the
		// state of its type that its process files under Completed. Never "not planned" or
		// Removed, which say the work was dropped. Change nothing else on the item and nothing on
		// its Tickets. Closing one that is already closed is no fault and leaves it as it is, so a
		// Feature a person ruled out stays ruled out. Once closed it is no longer among the open
		// Features `assignedFeatures`, `waitingOn` and `shelf` list. Throw when the Tracker
		// refuses, so the caller can say the Feature is still open.
		closeFeature: todo('closeFeature'),
```

Nightjar calls it only on a Feature it made itself, found by its marker. It is the one place Nightjar sets a Tracker state, and only to the completed one ([ADR 0002](adr/0002-signals-are-labels-or-tags-never-states.md)).

To let Nightjar keep the report of a red base up to date, give the Tracker one more optional method. A Tracker without it leaves the report with the text it was made with, so it can go stale; Nightjar then says so in the run's output.

```js
		// rewrites the title and body of a Feature Nightjar made, in place: the body is Markdown, as
		// `createFeature` takes it. Change nothing else on the item (no Signal, assignee, state or
		// Ticket), and nothing on any other item. Throw when the Tracker refuses.
		rewriteFeature: todo('rewriteFeature'),
```

The report is found again by `featuresFrom('base-red')`, so a Tracker that reports the report needs `createFeature` and `featuresFrom` too.

To let a client of the run state check that the run builds for the person it shows ([ADR 0015](adr/0015-a-client-reads-run-state-through-the-exported-reader.md)), give the Tracker one more optional method. A Tracker without it builds as before: the run records the name `me` gives, with an id of `null`, and a client compares by name.

```js
		// the signed-in account, as { name, id }: `name` is the one `me` gives, and `id` is your
		// Tracker's own id for the person as a string, or null when it has none
		account: todo('account'),
```

To show the Nightjar mark on each Feature a build takes (the label or tag a person filters on to find what Nightjar built, named by the `mark` context field), give the Tracker one more optional method. A Tracker without it builds as before and never marks. The mark is no Signal: Nightjar never reads it and never takes it off, so there is no method for either.

```js
		// puts the mark, under the name `mark` gave when the Tracker was built, on the Feature `id`, as a
		// label, a tag, whatever your Tracker has. Nightjar calls it each time a build takes the Feature,
		// so adding a mark the item already has is no fault. Throw when the Tracker refuses: Nightjar
		// writes the refusal to the Feature's Logbook and the build goes on.
		addMark: todo('addMark'),
```

To show where Nightjar is with each Feature in your Tracker's own status, for a repo that turns `factory.json`'s [`issueStatus`](articles/configure.md#issuestatus-show-the-standing-on-the-issue) on, give the Tracker one more optional method. A Tracker without it builds as before and writes no status, whatever [`issueStatus`](articles/reference/factory-json.md#issuestatus) says. The status is a mirror for people: Nightjar never reads it, so there is no method to read it ([ADR 0043](adr/0043-a-repo-may-mirror-the-standing-to-a-status.md)).

```js
		// writes the Feature's Standing to the item's own status, mapped to your Tracker's names:
		// `standing` is 'queue' (given the Go, or paused with the Go back on), 'building',
		// 'waiting' (needs info, needs a person, or stopped) or 'pull' (its draft pull request
		// open). GitHub writes Todo, In progress, In progress and In review. Never write a status
		// that closes the item: closing stays with the merge. Nightjar calls it only when the
		// Standing changes, never on a timer. Throw when the Tracker refuses: Nightjar says so,
		// writes the refusal to the Feature's Logbook and the build goes on.
		mirrorStanding: todo('mirrorStanding'),
```

To let an Exploration read the issues its subject refers to (the agent has no network, so Nightjar reads them), give the Tracker one more optional method. A Tracker without it still explores, with no referenced issues in the prompt.

```js
		// up to `max` items that the body or a comment of `id` refers to, as
		// [{ id, title, body, comments }] (`comments` as `comments` gives them, trusted or not): in
		// the order they are first referred to (the body, then the comments oldest first), each once,
		// never `id` itself, open or closed. One level deep: do not follow what those items refer to.
		// Spell a reference as `reference(id).text` does. An item you cannot read is skipped, and
		// does not count toward `max`; the next reference is read in its place.
		referenced: todo('referenced'),
```

Its suite writes references into a world by `reference(id).text`, so it makes each world twice, once to learn the ids: a harness must give an item the same id each time it makes the same world. The built-in Trackers also read what your Tracker links items by (Azure DevOps: the links of a work item, but not its children), ahead of the references in the texts; the suite does not ask for that.

To let [`--watch`](articles/reference/cli.md#nightjar-build) run Explorations and [`nightjar doctor`](articles/reference/cli.md#nightjar-doctor) list them, give the Tracker one more optional method. A Tracker without it is said by `doctor` to have no explore support (`explore: not supported`), and [`--watch`](articles/reference/cli.md#nightjar-build) goes on with Features there.

```js
		// the open items assigned to `person` that carry the explore Signal and not the working
		// Signal, oldest first, as [{ id, title, createdAt }] (`createdAt` as an ISO date, when your
		// Tracker made the item). Any item will do, a Feature or not, a Ticket too; a pull request
		// is no item to explore.
		explorations: todo('explorations'),
```

To let [`nightjar doctor`](articles/reference/cli.md#nightjar-doctor) and Today's Your move in [`nightjar ui`](articles/reference/cli.md#nightjar-ui) say why an item that carries the Go is not built, give the Tracker one more optional method. `assignedFeatures` lists only the Features assigned to one person, so a Go on a Ticket, or on a Feature assigned to nobody or to someone else, never shows there. A Tracker without this method still loads: `doctor` and Today say they cannot list the items that carry the Go and are not assigned to the person, and name only what they can see.

```js
		// the open items that carry the Go, whoever they are assigned to, oldest first, as
		// [{ id, title, body, kind, feature?, assignees }]: `kind` is 'feature' (it has Tickets, or is
		// of the type that plays the Feature, or is a Sweep), 'ticket' (it belongs to a Feature, whose id is
		// `feature`) or 'lone' (an issue with no Tickets and no parent, if your Tracker has them);
		// a run moves a Ticket's Go to `feature`, so leave it out when the parent is no Feature,
		// or is one your Tracker does not reach, or there is no parent;
		// `assignees` are the logins it is assigned to, empty for none. A pull request is no item;
		// give any other item nothing builds as a 'ticket' with no `feature`, so `doctor` names it.
		carryingGo: todo('carryingGo'),
```

A Go on a Ticket means its Feature, and a run moves it there when a trusted person gave it ([A Go on a Ticket](articles/the-go.md#a-go-on-a-ticket)). To say who that was, give the Tracker one more optional method, next to `trusts`, which says whether that person is trusted. A Tracker without it still loads, and a run moves no Go from a Ticket: `doctor` names each one with the reason.

```js
		// the login that last put the Go on the item `id`, as a string, by the name `trusts` takes;
		// null when your Tracker keeps no record of who did (an item made with the Go on, say)
		goGivenBy: todo('goGivenBy'),
```

To let [`nightjar doctor FEATURE`](articles/reference/cli.md#nightjar-doctor), and a build's comment, Status note and draft pull request, name the **Blocking Feature** of a Ticket that waits on another Feature (that Feature, its pull request and where it stands, rather than only the blocking item), give the Tracker one more optional method. A Tracker without it builds as before, bar one thing: a Feature whose every open Ticket waits outside it is still handed back before any Session. `doctor` and the build then name only the blocking item.

```js
		// the Feature that owns the item `id`, as { id, title, body }, read now: the item itself
		// when it is a Feature (it has Tickets, or is of the type that plays the Feature), else its
		// parent (GitHub: the sub-issue parent; Azure DevOps: the Hierarchy-Reverse link); null for
		// an item with neither, such as a lone issue or a Ticket with no parent
		featureOf: todo('featureOf'),
```

To let [`nightjar ui`](articles/reference/cli.md#nightjar-ui) read many Features in a few calls, give the Tracker one more optional method. Each minute the page reads the Status notes of the Features that wait on you, what the Tracker shows of Features a run left, the Tickets of the Features it shows, and the Features their Tickets' blockers belong to. A Tracker without it builds as before, and the page reads those one Feature at a time.

```js
		// each of `ids` read now, as a Map from its id to { feature, standing, comments, tickets }:
		// `feature` and `standing` as `feature(id)` and `standing(id)` give them, `comments` as
		// `comments(id)` gives them when `ask.comments` is true, and `tickets` as `tickets(id)`
		// gives them, each as { id, title, open, blockedBy }, when `ask.tickets` is true, and
		// `featureOf` as the id of the Feature `featureOf(id)` gives, or null, when `ask.featureOf`
		// is true. Leave out an item you cannot read; reject only when you can read none.
		readMany: todo('readMany'),
```

A Code host module is the same, exporting `createCodeHost` and returning `push`, `openPull`, `createDraft`, `editBody`, `placeReferences` and `comment`.

To let Nightjar fix the failed Pull checks of its own draft pull requests ([`pullChecks.enabled`](articles/reference/factory-json.md#pullchecksenabled) in `factory.json`), give the Code host one more optional method. A Code host without it builds as before, and gets no Pull-check pass.

A Pull-check fix reads each failed check's `logTail`, cut from the middle to the report's budget. When a check also gives its whole `log`, Nightjar saves it to a file of its own in the Feature's worktree (`.factory/check/pull/<n>.log`, a folder no commit holds), names the file in that check's section of the report, and, where the report cut the log, offers the Session the check reader Helper for that file ([Helpers](articles/workflows.md#helpers-a-sessions-own-help)). A Code host that gives only `logTail` works as before: no file, no offer.

```js
		// the open draft pull requests whose head branch starts with factory/ (or one of the
		// optional `branchPrefixes` the Code host lists), oldest first, each as
		// { pull: { id, url }, branch, headCommit, body,
		//   checks: { pending, failed: [{ check, job, step, logTail, log? }] }, personEngaged,
		//   openedAt, checkCount, commits: [{ message, at }] }:
		// `pending` while any check on the head commit runs, `failed` every check that finished red,
		// `personEngaged` once any account but the signed-in one reviewed or commented on it.
		// `logTail` is the end of the failed job's log (its last 2,000 lines is plenty), and `log`,
		// which you may give beside it, the whole of that log, both without each line's time. Give
		// `log` only where your host let you read the log: a check whose log expired or may not be
		// read, or that has only a description, gives `logTail` alone and no `log`.
		// Leave out pull requests marked ready for review, closed or merged, except one whose body
		// holds the hidden mark `<!-- nightjar-published -->`, which Nightjar writes when it
		// publishes a pull request itself, so that its Pull-check pass keeps to it.
		// `openedAt` is when the pull request opened (ISO time), `checkCount` how many Pull checks the
		// head commit has, finished or not (0 while your host has registered none), and `commits` those
		// on the branch that its base lacks, oldest first, each with its whole message, listed only
		// when called with { commits: true }. Publish reads these three, and asks for the commits; a
		// Code host that leaves them out never has its drafts published.
		// You may give `author` too, the login that opened the pull request: with `requestReview`
		// (below), Publish asks no review of a draft the Tracker's `owner` opened, which your host
		// would refuse. Without it, Publish asks of every draft it publishes.
		nightjarDrafts: todo('nightjarDrafts'),
```

For the Conflict fix, give the Code host one more optional method beside `nightjarDrafts`, which says whether one pull request conflicts; its answer is what a draft's `conflicts` in `nightjarDrafts` holds. A Code host without it builds as before, and [`nightjar doctor`](articles/reference/cli.md#nightjar-doctor) warns when [`conflicts.enabled`](articles/reference/factory-json.md#conflictsenabled) is on.

```js
		// 'yes' when the pull request conflicts with its base branch, 'no' when it merges cleanly,
		// 'unknown' while your host has not worked it out (GitHub's `mergeable` is null then;
		// Azure Repos' `mergeStatus` is anything but `conflicts` or `succeeded`)
		conflicts: todo('conflicts'),
```

The draft pull request's body never says whether it conflicts: your Code host's own page shows that, and stays current once a person merges the base ([ADR 0049](adr/0049-the-pull-request-body-records-the-build-and-never-says-the-features-state.md)). When `factory.json` sets [`conflicts.enabled`](articles/reference/factory-json.md#conflictsenabled) and the Code host also has `nightjarDrafts`, [`--watch`](articles/reference/cli.md#nightjar-build) runs a Conflict fix on a draft whose listing says `conflicts: 'yes'` and that no person has engaged with: Nightjar merges the base into the Feature's branch (the base branch the draft opens against, even when the Feature's `**Base:**` line names another branch to build on), never a rebase, and a Session resolves the conflicts ([ADR 0011](adr/0011-nightjar-merges-the-base-into-its-own-conflicting-draft.md)). Each fix adds a `### Conflict fix N` block under a `## Conflicts` heading in the body. Without [`conflicts.enabled`](articles/reference/factory-json.md#conflictsenabled), Nightjar leaves the conflict to a person.

To let Nightjar answer feedback on a draft pull request, give the Code host two more optional methods. A Code host without them builds as before and gets no Feedback rounds; one with only one of them is refused at start.

```js
		// every piece of Feedback on the pull request, all pages of each list, in any order
		feedback: todo('feedback'),
		// answers one piece by its id; the body always ends with the footer
		reply: todo('reply'),
```

`feedback(pull)` resolves to a list of `Feedback`, a type exported from `@nonameolsson/nightjar`:

| Field      | What it is                                                                                                                                         |
| ---------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`       | The kind, a colon and your host's own id: `comment:123`, `review:45` or `check:678`. The prefix keeps ids from different lists of the host apart. |
| `kind`     | `comment`, `review` or `check`.                                                                                                                    |
| `author`   | The person, or for a check the app that ran it.                                                                                                    |
| `body`     | The text. A check's is its name, then the last 4 KB of its output.                                                                                 |
| `at`       | When it was said.                                                                                                                                  |
| `trusted`  | Whether its author is trusted, by the rule below. Only trusted feedback reaches the Coding agent.                                                  |
| `path`     | A line comment's file.                                                                                                                             |
| `line`     | A line comment's line, left out when the line is no longer on the head commit.                                                                     |
| `outdated` | `true` on a line comment whose line is gone from the head commit. It comes with `path` and no `line`.                                              |

What `feedback` returns: line comments, comments in the pull request's conversation, reviews that have a body (an approval with no body is not feedback, one with a body is), and checks on the head commit whose conclusion is `failure` or `timed_out`. A check that passed, was skipped or was neutral is not feedback.

**Leave out a resolved Review thread.** A line comment in a Review thread that is resolved on your host is not feedback: neither the comment that starts the thread nor any reply in it, whoever wrote it, and whoever resolved the thread. A thread Nightjar resolved itself (a later Review resolves the earlier Review's threads that no person replied in) counts as resolved too, as most hosts do not say who resolved a thread. The exception is a trusted reply that picks a Choice (it carries a `pick`), which stays feedback, as people are told to reply with the letter or resolve the thread, and may do both. A thread a person reopens counts again. Comments in the conversation, reviews and checks have no thread to resolve, so this does not touch them. If your host cannot say whether a thread is resolved, fail the read as any failed read of the comments does; never treat every thread as open or as resolved.

**Nightjar's own words are never feedback.** Every comment and reply Nightjar posts ends with its footer (`footer(article)`, exported from `@nonameolsson/nightjar`: a blank line, `---`, then `_Built by [Nightjar](<docs site>/<article>/)._`; a comment written before the link says `_Built by Nightjar._`, and still counts). Nightjar posts as the person signed in, often the same login as the reviewer, so the author cannot tell its words from theirs. Leave out every comment and review that ends with the footer, whoever its author. Your own `reply` must end its body with the footer too, or Nightjar would read its answers as new feedback.

Trust follows the Tracker's rule: the logins of [`trusted`](articles/reference/factory-json.md#trusted) in `factory.json` when it is set, else your host's own default (write access on GitHub). A check's author is the app that ran it; the GitHub Code host trusts GitHub Actions, and the apps named in [`codeHost.trustedChecks`](articles/reference/factory-json.md#codehosttrustedchecks).

`reply(pull, feedbackId, body)` answers a line comment in its thread. Anything else it answers as a comment on the pull request's conversation, which quotes the start of what it answers so the reader can tell which piece it is for. It fails when the host has no such feedback.

A Code host's branches start with `factory/`. When `factory.json` sets [`branchPrefix`](articles/reference/factory-json.md#branchprefix), a module that should find its drafts under it gives the Code host an optional `branchPrefixes` property, such as `['nightjar/', 'factory/']`: `nightjarDrafts` lists the drafts under any of them, and Nightjar calls `openPulls` once for each. Without it, Nightjar looks under `factory/` alone.

To let a trusted request for changes start a Feedback round under [`--watch`](articles/reference/cli.md#nightjar-build) with no Go, give a Code host that has `feedback` and `reply` one more optional method. Without it, only a new Go starts a round.

```js
		// the open pull requests, draft or not, from this repo's own branches that start with
		// `prefix` (Nightjar asks for factory/), oldest first, each as
		// { pull: { id, url }, branch, body,
		//   commits: [{ message, at }],
		//   changesRequested: [{ id, author, at, trusted }] }:
		// `commits` are those on the branch that its base lacks, oldest first, each with its whole
		// message (trailers too) and when it was made; `changesRequested` is every review that
		// requested changes, oldest first, its id spelled `review:` and your host's own id, and
		// `trusted` by the same rule as feedback. Leave out pull requests closed or merged.
		openPulls: todo('openPulls'),
```

Nightjar compares the times: a trusted request later than the last commit with a `Factory-Feedback` trailer starts a round. A commit's time and a review's must be on one clock, so that a request made before a commit is earlier than it and one made after its push is later.

A Code host that also has `questions(pull)` (each person's issue with Choices of the last Review, with its latest trusted pick as `pick` and every trusted pick, oldest first, as `picks`) starts a round on picks too: once every issue it returns has a pick, and one pick no round answered has an `at` later than the last commit with a `Factory-Feedback` trailer, the Queue takes the Feature with no Go, and the round's `Factory-Feedback-Asked` trailer names the last pick's id. Once a round's trailer names a pick on an issue, a later reply in its place is new Feedback, not a pick, even when it starts with a letter: Nightjar tells this from the trailers and `picks`, so return every pick, not only the latest. A Code host that gives no `picks` is read by its `pick` alone. Without `questions`, only a request for changes starts a round. Give each question its `url`, where a person replies in a browser (its thread, or the Decision comment that asks it), and, for a Decision, its `decision` number: the Logbook page links each person's issue there and says what to write. Both are optional; without them the page links the pull request. Add `answer(pull, question, body)` too, and [`nightjar ui`](articles/reference/cli.md#nightjar-ui) can post a person's pick from the Feature page (docs/adr/0054): post `body` exactly as given, with no footer, as the signed-in account, in the Review thread of the question `questions` names by `question`, or, for a Decision, as a comment on the pull request. The signed-in account must be the person's own, since that is whose pick it is. Without `answer`, the page only links where to reply.

`questions(pull)` also decides when a hand-back with [more than one step](articles/the-go.md#when-a-build-leaves-you-more-than-one-move) takes the Go again. An issue it gives an `id` for holds the Go until it has a `pick`:

- [`nightjar ui`](articles/reference/cli.md#nightjar-ui) reads the picks with your `openPulls`, about once a minute, and frees its greyed-out Give the Go once each such issue has one.
- A build reads them when it takes the Go, and hands back a Go given before the picks ([A Go while a step is still open](articles/the-go.md#a-go-while-a-step-is-still-open)).

So keep a question's `id` the same on every read. Without `questions`, no Review issue holds the Go, on the page or in a build: a Go given before the person's reply starts a build. A Tripwire still holds it. Without `openPulls`, the page sees only the picks it sent itself.

To let Nightjar publish its own draft pull request (`publish: true` in `factory.json`, [ADR 0006](adr/0006-nightjar-may-publish-its-own-pull-request.md)), give a Code host that has `nightjarDrafts` one more optional method. Without it, or without `nightjarDrafts`, every pull request stays a draft and [`nightjar doctor`](articles/reference/cli.md#nightjar-doctor) warns.

```js
		// takes the draft pull request out of draft, as a person marking it ready for review does;
		// one already out of draft stays so, without failing. Never merge, approve or close it, and
		// never turn a pull request back into a draft.
		publish: todo('publish'),
```

Nightjar decides when to publish; `publish` only does it. It reads whether the Feature was complete and the last Review approved from a hidden mark in the body Nightjar wrote, so your Code host stores nothing more. Under [`--watch`](articles/reference/cli.md#nightjar-build) it publishes the oldest draft from `nightjarDrafts` that was complete, whose last Review approved, whose Pull checks finished green (a head commit with none counts as green 10 minutes after the pull request opened) and that no person engaged with, then writes its mark into the body with `editBody`.

Ids are strings, spelled as your Tracker spells them (`42`, `PROJ-123`); Nightjar reads no meaning into them. It names a branch after the Feature id, with any character a git branch name cannot hold turned into a dash.

To serve a `botPulls` Source (red dependency-bot pull requests; see [Red dependency-bot pull requests](articles/dependency-bots.md)), give the Code host one more optional method. Without it, [`nightjar intake`](articles/reference/cli.md#nightjar-intake) refuses to start that Source and [`nightjar doctor`](articles/reference/cli.md#nightjar-doctor) says why.

```js
		// The open pull requests, draft or not, of this repo's own branches that start with any of
		// `prefixes`, oldest first: [{ pull: { id, url }, title, branch, headCommit, checks, behind }],
		// with `checks` the Pull checks on the head commit in the shape nightjarDrafts gives them, and
		// `behind` true when the base branch holds commits the head lacks. Leave out a pull request
		// from a fork, so only someone with push access can start a build.
		botPulls: todo('botPulls'),
```

Intake decides what is red; `botPulls` only lists. Give a failed check that ran its `job`, `step` or `logTail`: a failed check with none of them counts as one that never started, and makes nothing. A red pull request with `behind: true` makes nothing either, until its branch is brought up to date. Leave `behind` out when your host cannot tell: the pull request then counts as up to date, as it did before `behind`.

To give [`nightjar ui`](articles/reference/cli.md#nightjar-ui)'s Measures tab its Autonomy, its merges and its spend per merged pull request, give the Code host one more optional method. Without it the tab shows the other measures and says this Code host cannot say which pull requests merged. Fill `mergedAt` too, and the tab's Time to merge figure says how long a draft waited for its merge.

```js
		// Whether the pull request was merged, and its commits, read now whatever its state:
		// { merged, commits: [{ message, at }] }, oldest first, each with its whole message, trailers
		// too. A pull request still open, or closed without merging, is not merged.
		pullState: todo('pullState'),
```

Nightjar commits under the person's own git identity, so an author's name cannot tell its commits from a person's: a commit is Nightjar's when its message carries a `Factory-` trailer. Autonomy is the share of merged pull requests whose commits all do. The contract suite for `pullState` has a person merge a pull request, so the harness's `drafts` world needs `merge(pull)` ([Test the module](#test-the-module)).

`pullState` also feeds the Board: with `openPulls`, it is how [`nightjar ui`](articles/reference/cli.md#nightjar-ui) knows a pull request merged, so its Feature stands in Merged for 7 days. Add `mergedAt`, an ISO time, to the answer of a merged pull request to date the merge; without it the page dates a merge by the read that found it. Without `openPulls` or `pullState` the Board knows a pull request only from a Logbook, shows it in Pull request with its state unknown, and says Merged is not available from this Code host.

When a person squash-merges a draft and gives the Feature the Go again, the next build goes on from the same branch. Give the Code host one more optional method, and the build first takes in the base that holds the merged pull request, so the new draft holds only the new work (ADR 0017). When the branch cannot take that base in, the Go is handed back before any Session, and the comment links the merged pull request from `url` and dates it from `mergedAt` (see [The Go](articles/the-go.md#a-go-on-a-feature-whose-pull-request-merged)). Without the method the build goes on from the old commits.

A run also reads this method to see that a person merged the pull request while it built, and then opens no second draft ([When you merge the pull request](articles/the-go.md#when-you-merge-the-pull-request)). Without it the run asks `pullState` about the pull request that was open when it began. With neither method the run cannot see the merge.

```js
		// The merged pull requests whose head is `branch`, newest first:
		// [{ head, mergeCommit, url?, mergedAt? }], the commit the branch was at when it merged,
		// the commit the merge made on the base, and optionally its web address and merge time
		// (ISO). A pull request closed without merging is left out.
		mergedPulls: todo('mergedPulls'),
```

When a person merges a Feature's pull request, the next run writes Merged on the Feature's Status note and takes needs info, needs a person, working and the Go off it (ADR 0048). Give the Code host one more optional method for it. Without it, a merged Feature's Status note and Signals stay as the last run left them.

```js
		// The pull requests of this repo's own branches under the branch prefixes (this.branchPrefixes,
		// `factory/` by default) that merged at or after `since`, an ISO time, newest first:
		// [{ pull: { id, url }, branch, body, mergedAt }], `body` whole (its nightjar-feature marker
		// names the Feature) and `mergedAt` an ISO time. Leave out one closed without merging, and one
		// from a fork. Read it from the Code host's list of closed pull requests, most recently changed
		// first, stopping at `since`: a run calls it on every poll, so it should cost one list read,
		// not one read per pull request. Read-only.
		mergedNightjarPulls: todo('mergedNightjarPulls'),
```

GitHub reads its closed pull requests sorted by when they last changed, a page at a time until a page changed before `since`; Azure Repos asks for the completed pull requests closed since then (`searchCriteria.queryTimeRangeType=closed`) and reads each of Nightjar's again for its whole description, which the list cuts short. The contract suite for `mergedNightjarPulls` has a person merge and close pull requests, so the harness's `drafts` world needs `merge(pull)` ([Test the module](#test-the-module)).

To fill the release cell of the Fleet's Sweep grid, give the Code host one more optional method. Without it the cell stays blank.

```js
		// Whether the merged pull request's commits are on the repo's newest release/ branch, read now:
		// 'in release', 'not yet', or 'no release branch' when the repo has none. Read-only: it never
		// cherry-picks a change into a release branch.
		releaseState: todo('releaseState'),
```

A merged pull request's change is in release when its merge commit is on the branch (a merge, or a branch cut after it), or when a commit on the branch's newest page names the merge commit, as `git cherry-pick -x` writes it: `(cherry picked from commit <id>)`. A pull request not merged is `'not yet'`. The newest branch is the one whose name sorts last with its numbers read as numbers (`release/2.10` after `release/2.9`). Azure Repos answers from the `diffs/commits` call and the branch's last 500 commits. GitHub lists the branches by `git/matching-refs/heads/release/`, reads the pull request's `merge_commit_sha` once it has merged, asks the compare API whether the branch is ahead of or identical to that commit, and else reads the branch's newest hundred commits (`commits?sha=<branch>`, whose messages come whole) for the commit id. The contract suite for `releaseState` runs when the harness gives `release`, a `ReleaseWorld` ([Test the module](#test-the-module)).

To tell whether the Code host's own checks pass on one commit, give the Code host one more optional method. The report of a red base (ADR 0029) uses it: when a Base run finds the check red on the base commit, the report says whether the Code host's checks pass on that same commit, which tells a failure only this machine has (an OS limit, a tool version) from a red base. Without it the report says only that the base is red here, and claims nothing about the Code host's checks.

```js
		// What the Code host's own checks say of `commit`, read now, whatever pull request it is on:
		//   'passed'  every check finished green, skipped or neutral
		//   'failed'  a check finished red, even while others still run
		//   'pending' none is red and one has not finished
		//   'none'    the Code host has no check on the commit
		// Read-only. Reject when the commit cannot be read.
		commitChecks: todo('commitChecks'),
```

Its absence means "can't tell": a caller never reads a Code host without `commitChecks` as having green checks, and a read that rejects counts the same. Azure Repos leaves it out. GitHub answers from the commit's check runs (the latest of each) and its commit statuses, with the red conclusions its Pull checks show: `failure`, `timed_out`, `cancelled`, `startup_failure` and `action_required`, and a status of `failure` or `error`. The contract suite for `commitChecks` has the Code host's checks reach each state, so the harness's `drafts` world needs `commitChecks(commit, state)` ([Test the module](#test-the-module)).

To let [`nightjar doctor`](articles/reference/cli.md#nightjar-doctor) warn when the repo does not refuse secrets on push, give the Code host one more optional method (ADR 0050). Nightjar leaves secrets to the Code host's own push protection, and doctor says when it is off.

```js
		// Whether the repo's push protection is on, read now:
		//   'yes'      the Code host refuses a push that holds a secret
		//   'no'       it does not
		//   'unknown'  the Code host cannot tell, or has no such setting
		// Read-only. Reject when the setting cannot be read.
		pushProtection: todo('pushProtection'),
```

[`nightjar doctor`](articles/reference/cli.md#nightjar-doctor) warns on `'no'`, naming the setting to turn on, and says nothing on `'unknown'`, on a read that rejects, or when the method is missing. It is a warning, never a failure. GitHub reads the repo's `security_and_analysis` settings (shown only to a token that may administer the repo, so any other token gets `'unknown'`); Azure Repos answers `'unknown'`. The contract suite for `pushProtection` has the setting reach each answer, so the harness's `drafts` world needs `pushProtection(state)`.

To post the build's last Review as a code review, with a Review thread on the line of each issue, give the Code host one more optional method. Without it, Nightjar posts the Review as one plain comment, as it always has.

```js
		// Posts `review` ({ verdict, summary, issues: [{ file, line?, problem, fix, axis, choices? }], axes }) on
		// the head commit as one code review, and resolves to { url }, the posted review's link. Read
		// the pull request's diff first: each issue whose file and line are on the new side of the diff
		// starts a thread of its own on that line, two issues on one line two threads, whose first
		// comment is threadText(issue), naming the issue's axis. Every other issue (no line, a line or
		// a file the diff lacks) goes in the top text, which is reviewText(review, thoseIssues,
		// earlier): the Standards and Spec axes side by side, each with its summary and its issues.
		// Both mark an issue whose `fix` is "person" as a person's to settle; threadText also lists
		// the issue's `choices` ([{ letter, label, consequence, recommended }], A first) and how to
		// reply, and placeIssues carries `choices` from the issue to its thread. A person's issue with
		// `choices` that has no place on the diff gets a place to be answered too, which placeIssues
		// lists as `decisions`, each numbered from 1 (`decision`) in the Review's order, and marks in
		// the issues it gives the top text: post them after the review, as the top text points to
		// them. On GitHub each is a pull request comment, decisionText(issue, reviewUrl), picked by
		// `N` and a letter; Azure Repos starts a thread with no file for each, threadText(issue), and
		// words the top text's pointer itself, reviewText(review, apart, earlier, pointer). The verdict, which
		// Nightjar sets to "approve" exactly when both axes finished with no issue, changes none of this:
		// never approve or request changes. Before posting, resolve each unresolved thread for which
		// resolvedByLaterReview(comments, signedInLogin) holds, without a reply in it, and pass the
		// link of the last review postReview posted on this pull request as `earlier` (none for the
		// first). Never edit or dismiss that earlier review.
		postReview: todo('postReview'),
		// optional, beside postReview, feedback and reply: each person's issue with Choices of the last
		// review postReview posted, in the Review's order (the Review threads on a line, then the
		// Decisions), as { id, problem, choices, pick? }. `id` is
		// the id of the comment that asks it, written as a feedback id; `problem` and `choices` are
		// read back from that comment with readQuestion(body), or readDecision(body) for a Decision
		// comment; `pick` is the latest trusted feedback
		// that picks one of its Choices. `feedback` sets `pick: { question, letter, note }` on such a
		// reply, `question` being that `id`: pickedIn(reply, { id, choices }) does it, and
		// pickedInDecision(comment, decisionsAbove) a conversation comment such as `2B` that picks a
		// Decision's. Without it,
		// a reply with a letter is answered as any other feedback. A second argument, 'every', lists the
		// person's issues of every review postReview posted, oldest review first, each in the order above:
		// Nightjar reads the issues a person settled that way, as each build posts a Review that no
		// longer holds them.
		questions: todo('questions'),
```

To show a Workflow's Evidence (its `capture` screenshots) in the draft pull request as images, give the Code host one more optional method. Without it the draft's Evidence section names each screenshot by its file, which stays in `.factory/evidence/` on the machine that built it.

```js
		// Puts the screenshots `files`, PNGs inside the worktree `folder`, where a person reading the
		// draft of `branch` sees them, and resolves to one entry per file: { file, url } for each it
		// attached, the link the draft embeds it by, and { file, why } for each it could not. Never touch
		// the Feature's branch, its index or its working tree, and never reject: give a failure as `why`.
		attachEvidence: todo('attachEvidence'),
```

Nightjar calls it once per build, after the capture and the push of the Feature's branch, before it writes the draft, and only when the capture took a screenshot. A Code host that attaches to the pull request itself has nothing to attach to before the build's first draft opens: it answers `[]`, attaching nothing, and Nightjar calls it again once the draft is open and rewrites the body's Evidence section with the links. A failure leaves the build's outcome as it is: the draft lists each screenshot as taken but not attached, with its `why`. GitHub pushes the images as one commit with no parent, holding only them, to `factory-evidence/<the branch's name after factory/>`, force-pushed on each build, and links each as `https://github.com/<owner>/<repo>/blob/<commit>/<file>?raw=true` (ADR 0025). Keep such a ref out of `factory/`: `nightjarDrafts`, `openPulls` and [`nightjar ui`](articles/reference/cli.md#nightjar-ui) read every branch under it as a Feature's. Azure Repos pushes no ref: it uploads each PNG as an attachment of the branch's open pull request (`POST .../pullRequests/{id}/attachments/{fileName}`, under a name of its own for each upload) and links the `url` the API answers. The contract suite for it opens a draft for each branch it pushes, reads each link back and checks the worktree, so the harness gives `evidence` ([Test the module](#test-the-module)).

`placeIssues(issues, onDiff)`, `reviewText`, `threadText` and `resolvedByLaterReview` are exported from `@nonameolsson/nightjar`, so your Code host sorts, words and resolves the Review as the built-in ones do; so are `readQuestion`, `readPick`, `pickedIn` and `questionsWith(asked, feedback)`, which reads `questions` from the threads' first comments and the feedback as the built-in ones do, and `decisionText`, `readDecision` and `pickedInDecision` for a person's issue with no line on the diff. The Review threads suite checks `questions` and the pick on `feedback` when your Code host has `questions`, and, when the harness's `reviews` bench has `decisions` and `decide`, that an issue with Choices and no line gets a place to be answered, that a reply in it picks, and that a later Review leaves the earlier places as they were. Both texts end with the footer, so `feedback` leaves them out; a person's reply in a thread is a line comment like any other, and counts as a person engaging in `nightjarDrafts`. `resolvedByLaterReview` takes a thread's comments, oldest first, each `{ author, body }`: it holds for a Review thread (the signed-in account started it with a comment that ends with the footer) in which no person replied (no later comment is by another login or lacks the footer). A thread a person started is never one, even after Nightjar answered in it, so it is never resolved; nor is a Review thread a person replied in, which stays open until a person resolves it.

To show the Nightjar mark on each draft pull request Nightjar opens (the label a person filters the pull request list on to find Nightjar's work, named by the `mark` context field), give the Code host one more optional method. A Code host without it builds as before and never marks. The mark is no Signal: Nightjar never reads it and never takes it off, and still finds its drafts by their branch prefix, so there is no method for either.

```js
		// puts the mark, under the name `mark` gave when the Code host was built, on the pull request
		// `pull`, as a label, a tag, whatever your Code host has. Nightjar calls it each time a build
		// opens or updates its own draft, never on a dependency bot's pull request or a person's, so
		// adding a mark the pull request already has is no fault. Throw when the Code host refuses:
		// Nightjar writes the refusal to the Feature's Logbook and the build goes on.
		markPull: todo('markPull'),
```

To have your Code host notify the owner when Nightjar acts as another login (GitHub's does through a [Nightjar App](articles/nightjar-app.md)), give it one more optional method. A Code host without it loads and builds as before, and requests nothing.

```js
		// asks the person `reviewer`, a login, to review the pull request `pull`, so the Code host
		// notifies them. Nightjar calls it for its own draft with the Tracker's `owner`, when the draft
		// opens and again when Publish takes it out of draft, and only when the Tracker names an `owner`:
		// a Tracker whose `me` is its person leaves `owner` out, and a Code host refuses a request to a
		// pull request's author. Asking one already asked is no fault. It never approves, merges or
		// changes the pull request. Throw when the Code host refuses: Nightjar says so, writes the
		// refusal to the Feature's Logbook, and the build goes on.
		requestReview: todo('requestReview'),
```

The same `owner` is @mentioned at the start of the comment Nightjar posts when a Feature waits on a person. The Status note never mentions anyone.

## Test the module

The contract suite is the list of behaviours every Adapter must keep, built in or yours. To run it, a test module hands Nightjar a harness for each Adapter: a function that makes the Adapter over an empty, throwaway instance of your system.

```js
// tools/my-tracker.contract.js
import { DEFAULT_SIGNAL_NAMES } from '@nonameolsson/nightjar';
import { createTracker } from './my-tracker.js';

// `world` is what the Tracker must hold for the case: a signed-in person, the people it trusts by
// default, and items (Features and Tickets) with their assignees, Signals, children, blockers and comments.
export async function trackerHarness(world) {
	const system = await startTestInstance(); // your own set-up
	await system.load(world.items);
	const tracker = await createTracker({
		root: process.cwd(),
		options: {},
		signals: DEFAULT_SIGNAL_NAMES,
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

`codeHostHarness` is the same idea for a Code host: it takes no world and returns `{ codeHost, base, commit, branch, pull, close }`. A Code host with `nightjarDrafts` also returns `drafts`, what happens to a pull request outside Nightjar for the case to read back: `checks(pull, { pending, failed })` sets the Pull checks on its head commit, `passed(pull)` finishes one Pull check green on it, `engage(pull)` has another account comment on it, `ready(pull)` marks it ready for review and `closePull(pull)` closes it. A Code host with `botPulls` also gives `drafts.fork(pull)`, which moves the pull request's head branch to a fork, and `drafts.behind(pull)`, which lands a commit on the base that the pull request's head lacks; a harness without `behind` skips the case that needs it. A Code host with `pullState` also gives `drafts.merge(pull)`, which merges it, closing it, and `commit(message)` takes the message of the commit to make; so does one with `mergedNightjarPulls`. A Code host with `commitChecks` also gives `drafts.commitChecks(commit, state)`, which has the Code host's own checks on that commit (one the case pushed, named as `commit()` resolves it) reach `state`: `'passed'`, `'failed'`, `'pending'` or `'none'`. A Code host with `pushProtection` also gives `drafts.pushProtection(state)`, which has the repo's push protection setting reach `state`: `'yes'`, `'no'` or `'unknown'` (the Code host does not show the setting). A Code host with `releaseState` also gives `release`, a `ReleaseWorld`: `cut(name)` cuts the branch `name` (`release/1.2`) from the base as it stands, so it holds every pull request merged so far and none merged later; `commit(name, message)` lands a commit with `message` on it; and `pick(name, pull, line)` cherry-picks merged `pull`'s change onto it as a commit of its own, whose message holds `(cherry picked from commit <the merge commit>)` when `line` is true and names no commit when it is false. The suite also needs `drafts.merge`. A harness that gives no `release` skips the suite, as a module written before it does. A Code host with `feedback` and `reply` adds a `bench`, `{ give, thread }`: `give(pull, given)` puts feedback on a pull request the way a person or a check on your host would, and resolves to the id `feedback` reads it back by; `thread(pull, id)` resolves to the bodies of the replies in the thread of line comment `id`. A `given` says its `kind`, who said it (`author`, or the `name` of a check), its `body` (a check's `output`), and whether your host would trust it (`trusted`); a line comment has `on: { path, line }`, with a `line` of `null` for a line the head commit lost, and a check has a `conclusion`. A Code host with `openPulls` gives both `drafts` and `bench`; its review `given` may say `changes: true`, a review that requests changes, and its `commit(message)` takes the message of the commit to make, each commit made on the ones before it. A Code host with `publish` needs nothing more: its suite reads `draft` from `pull(pull)`, so that must say what your host shows. A Code host with `postReview` adds `reviews`, a `ReviewBench`: `diff(pull, files)` makes the pull request's diff hold, for each `{ path, hunks: [{ from, to }] }`, lines `from` to `to` of the file's new side; `reviews(pull)` resolves to the reviews posted on it, oldest first, each `{ url, body }` with its top text; `threads(pull)` to the threads on lines of its diff, oldest first, each `{ id, path, line, comments: [{ author, body }], resolved }`; and `reply(pull, threadId, { author, body, trusted })` has someone other than the signed-in account reply in a thread, resolving to the id `feedback` reads the reply back by. A harness for a Code host that answers a person's issue with Choices and no line on the diff in a place of its own gives two more, both or neither: `decisions(pull)` resolves to those places, oldest first, each `{ body }` with the comment that asks it (a `Decision N` comment on GitHub, a thread with no file on Azure Repos), and `decide(pull, number, { author, letter, note, trusted })` has someone other than the signed-in account pick Choice `letter` of the `number`th of them, counting from 1, with `note` after it, in the words your host takes (`2B note` as a conversation comment, or `B note` as a reply in the thread), resolving to the id `feedback` reads it back by. A Code host with `attachEvidence` adds `evidence`, an `EvidenceBench`: `open(url)` resolves to what a person who opens a link `attachEvidence` gave gets, as text, or `null` when it shows nothing; `worktree(folder)` to a stamp of the worktree as git sees it (its HEAD, its index and its working tree), which the suite takes before and after `attachEvidence` to see it left them as they were. The suite writes the screenshots itself, as text, under the folder `commit()` resolves to. The types are `TrackerHarness` and `CodeHostHarness`, with the `World*`, `DraftsWorld`, `PullView`, `FeedbackBench`, `ReviewBench`, `EvidenceBench`, `ReleaseWorld`, `DiffFile`, `ShownReview`, `ShownThread`, `ShownDecision` and `Given` types they use, exported from `@nonameolsson/nightjar`. `src/fakes/harness.ts` in this repo holds a complete pair for the in-memory fakes.

Then run, from the repo:

```bash
nightjar contract ./tools/my-tracker.contract.js
```

The module may export `trackerHarness`, `codeHostHarness` or both; the suite of each runs, and the creation suite (`featureWriterContract`) too when the harness's Tracker has the `FeatureWriter` methods, the `waitingOn` suite (`waitingOnContract`) when it has `waitingOn`, the `featuresFrom` suite (`sourcesContract`) when it has `featuresFrom`, the `assign` suite (`assignContract`, which checks `trusts` too when it is there) when it has `assign`, the `ticketCounts` suite (`ticketCountsContract`) when it has `ticketCounts`, the `shelf` suite (`shelfContract`) when it has `shelf`, the `statusNote` suite (`statusNoteContract`) when it has `statusNote`, the `referenced` suite (`referencedContract`) when it has `referenced`, the `explorations` suite (`explorationsContract`) when it has `explorations`, the `nightjarDrafts` suite (`nightjarDraftsContract`) when the harness's Code host has `nightjarDrafts`, the feedback suite (`feedbackContract`) when it has `feedback` and `reply`, the `openPulls` suite (`openPullsContract`) when it has `openPulls`, the `publish` suite (`publishContract`) when it has `publish`, the `botPulls` suite (`botPullsContract`) when it has `botPulls`, the `pullState` suite (`pullStateContract`) when it has `pullState`, the Review threads suite (`reviewThreadsContract`) when it has `postReview`, the `commitChecks` suite (`commitChecksContract`) when it has `commitChecks`, the `releaseState` suite (`releaseStateContract`) when it has `releaseState` and the harness gives `release`, the `pushProtection` suite (`pushProtectionContract`) when it has `pushProtection`, the evidence suite (`evidenceContract`) when it has `attachEvidence`, and the `mergedNightjarPulls` suite (`mergedPullsContract`) when it has `mergedNightjarPulls`. The creation suite makes Features and Tickets on an empty world and reads them back through the Tracker's own methods. The command needs no test runner. It prints each behaviour and, for a failing one, why. Run over the minimal module above, whose methods are not written yet:

```text
Tracker contract
  FAIL  names the signed-in person
        my-tracker: me is not written yet
  FAIL  lists the open Features assigned to a person that carry the Go, oldest first
        my-tracker: assignedFeatures is not written yet
  ...

12 of 12 behaviours fail.
```

Exit code 0 means every behaviour holds, 1 that at least one fails, 2 that the module could not be checked (it cannot be loaded, or exports no harness). The same list is available to your own test runner, as `trackerContract`, `featureWriterContract`, `waitingOnContract`, `sourcesContract`, `assignContract`, `ticketCountsContract`, `shelfContract`, `statusNoteContract`, `referencedContract`, `explorationsContract`, `closeFeatureContract`, `sweepMakerContract`, `codeHostContract`, `nightjarDraftsContract`, `feedbackContract`, `openPullsContract`, `publishContract`, `botPullsContract`, `pullStateContract`, `reviewThreadsContract`, `commitChecksContract`, `releaseStateContract`, `pushProtectionContract`, `evidenceContract` and `mergedPullsContract` from `@nonameolsson/nightjar`: each case has a `name` and a `run(harness)`.
A Tracker with `closeFeature` runs the `closeFeatureContract` suite too; one without it skips it. A Tracker with the `FeatureWriter` and `SweepMaker` methods runs the Sweeps suite (`sweepMakerContract`) as well.

Check an Adapter before its first build, and again whenever you change it.
