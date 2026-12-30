// The shape of .factory/status.json, defined once for the writer and the plugin; types only, so the plugin can import it.

import type { LimitWarning, PauseData, PausedLogin } from './limit.js';

// Why a Feature was handed to a person (GLOSSARY.md: Cause); `cause.ts` holds the list and each one's words.
export type Cause =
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

// A Feature or Ticket as a view names it.
export interface Named {
	readonly id: string;
	readonly title: string;
}

// One Ticket of the Feature being built, as a view shows it.
export interface TicketProgress extends Named {
	readonly state: 'built' | 'building' | 'waiting';
	// what a waiting Ticket waits for, in plan.ts's words
	readonly why?: string;
}

// How many Tickets a Feature has and how many are closed.
export interface TicketCounts {
	readonly total: number;
	readonly closed: number;
}

// A Feature's open pull request, and the Tickets its branch built: they stay open on the Tracker until it merges.
export interface FeaturePull {
	readonly id: number;
	readonly url: string;
	// the Tickets its commits' trailers name, oldest first
	readonly built: readonly string[];
}

// A Feature in the Queue. `ticketCounts` is null when the Tracker could not read them, and absent when it cannot count or the file is older. `pull` and `repo` are set only by `nightjar ui`'s own read: `pull` when the Feature has an open pull request, `repo` when its `**Repo:**` line names one, as written there, else the repo it lives in where the Tracker reads many (`owner/name#N` ids, docs/adr/0026).
export interface Queued extends Named {
	readonly ticketCounts?: TicketCounts | null;
	readonly pull?: FeaturePull;
	readonly repo?: string;
}

// A Feature or Ticket that carries needs info or needs a person; counts only on a Feature.
export interface WaitingItem extends Named {
	readonly kind: 'feature' | 'ticket';
	readonly why: string;
	readonly ticketCounts?: TicketCounts | null;
	// the Feature a Ticket belongs to; older files lack it
	readonly feature?: string;
	// a Feature's open pull request, as on Queued
	readonly pull?: FeaturePull;
	// the repo a Feature builds in, as on Queued; read by the page, never written to status.json
	readonly repo?: string;
	// why and what to do, as the Feature's Status note on the Tracker says it; read by the page, never written to status.json
	readonly note?: HandBack;
}

export interface WaitingOnYou {
	readonly items: WaitingItem[];
	// true while the Tracker cannot list Features, so items holds only the current Feature's Tickets
	readonly trackerCannotList: boolean;
}

// What a Slot's piece of work waits for before a command of its own runs (src/check-wait.ts)
export interface CheckWait {
	// what it waits to run: the check, a Base run, a Proof run or the Verifier's specs
	readonly run: 'check' | 'baseRun' | 'proofRun' | 'verifier';
	// a Turn of the run's, the repo's base worktree, or another build's Base run of the same base commit
	readonly on: 'turn' | 'worktree' | 'baseRun';
	// how many wait ahead of it for a Turn, 0 when it is next; only while `on` is `turn`
	readonly ahead?: number;
	// when it began to wait
	readonly since: string;
	// the wait as every view says it, written here as the status line's plugin can run no code of Nightjar's
	readonly words: string;
}

// One Slot's piece of work: a Feature's build, a Pull-check fix or a Feedback round.
export interface Building {
	readonly kind: 'building';
	readonly feature: string;
	// the Feature's title; older files lack it
	readonly title?: string;
	// null while the Feature is set up and reviewed, and during a Step that runs after all Tickets
	readonly ticket: string | null;
	readonly step:
		| 'setup'
		| 'build'
		| 'quick'
		| 'rerun'
		| 'fix'
		| 'proof'
		| 'review'
		| 'step'
		| 'pullChecks'
		| 'conflicts'
		| 'feedback'
		| 'reviewRound'
		| 'preflight'
		| 'verify';
	// a build's question round, a Quick round or a fix round, of how many there may be (none for the flake re-run of the check, which is no round); for a Pull-check fix or a Conflict fix, its round of the pull request's; for a Review round, its round of the build's
	readonly round: number | null;
	readonly rounds: number | null;
	readonly session: string | null;
	// the login of the run's Login pool that Session runs on, by its entry in the pool; absent without a pool, before the Session starts and in older files
	readonly login?: string;
	// set while a Session is tried again after a Passing fault: its Try, of how many
	readonly retry?: { readonly attempt: number; readonly of: number };
	// when the step began
	readonly startedAt: string;
	// when the Feature's build began, which every step keeps; older files lack it
	readonly featureStartedAt?: string;
	// the Feature's open Tickets at planning plus those built on the branch; older files lack it
	readonly tickets?: TicketProgress[];
	// the Feature's Workflow and its Steps, in factory.json's order, at their points; absent with no Workflow and in older files
	readonly workflow?: WorkflowShown;
	// the name of the Step whose round runs now, while `step` is `step`; older files lack it
	readonly stepName?: string;
	// set while the piece of work waits to run a command; absent once the command starts, and in older files
	readonly wait?: CheckWait;
	// when its last such wait ended, which counts as a sign of life; absent before it ever waited, and in older files
	readonly waitedUntil?: string;
}

