# `@nonameolsson/nightjar/run`

A client's read of a repo's run state: what `nightjar ui` shows, as data. It loads no Adapter. [Read a run from your own code](../client.md) is the quick start.

An item marked Unreleased is on `main` but not in the latest release yet.

## Functions

### `causeOf`

The Cause a file recorded: unknown when it recorded none, as one written before Causes were, or one this code does not know, as a newer Nightjar's.

```ts
const causeOf: (value: unknown) => Cause
```

### `causeWords`

A Cause's label and move.

```ts
const causeWords: (cause: Cause) => CauseWords
```

### `conflictedFiles`

Unreleased.

The files of several pieces of Conflict work as one list, the most conflicted first and then by name.

```ts
function conflictedFiles(works: readonly Pick<ConflictWork, 'files'>[]): ConflictedFile[]
```

### `conflictWork`

Unreleased.

The Conflict work of one pull request, from its Builds in the order they began; null when no Conflict fix ran. A Conflict fix that paused goes on in the next one, and the two count as one. One still Building is not counted until it ends, nor is its cost, unless it goes on from one that paused. A fault before a Conflict fix began, or after it wrote its Logbook entry, is no fix of its own. The cost takes every Build's Conflict fix Sessions, their check's fix rounds too, and those of a fix that a Rate limit cut off before it wrote its entry. A Base merge is no Conflict fix and costs nothing.

```ts
function conflictWork(builds: readonly ConflictBuild[]): ConflictWork | null
```

### `conflictWorkWords`

Unreleased.

Conflict work in one line, in the page's words, such as "3 Conflict fixes, $4.20, 1 gave up".

```ts
function conflictWorkWords(
	work: Pick<ConflictWork, 'fixes' | 'costUsd' | 'gaveUp'>
): string
```

### `latestPullBuilds`

Unreleased.

Of one Feature's Builds in the order they began, those on the pull request its latest Build is on: what `conflictWork` takes to say what the drawer and the Logbook page say.

```ts
function latestPullBuilds<B extends { readonly pullUrl: string | null }>(
	builds: readonly B[]
): B[]
```

### `overageWords`

Spending past the plan in words, for a run that goes on into paid overage because `useOverage` is set: what it spends, when the window resets, and how old the reading is.

```ts
function overageWords(reading: LimitWarning, now: Date, zone?: string): string
```

### `pauseWords`

A Pause in words: which limit, whose, when the run goes on, and the work it kept. The terminal, the Status note, the Logbook and the page all say a Pause with this one function, from the same data, so they never differ. `now` dates "from now"; `zone` is an IANA time zone, the machine's by default. The text ends with a full stop.

```ts
function pauseWords(pause: PauseData, now: Date, zone?: string, daySpent = false): string
```

### `readRepos`

The repos the person's runs build in (docs/adr/0022), as ~/.nightjar/repos.json records them under `home`, the person's home folder; pass each `root` to readRun or watchRun. None when nothing is recorded.

```ts
function readRepos(home: string = homedir()): RecordedRepo[]
```

### `readRun`

The run state of the repo at `root`, the folder that holds factory.json and .factory/, read whether or not a run is up. It never throws.

```ts
function readRun(root: string, options: RunReadOptions = {}): RunRead
```

### `reviewChoices`

The choices in the order to list them: Give the Go first when every Open issue is a Session's to fix (also when none was recorded), the reply in the Review thread first when any is a person's to settle, so the question is answered before a build is spent.

```ts
function reviewChoices(
	open: readonly Pick<OpenIssue, 'fix'>[] = []
): readonly ReviewChoice[]
```

### `runBanners`

What a run says first, Pause before warnings: its Pause, if it is paused, then the Claude login's Pause when it holds one the run's own does not say (a run waiting on it says it as its own), then the person's settings that do not load, then the latest reading of each window that is nearly full and has not reset. Nothing while nothing is paused and no warning stands. `now` dates "from now" and "read … ago"; `zone` is an IANA time zone, the machine's by default.