// A Workflow as a build shows it: its name and its Steps' names, each at its point
export interface WorkflowShown {
	readonly name: string;
	readonly steps: readonly {
		readonly name: string;
		readonly point: 'afterEachTicket' | 'afterAllTickets';
		// for a Step with an `until`, the most rounds it may run; older files lack it
		readonly rounds?: number;
	}[];
}

// A Pause as data, beside its words: the limit, its window and fill where known, the limit's reset (an ISO time, null when it gave none) and the work it kept. A Pause that is no limit's (an API key in use) has none of it, and so does a file from before Nightjar wrote it.
export type PauseDetail = Partial<PauseData>;

// Why the run is paused: its words, and until when the run tries again (null when that is not known).
export type PauseState = { readonly why: string; readonly until: string | null } & PauseDetail;

export type Doing =
	| { readonly kind: 'idle'; readonly nextPollAt: string }
	| Building
	| ({ readonly kind: 'paused' } & PauseState)
	| { readonly kind: 'off' };

// What the run as a whole is doing: `paused` holds while Sessions still run, `building` when at least one Slot is busy and the run is not paused.
export type RunState = 'idle' | 'paused' | 'building' | 'off';

// One Open issue (GLOSSARY.md): an issue the last Review of a build raised that no Review round answered, as the build recorded it when it handed the Feature back for its Review.
export interface OpenIssue {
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

// One Choice of a person's Open issue, as the build recorded it (GLOSSARY.md, Choice)
export interface OpenChoice {
	readonly letter: string;
	readonly label: string;
	// one sentence on what follows from it
	readonly consequence: string;
	readonly recommended: boolean;
}

// The Review rounds a build ran, of the `review.fixRounds` it may run.
export interface ReviewRounds {
	readonly used: number;
	readonly limit: number;
}

// What a build records when it hands a Feature back because its Review still asks for changes (its Review rounds ran out, one was thrown away, or the Review left a person's issues). Every field is optional: older files lack them, and the page never reads the pull request body for them.
export interface HandedReview {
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

// What a build records when it hands a Feature back with Tickets that wait on Blocking Features (GLOSSARY.md), so the page tells it apart from other needs info hand-backs. Older files, and every other hand-back, lack it.
export interface HandedBlocked {
	// each Blocking Feature's id, once, or the blocker's own id when it has no Feature or the Tracker cannot tell
	readonly blocking?: readonly string[];
}

// A Tripwire a Hand-back step points at: its file, and the file's content id (git's blob id) at the head the build pushed, null for a file the branch deleted.
export interface SteppedTripwire {
	readonly file: string;
	readonly content: string | null;
}

// One Hand-back step (GLOSSARY.md): one move a hand-back asks of a person, with its Cause and what it points at. A hand-back carries its steps in the fixed order of `STEP_RANK` (src/cause.ts), and the first one's Cause is the hand-back's.
export interface HandBackStep {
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

// What a hand-back records of every move it asks, in order (GLOSSARY.md: Hand-back step). The hand-back at the end of a build records it; older files, and the hand-backs that record none (a Ticket's, the Preflight's), lack it, and a reader takes such a hand-back as one step of its Cause (`stepsOf`, src/cause.ts).
export interface HandedSteps {
	readonly steps?: readonly HandBackStep[];
}

export type Happened =
	| { readonly kind: 'built'; readonly feature: string; readonly ticket: string }
	| ({
			readonly kind: 'needs-info';
			readonly feature: string;
			readonly ticket: string | null;
			readonly why: string;
			// the Next step lines of the Tracker comment; older files lack it
			readonly next?: readonly string[];
			// why the build handed it back (cause.ts); older files lack it, and a reader takes that as unknown
			readonly cause?: Cause;
	  } & HandedReview &
			HandedBlocked &
			HandedSteps)
	| {
			readonly kind: 'failed';
			readonly feature: string;
			// the Feature's title, for a view's list of outcomes; older files and a run by id lack it
			readonly title?: string;
			readonly why: string;
			// the Next step lines of the Tracker comment; older files lack it
			readonly next?: readonly string[];
			// when the Feature's build began; older files and a fault outside a build lack it
			readonly startedAt?: string;
			// the fault's Cause (cause.ts): a passing fault, a machine problem, or unknown; older files lack it
			readonly cause?: Cause;
	  }
	| {
			readonly kind: 'pull';
			readonly feature: string;
			readonly title?: string;
			readonly url: string;
			// when the Feature's build began; older files lack it
			readonly startedAt?: string;
			// the Feature's Tickets the branch holds, of all its Tickets; older files lack it
			readonly tickets?: { readonly built: number; readonly total: number };
	  }
	// newer Nightjar code: `commit` is the newer version, or the commit of a linked checkout
	| { readonly kind: 'stale'; readonly commit: string };

export type Event = Happened & { readonly seq: number; readonly at: string };

// Why Nightjar last handed a Feature, or one of its Tickets, to a person, and the Next step its comment gave.
export interface HandBack extends HandedReview, HandedBlocked, HandedSteps {
	readonly feature: string;
	// null when the Feature itself was handed back
	readonly ticket: string | null;
	readonly why: string;
	// absent when the comment gave none
	readonly next?: readonly string[];
	// why it was handed back (cause.ts); absent in older files and notes, which a reader takes as unknown
	readonly cause?: Cause;
	readonly at: string;
}

// The Tracker account a run is signed in as; `id` is null where the Tracker gave only a name.
export interface TrackerAccount {
	readonly name: string;
	readonly id: string | null;
}

// The Claude account a run's Sessions bill, as Claude Code names it: `known` by its email and organization (null where Claude gave none), `token` for a saved token, whose account Claude does not name, or `unknown` where Claude names no email, as an older one does.
export type ClaudeAccount =
	| { readonly kind: 'known'; readonly email: string; readonly organization: string | null }
	| { readonly kind: 'token' }
	| { readonly kind: 'unknown' };

// A profile a person could go on with while a Pause holds the run: what `--profile` takes for it, its account, and when the Pause its own config folder holds ends (an ISO time, null with none).
export interface PauseProfile {
	readonly name: string;
	readonly account: ClaudeAccount;
	readonly pausedUntil: string | null;
}

// Whose limit the run's Pause is on, and the signed-in profiles on another account; `profiles` is absent until the run has asked them, and on a run that bills the API key, which asks none.
export interface PauseAccount {
	readonly account: ClaudeAccount;
	readonly profiles?: readonly PauseProfile[];
	// true on a Pause of the whole Login pool, which is on the limit of each of its logins; `account` is then the one that is free first
	readonly pool?: boolean;
}

// One login of a run's Login pool: its entry in the person's `profiles`, the path of the file its Pause is kept in (first), with those of the entries signed in to the same account, and its account.
export interface RunLoginAt {
	readonly name: string;
	readonly paths: readonly string[];
	readonly account: ClaudeAccount;
	// true once a Session of the run found it signed out: the run starts no more Sessions on it, and its Pause no longer counts
	readonly signedOut?: boolean;
	// true on a login that was signed out as the run started, so the run never had it: its Pause says nothing of the run's
	readonly fromStart?: boolean;
	// the Pause that holds it: the limit, its usage window where known, and when it ends (an ISO time); null while it is free, and absent in older files
	readonly pause?: Pick<PausedLogin, 'limit' | 'window' | 'until'> | null;
}

// The command-line flags a run was started with that win over Your settings (docs/adr/0067), each by the flag's name
export interface RunFlags {
	readonly parallel?: number;
	readonly poll?: number;
	readonly profile?: string;
}

// The settings a run takes only as it starts, as the person's file gave them then; a key the file left out is left out
export interface StartSettings {
	readonly profile?: string;
	readonly profiles?: readonly string[];
	readonly assignee?: string;
	readonly app?: { readonly id: number; readonly keyFile: string };
}

export interface Status {
	// the format of .factory/; a file without it is format 1
	readonly format?: number;
	// the account the run is signed in as, written when it starts and kept on every rewrite; absent in older files and when the read failed. It keeps this key and shape in every future format (docs/adr/0015).
	readonly trackerAccount?: TrackerAccount;
	// the Claude account the run's Sessions bill, read once as it starts and kept on every rewrite; absent on a run that bills the API key, and in older files. It stays on the person's machine: nothing that writes to the Tracker, the Code host, the Logbook or a Case file reads it.
	readonly claudeAccount?: ClaudeAccount;
	// a one-way fingerprint of the saved token the run's Sessions use, never the token, so the page can tell whether a stored Pause is that token's (docs/adr/0075); absent on a run whose account is known or that has no token, and in older files
	readonly tokenFingerprint?: string;
	// the Claude login the run's Sessions use, by the path of the file its Pause is kept in, which `--profile` picks: a reader of a run that is going reads the login's Pause there, not in the person's own login (docs/adr/0075); absent in older files
	readonly login?: string;
	// the logins of the run's Login pool, in the pool's order, each with its Pause or that it is free (docs/adr/0076): written by a run whose pool has several entries, one login where they are all one account, and absent on any other and in older files. It names accounts, so it stays on the person's machine as `claudeAccount` does.
	readonly pool?: readonly RunLoginAt[];
	readonly at: string;
	readonly pid: number;
	readonly spentTodayUsd: number;
	// the Daily limit, Usage reserve, paid overage, Slots and Turns here are those in force now: a --watch run picks up a change of Your settings (docs/adr/0067)
	readonly dailyUsd: number;
	// the person's Usage reserve in percent, written when one is kept; older files and runs with none lack it
	readonly usageReserve?: number;
	// true when the person's `useOverage` lets the run spend past the plan into paid overage; older files and runs without it lack it
	readonly useOverage?: boolean;
	// the latest reading of a limit event that said the run spends past the plan, while `useOverage` lets it; the run drops it once the window resets, or on a Login pool once its Sessions start on a free login again. Older files lack it.
	readonly spendingOverage?: LimitWarning;
	// the run's number of Slots; older files lack it
	readonly slots?: number;
	// the run's number of Turns: how many checks it runs at once; older files lack it
	readonly turns?: number;
	// why the person's config.json does not load, while it does not and the run goes on with the last settings that did; absent once it loads, and in older files
	readonly settingsFault?: string;
	// the flags the run was started with that win over Your settings; absent with none, and in older files
	readonly flags?: RunFlags;
	// what the run started with of the settings it takes only then; absent in older files
	readonly startedWith?: StartSettings;
	// what this repo's factory.json gave each Repo setting as the run started, which the Settings page holds a merged change against (`repoStart` in src/repo-settings.ts); written for the Home repo, whose file the run reads only then, and absent in older files
	readonly factoryAtStart?: Readonly<Record<string, string | number | boolean | readonly string[]>>;
	// the oldest build when any Slot is busy, so a reader of an older file still reads a newer one; else the run's own state
	readonly doing: Doing;
	// the run's state; older files lack it
	readonly run?: RunState;
	// one entry per busy Slot, oldest first; older files lack it, and then `doing` is the one build
	readonly builds?: Building[];
	// why the run is paused and until when (null when the reset time is unknown), while `run` is `paused`; builds may still run
	readonly pause?: PauseState;
	// whose limit that Pause is on and the profiles to go on with, while it is on a limit of a Claude login; absent on any other Pause and in older files. It is kept apart from `pause`, whose words reach the Tracker and the Logbook, and stays on the person's machine as `claudeAccount` does.
	readonly pauseAccount?: PauseAccount;
	// the latest `allowed_warning` reading of each usage window, which the run keeps across restarts until the window resets; older files lack it
	readonly warnings?: LimitWarning[];
	// the last ten, oldest first; a reader toasts each seq it has not seen
	readonly recent: Event[];
	// the last hand-back of each Feature and Ticket, oldest first, kept after `recent` moves on; older files lack it
	readonly handedBack?: HandBack[];
	// true under --watch, whose next poll comes when the Feature being built ends; older files lack it
	readonly watching?: boolean;
	// the version or commit of newer Nightjar code than the one running; older files lack it
	readonly codeMoved?: string | null;
	// the Features waiting to be built, oldest first, the current one not among them; older files lack it
	readonly queue?: Queued[];
	readonly waitingOnYou?: WaitingOnYou;
	// when queue and waitingOnYou were last refreshed: between Features and on each idle poll, never mid-build
	readonly refreshedAt?: string;
}