```ts
function runBanners(
	read: {
		readonly run: RunLife;
		readonly warnings: readonly LimitWarning[];
		// the login's Pause, which stands with no run going; one that has passed its time is not shown
		readonly loginPause?: RunPause | null;
		// the run's latest reading of spending past the plan into paid overage, which `useOverage` allows; said while it stands
		readonly spendingOverage?: LimitWarning | null;
		// true where today's spend is at the Daily limit, so a Pause on another limit that resets today does not say the run goes on then
		readonly daySpent?: boolean;
		// why the person's config.json does not load, while the run goes on with the last settings that did
		readonly settingsFault?: string | null;
	},
	now: Date,
	zone?: string
): readonly RunBanner[]
```

### `warningWords`

A warning in words: how full the window is, when it resets, and how old the reading is.

```ts
function warningWords(warning: LimitWarning, now: Date, zone?: string): string
```

### `watchRun`

Calls `onChange` with the repo's run state once at the start, then whenever it differs by value from the last one sent. A change under .factory/ brings a read within about 50 ms; a look every two seconds catches a run whose process died, and starts the file watch once .factory/ appears. Call `close` to stop; nothing runs after it.

```ts
function watchRun(
	root: string,
	onChange: (read: RunRead) => void,
	options: RunReadOptions = {}
): RunWatch
```

## Constants

### `CAUSES`

Every Cause, in the order of `WORDS`: a person's own moves first, then the machine's, then the one nothing recorded.

```ts
const CAUSES: readonly ["question", "outOfReach", "contract", "review", "check", "pullChecks", "conflict", "changes", "note", "machine", "passing", "stranded", "tripwire", "secretFound", "unknown"]
```

## Types

### `BuildKind`

A build from the Go (or a Feature's first draft), a Pull-check fix, a Conflict fix, or a Feedback round: what a request for changes on the draft starts.

```ts
type BuildKind = 'build' | 'pullCheckFix' | 'conflictFix' | 'feedbackRound';
```

### `BuildOutcome`

How a build ended: in a draft pull request at `url`, or in a failure, with `why`.

```ts
type BuildOutcome =
	| { readonly kind: 'pull'; readonly url: string }
	| { readonly kind: 'failed'; readonly why: string };
```

### `BuildState`

Where a Build is: waiting for a Slot, in one, or how it ended (GLOSSARY.md: Build). Handed back means it ended with needs info or needs a person, or a person pushed to its branch first; Draft opened, that it ended with a draft pull request pushed or updated; Stopped, that a person stopped it, or merged its pull request or closed its Feature while it ran; Paused, that a Pause ended it. Whether the draft merged is the Feature's Standing, never the Build's.

```ts
type BuildState =
	'queued' | 'building' | 'handedBack' | 'draftOpened' | 'failed' | 'stopped' | 'paused';
```

### `BusySlot`

One busy Slot, known by its Feature, which is never in two Slots.

```ts
interface BusySlot {
	readonly feature: RunItem;
	// null while the Feature is set up, prepared or reviewed, and during a Step that runs after all Tickets
	readonly ticket: RunItem | null;
	readonly kind: SlotKind;
	// the round, of how many there may be; null for work that has no rounds
	readonly round: number | null;
	readonly rounds: number | null;
	// set while the Session is tried again after a Passing fault: its Try, of how many
	readonly retry: { readonly attempt: number; readonly of: number } | null;
	// the login of the run's Login pool the Session runs on, by its entry in the person's `profiles`; null on a run without a pool, before the Session has started, and in a file from before Nightjar wrote it
	readonly login: string | null;
	readonly sessionStartedAt: string;
	// the last readable lines of the Session, oldest first
	readonly tail: readonly string[];
	// what the Feature's Sessions have cost since its build began
	readonly featureCostUsd: number;
}
```

### `Cause`

Why a Feature was handed to a person (GLOSSARY.md: Cause); `cause.ts` holds the list and each one's words.

```ts
type Cause =
	| 'question'
	| 'outOfReach'
	| 'contract'
	| 'review'
	| 'check'
	| 'pullChecks'
	| 'conflict'
	| 'changes'
	| 'note'
	| 'machine'
	| 'passing'
	| 'stranded'
	| 'tripwire'
	| 'secretFound'
	| 'unknown';
```

### `CauseAct`

Where a Cause's move is made, as a button or link a row gives: Answer on the Tracker, the Feature on the Tracker, its pull request, Give the Go, or the Feature's own drawer, which holds what the page knows of it.

```ts
type CauseAct = 'answer' | 'tracker' | 'pull' | 'go' | 'feature';
```

### `CauseWords`

What a Cause says: its label, a few plain words a heading or a card's headline holds; its move, one sentence that tells the person what to do; and its acts, where that move is made, the first the main one.

```ts
interface CauseWords {
	readonly label: string;
	readonly move: string;
	readonly acts: readonly CauseAct[];
}
```

### `ClaudeAccount`

The Claude account a run's Sessions bill, as Claude Code names it: `known` by its email and organization (null where Claude gave none), `token` for a saved token, whose account Claude does not name, or `unknown` where Claude names no email, as an older one does.

```ts
type ClaudeAccount =
	| { readonly kind: 'known'; readonly email: string; readonly organization: string | null }
	| { readonly kind: 'token' }
	| { readonly kind: 'unknown' };
```

### `CompletedBuild`

A build that ended: in a draft pull request, or in a failure.

```ts
interface CompletedBuild {
	readonly feature: RunItem;
	readonly outcome: BuildOutcome;
	readonly finishedAt: string;
	readonly costUsd: number;
	// a pull request's: the Feature's Tickets its branch holds, of all of them; a failure's, or an older pull request's: the Tickets this build built, of a total not known
	readonly tickets: { readonly built: number; readonly total: number | null };
}
```

### `ConflictBuild`

Unreleased.

What `conflictWork` reads of one Build, which a Build of `readRun` has.

```ts
interface ConflictBuild {
	readonly state: BuildState;
	// what the Build's Conflict fix Sessions cost
	readonly conflictUsd?: number;
	// set on a Build in which a Conflict fix ran
	readonly conflictFix?: ConflictFixEnd;
}
```

### `ConflictedFile`

Unreleased.

A file Conflict fixes' merges stopped on, with how many of the fixes it was in.

```ts
interface ConflictedFile {
	readonly file: string;
	readonly fixes: number;
}
```

### `ConflictFixEnd`

Unreleased.

How a Conflict fix that ran ended, on its Build's `conflictFix`: whether it gave up, and the files its merge stopped on, none for a merge with no conflict or a fix a fault ended before it wrote its Logbook entry.

```ts
interface ConflictFixEnd {
	readonly gaveUp: boolean;
	readonly conflicting: readonly string[];
}
```

### `ConflictWork`

Unreleased.

What a pull request's Conflict fixes came to (GLOSSARY.md: Conflict work): how many ran, what they cost in total, how many gave up, and the files their merges stopped on, most first.

```ts
interface ConflictWork {
	readonly fixes: number;
	readonly costUsd: number;
	readonly gaveUp: number;
	readonly files: readonly ConflictedFile[];
}
```

### `HandBackStep`

One Hand-back step (GLOSSARY.md): one move a hand-back asks of a person, with its Cause and what it points at. A hand-back carries its steps in the fixed order of `STEP_RANK` (src/cause.ts), and the first one's Cause is the hand-back's.

```ts
interface HandBackStep {
	readonly cause: Cause;
	// a `review` step's: the Open issues a person is asked to settle, by their place in the hand-back's `open` list, from 0
	readonly issues?: readonly number[];
	// a `tripwire` step's: each Tripwire the branch trips
	readonly tripwires?: readonly SteppedTripwire[];
	// a `check` or `machine` step's: the Ticket after which the check was red or could not run
	readonly ticket?: string;
	// a `note` step's: the Workflow whose note is to read
	readonly workflow?: string;
	// a `question` step's: the Blocking Features to see to first, where waiting on them is all that stopped the Tickets
	readonly blocking?: readonly string[];
}
```

### `HandedReview`

What a build records when it hands a Feature back because its Review still asks for changes (its Review rounds ran out, one was thrown away, or the Review left a person's issues). Every field is optional: older files lack them, and the page never reads the pull request body for them.

```ts
interface HandedReview {
	// the Open issues, in the Review's order
	readonly open?: readonly OpenIssue[];
	readonly rounds?: ReviewRounds;
	// the automatic Feedback rounds the pull request has had and how many it may (`limits.feedbackRounds`): at the limit, picks start no round, and only a Go acts on them
	readonly feedback?: ReviewRounds;
	// the draft's head commit when the Feature was handed back
	readonly head?: string;
	// what this run's Review and Review rounds cost
	readonly reviewUsd?: number;
}
```

### `LimitWarning`

The latest `allowed_warning` reading of a login's window, and when Nightjar read it.

```ts
interface LimitWarning extends LimitReading {
	// an ISO time
	readonly readAt: string;
}
```

### `OpenIssue`

One Open issue (GLOSSARY.md): an issue the last Review of a build raised that no Review round answered, as the build recorded it when it handed the Feature back for its Review.

```ts
interface OpenIssue {
	// the Review's axis that found it; left out of an issue a Code host module or a spec built by hand
	readonly axis?: 'standards' | 'spec';
	readonly text: string;
	// the file it sits in, and its line where it has one
	readonly path?: string;
	readonly line?: number;
	// who should fix it: a Session (`agent`, which a Review round or a new build can clear) or a person, who must settle it
	readonly fix: 'agent' | 'person';
	// the Choices the Review offered on a person's issue, lettered from A with the recommended one first; left out where it offered none, and of a file from before Nightjar recorded them
	readonly choices?: readonly OpenChoice[];
	// where a person replies to settle it, as the Code host read it back when the build handed the Feature over: its Review thread, or the Decision comment that asks it; left out where the Code host gave none
	readonly replyUrl?: string;
	// a Decision's number, for a person's issue with no line: it is picked by commenting the number and the letter (`1A`) on the pull request
	readonly decision?: number;
	// the id the Code host names the issue's question by (`ChoiceQuestion.id`), which `nightjar ui` posts a person's pick to
	readonly question?: string;
}
```

### `PauseData`

The facts of a Pause as data: what `status.json` holds and `@nonameolsson/nightjar/run` gives. `reset` is an ISO time, null where the limit did not say.

```ts
interface PauseData {
	readonly limit: PauseLimit;
	readonly window: PauseWindow | null;
	readonly fill: number | null;
	readonly reset: string | null;
	readonly work: PauseWork | null;
	// the daily limit's amount in dollars, on a Pause on the daily limit; a file from before Nightjar wrote it has none
	readonly usd?: number | null;
	// the Usage reserve in percent, on a Pause on the reserve; a file from before Nightjar wrote it has none
	readonly reserve?: number | null;
	// true on a Pause on overage whose paid overage is itself used up or refused, which `useOverage` cannot go past; a file from before Nightjar wrote it has none
	readonly overageUsedUp?: boolean | null;
	// on a Pause of the whole Login pool, each login's own, in the pool's order; `reset` is then when the first of them ends. Left out of a Pause on one login, and of a file from before Nightjar wrote it
	readonly logins?: readonly PausedLogin[] | null;
}
```

### `PausedLogin`

Unreleased.

One login of a paused Login pool: its entry in the person's `profiles`, the limit its own Pause is on, and when that ends (an ISO time). These words reach the Tracker and the Logbook, so it holds no email or organization.

```ts
interface PausedLogin {
	readonly name: string;
	readonly limit: Exclude<PauseLimit, 'daily'>;
	readonly window: PauseWindow | null;
	readonly until: string;
}
```

### `PauseLimit`

Which limit a Pause is on: the daily limit of this repo, Claude's usage limit, the Usage reserve a person keeps, or paid overage past the plan.

```ts
type PauseLimit = 'daily' | 'usage' | 'reserve' | 'overage';
```

### `PauseWindow`

The Usage limit window: five hours or a week.

```ts
type PauseWindow = 'fiveHour' | 'weekly';
```

### `PauseWork`

The work in flight when a Pause came, and what became of it. `ticket` is null when no Ticket was being built (between Tickets, in the Review or a Step), and `kept` is false for work set aside on a side branch.

```ts
interface PauseWork {
	readonly feature: string;
	readonly ticket: string | null;
	readonly kept: boolean;
}
```

### `PoolLoginState`

Unreleased.

One login of a Login pool as a page or a client shows it: its entry in the person's `profiles`, its account (null where nothing says whose it is) and what it is now: `free`, `paused` with its own Pause, or `signedOut` where the run that is going found it so.

```ts
interface PoolLoginState {
	readonly name: string;
	readonly account: ClaudeAccount | null;
	readonly state: 'free' | 'paused' | 'signedOut';
	// its Pause: the limit, its usage window where known, and when it ends (an ISO time); null for a login that holds none, and for one that is signed out
	readonly pause: PausedLogin | null;
}
```

### `RecordedRepo`

A repo a run built in: its name as its Code host spells it (`organization/project/repo`, `owner/name`), and its root.

```ts
interface RecordedRepo {
	readonly name: string;
	readonly root: string;
}
```

### `RepoBuild`

One piece of the run's work on a Feature in this repo (GLOSSARY.md: Build), read from the Feature's Logbook, the ledger and the run's Slots and Queue.

```ts
interface RepoBuild {
	readonly feature: RunItem;
	readonly kind: BuildKind;
	readonly state: BuildState;
	// which Build of the Feature in this repo, from 1 in the order they began; a Queued Build is the next
	readonly nth: number;
	// null while Queued
	readonly startedAt: string | null;
	// how long it ran, so far while Building; null while Queued and where no file says
	readonly durationMs: number | null;
	readonly costUsd: number;
	// of `costUsd`, what Conflict fix Sessions cost; absent where they cost nothing
	readonly conflictUsd?: number;
	// set on a Build in which a Conflict fix ran, and absent while it runs: whether it gave up, and the files its merge stopped on, none where a fault ended it before it wrote its Logbook entry. `conflictWork` reads it with `conflictUsd`.
	readonly conflictFix?: ConflictFixEnd;
	// the branch its Feature's branch is cut from, and the Feature's branch; null where the Logbook names none
	readonly base: string | null;
	readonly branch: string | null;
	// while Building: the running Session's latest Tool call, else the Feature's latest Logbook entry
	readonly lastStep: string | null;
	// why it Failed, was Handed back, Stopped or Paused, in one line
	readonly reason: string | null;
	// set on a Build handed back because its Review still asks for changes, where its hand-back recorded what the Review left: the Open issues, the Review rounds used of the limit, the draft's head commit and what the Review and its rounds cost. Absent on any other Build, and on a hand-back from before Nightjar recorded it.
	readonly handed?: HandedReview;
	// set on a Build its hand-back or fault gave a Cause: every move it asks of a person, in order, the first one's Cause the Build's (GLOSSARY.md: Hand-back step). A hand-back from before Nightjar recorded steps reads as one step of its Cause.
	readonly handBackSteps?: readonly HandBackStep[];
	// the draft pull request its Feature has by then
	readonly pullUrl: string | null;
}
```

### `ReviewChoice`

One choice a person has when a Review still asks for changes: its id, its name, and the one line that says what it starts.

```ts
interface ReviewChoice {
	readonly id: ReviewChoiceId;
	// the choice's name
	readonly label: string;
	// what it starts, in one line
	readonly line: string;
}
```

### `ReviewChoiceId`

Each choice a person has when a Review still asks for changes, by its id.

```ts
type ReviewChoiceId = 'giveGo' | 'replyThenGo' | 'byHand' | 'accept';
```

### `ReviewRounds`

The Review rounds a build ran, of the `review.fixRounds` it may run.

```ts
interface ReviewRounds {
	readonly used: number;
	readonly limit: number;
}
```

### `RunBanner`

One thing a run says first: a Pause (the run holds still) or a warning (a window is nearly full, the run spends past the plan, or the person's settings do not load, and it goes on).

```ts
interface RunBanner {
	readonly kind: 'pause' | 'warning';
	// true on the warning that the person's config.json does not load, so the run goes on with the last settings that did; left out of any other
	readonly settings?: true;
	// true on the warning that the run already spends past the plan into paid overage, which `useOverage` allows; left out of a window nearly full and of a Pause, so a client can head it apart
	readonly overage?: true;
	// in Nightjar's words, ending in a full stop; the times are in the client's local time
	readonly text: string;
}
```

### `RunConfiguration`

The repo's factory.json resolved with Nightjar's defaults, or what is wrong with it, in Nightjar's words.

```ts
type RunConfiguration =
	| {
			readonly ok: true;
			readonly signals: SignalNames;
			readonly trackerKind: Config['tracker']['type'];
			// an Azure Boards Tracker's; null on any other
			readonly featureType: string | null;
			readonly organization: string | null;
			readonly project: string | null;
			// the names of the Workflows factory.json defines
			readonly workflows: readonly string[];
	  }
	| { readonly ok: false; readonly fault: string };
```

### `RunItem`

A Feature or Ticket by its id, and its title where the run wrote one.

```ts
interface RunItem {
	readonly id: string;
	readonly title: string | null;
}
```

### `RunLife`

Whether a run is alive: `never` with no status.json; `stopped` when its process is dead, whatever the file last said; else the run's own state. `wroteAt` is when the run last wrote.

```ts
type RunLife =
	| { readonly state: 'never' }
	| { readonly state: 'stopped' | 'idle' | 'building' | 'off'; readonly wroteAt: string }
	| {
			readonly state: 'paused';
			readonly wroteAt: string;
			readonly pause: RunPause;
	  };
```

### `RunPause`

Why the run is paused. `why` is the Pause in Nightjar's words as the run said them when it paused, and `until` is when the run tries again, null when that is not known. The rest is the Pause as data, null where the run did not say (a Pause that is no limit's, or a file from before Nightjar wrote it): which limit, its window and fill, the limit's own reset (an ISO time) and the work it cut off. With a `limit`, `pauseWords` says it again from this data, with "from now" counted from the client's own clock.

```ts
interface RunPause {
	readonly why: string;
	readonly until: string | null;
	readonly limit: PauseLimit | null;
	readonly window: PauseWindow | null;
	// how full the window was, in percent
	readonly fill: number | null;
	readonly reset: string | null;
	readonly work: PauseWork | null;
	// the daily limit's amount in dollars, on a Pause on the daily limit; left out of a Pause that has none and of a file from before Nightjar wrote it
	readonly usd?: number;
	// the Usage reserve in percent, on a Pause on the reserve; left out of any other Pause and of a file from before Nightjar wrote it
	readonly reserve?: number;
	// true on a Pause on overage whose paid overage is itself used up or refused, which `useOverage` cannot go past; left out of any other Pause
	readonly overageUsedUp?: boolean;
	// on a Pause of the whole Login pool, each login's own: its entry in `profiles`, its limit and when it frees; left out of a Pause on one login
	readonly logins?: readonly PausedLogin[];
}
```

### `RunRead`

What `readRun` reads: a run state, or a `.factory/` in a format this reader does not know. Check `supported` first.

```ts
type RunRead = RunView | UnsupportedRun;
```

### `RunReadOptions`

What `readRun` and `watchRun` read with, each the real one by default: a spec or a client sets them to fix the clock or the login.

```ts
interface RunReadOptions {
	// whether a process is alive; the run's pid is checked by default
	readonly alive?: (pid: number) => boolean;
	readonly now?: () => Date;
	// the environment that names the Claude login (`CLAUDE_CONFIG_DIR`, `HOME`) whose Pause is read, as the person's `profile` setting, or each of their `profiles`, then picks; the process's own by default. While a run is going, the Pause of the login or the Login pool that run uses is read instead, where its status.json names it.
	readonly env?: Readonly<Record<string, string | undefined>>;
}
```

### `RunSpend`

What the run has spent today, of its daily limit, and how fast it builds Tickets.

```ts
interface RunSpend {
	// what the run had spent today when it last wrote; 0 with no run yet
	readonly todayUsd: number;
	// the daily limit the run holds to; null with no run yet
	readonly dailyUsd: number | null;
	readonly ticketsBuiltToday: number;
	// the median time a Ticket's build took; null with none recorded
	readonly medianTicketMs: number | null;
}
```

### `RunView`

A repo's run state, read from a .factory/ in a format this reader knows.

```ts
interface RunView {
	readonly supported: true;
	readonly format: number;
	readonly run: RunLife;
	// how many Slots the run holds, so how many Features it builds at once; null in a file from an older Nightjar
	readonly slots: number | null;
	// one entry per busy Slot, oldest first; none unless the run is alive
	readonly busySlots: readonly BusySlot[];
	readonly spend: RunSpend;
	// the builds that ended among the last ten events the run keeps, oldest first
	readonly completed: readonly CompletedBuild[];
	// the repo's Builds: those that ended or are Building, each Feature's in the order they began, then the Queued ones; read from the Logbooks and the ledger, so they reach back past `completed`
	readonly builds: readonly RepoBuild[];
	readonly configuration: RunConfiguration;
	// the Tracker account the run is signed in as; the last run's when none is alive; null in a file that has none
	readonly trackerAccount: TrackerAccount | null;
	// the Claude account the run's Sessions bill, as it was when the run started; the last run's when none is alive; null on a run that bills the API key, and in a file from before Nightjar wrote it
	readonly claudeAccount: ClaudeAccount | null;
	// the latest warning reading of each usage window the run read from a Session before it was full, until that window resets; none in a file from before Nightjar wrote them
	readonly warnings: readonly LimitWarning[];
	// the Pause the Claude login holds (docs/adr/0019): one file per login, so every repo whose run uses that login reads the same Pause, whether or not a run is going; the login is the one a run that is going uses, else the person's own; null when it holds none, its reset has passed, or a run is going on another Claude account, which it does not hold (docs/adr/0075). On a Login pool it is the whole pool's, with each login's own in `logins`, and null while one of its logins is free or may spend paid overage (docs/adr/0076). A run that waits on it also shows it as `run`'s own Pause.
	readonly loginPause: RunPause | null;
	// the logins of the Login pool, in its order, each free, paused with its own Pause, or signed out (docs/adr/0076): the pool of the run that is going, else the person's `profiles`; empty with no pool of several, on a run on one login, and for a run from before Nightjar wrote it. An account in it is the person's own, as `claudeAccount` is
	readonly pool: readonly PoolLoginState[];
	// the Usage reserve the run keeps, in percent of each usage limit window (the person's `usageReserve`); null when it keeps none, and in a file from before Nightjar wrote it
	readonly usageReserve: number | null;
	// whether the person's `useOverage` lets the run spend past the plan into paid overage; false when it does not, and in a file from before Nightjar wrote it
	readonly useOverage: boolean;
	// the run's latest reading of a limit event that said it spends past the plan, until the window it moved past resets, or on a Login pool until its Sessions start on a free login again; null when it does not spend past the plan, and in a file from before Nightjar wrote it. `overageWords` says it, and `runBanners` carries it as a warning.
	readonly spendingOverage: LimitWarning | null;
	// why the person's `config.json` does not load, in one line, while a run goes on with the last settings that did; null once it loads, with no run going, and in a file from before Nightjar wrote it. `runBanners` carries it as a warning.
	readonly settingsFault: string | null;
}
```

### `RunWatch`

What a client holds to stop watching.

```ts
interface RunWatch {
	// stops the file watch and the slow look; `onChange` is not called after it
	readonly close: () => void;
}
```

### `SignalNames`

The name each Signal goes by on the repo's Tracker: `DEFAULT_SIGNAL_NAMES`, or what `factory.json`'s `signals` renames.

```ts
type SignalNames = Readonly<Record<Signal, string>>;
```

### `SlotKind`

The kind of work a busy Slot's Session does, in Nightjar's words, not the build loop's.

```ts
type SlotKind =
	| 'setup'
	| 'preflight'
	| 'build'
	| 'quickRound'
	| 'checkRerun'
	| 'fixRound'
	| 'proofRound'
	| 'stepRound'
	| 'review'
	| 'verify'
	| 'reviewRound'
	| 'pullCheckFix'
	| 'conflictFix'
	| 'feedbackRound';
```

### `SteppedTripwire`

A Tripwire a Hand-back step points at: its file, and the file's content id (git's blob id) at the head the build pushed, null for a file the branch deleted.

```ts
interface SteppedTripwire {
	readonly file: string;
	readonly content: string | null;
}
```

### `TrackerAccount`

The Tracker account a run is signed in as; `id` is null where the repo's own Adapter gives only a name.

```ts
interface TrackerAccount {
	readonly name: string;
	readonly id: string | null;
}
```

### `UnsupportedRun`

A .factory/ written in a format this reader does not know, by a newer Nightjar.

```ts
interface UnsupportedRun {
	readonly supported: false;
	readonly format: number;
	readonly configuration: RunConfiguration;
	// null when the run wrote none
	readonly trackerAccount: TrackerAccount | null;
}
```

Generated by `npm run reference` from the exports of `src/run.ts` and their doc comments. Do not edit.
