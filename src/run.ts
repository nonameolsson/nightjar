// @nonameolsson/nightjar/run: a client's read of a repo's run state (docs/adr/0015), projected from the reader the page uses. It loads no Adapter.
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { isDeepStrictEqual } from 'node:util';
import { readBuilds, type BuildKind, type BuildState } from './builds.js';
import type { ConflictFixEnd } from './conflict-work.js';
import { loadConfig, type Config } from './config.js';
import { watchFactory } from './factory-watch.js';
import type { LimitWarning } from './limit.js';
import type { PoolLoginState } from './login-pause.js';
import {
	lifeOf,
	loginPauseOfView,
	settingsFaultOf,
	spendingOverageOf,
	warningsOf,
	type RunLife,
	type RunPause
} from './run-banner.js';
import { recordedRepos, type RecordedRepo } from './repo-record.js';
import { why } from './say.js';
import type { SignalNames } from './signals.js';
import { pidAlive, readFactory, type BuildView, type FactoryView } from './status-reader.js';
import { readStatus, statusPath, type Building } from './status.js';
import type { ClaudeAccount, HandBackStep, HandedReview } from './status-shape.js';
import { buildViews, running } from './view-text.js';

export type { SignalNames } from './signals.js';
// why a Feature was handed to a person, and each Cause's label and move, so a client says it in the page's words
export {
	CAUSES,
	causeOf,
	causeWords,
	type Cause,
	type CauseAct,
	type CauseWords
} from './cause.js';
// A Pause and a warning in Nightjar's words, from the data the view holds (docs/adr/0019): the terminal, the Status note, the Logbook and `nightjar ui` say them with these, so a client says them the same.
export { overageWords, pauseWords, warningWords } from './limit.js';
// What a run says first, a Pause and the warnings before a limit, in those words: the banner `nightjar ui` shows at the top of Today, from the view's `run` and `warnings`.
export { runBanners } from './run-banner.js';
export type { RunBanner, RunLife, RunPause } from './run-banner.js';
export type {
	LimitWarning,
	PauseData,
	PausedLogin,
	PauseLimit,
	PauseWindow,
	PauseWork
} from './limit.js';
export type { RecordedRepo } from './repo-record.js';
// What a build records when its Review still asks for changes (GLOSSARY.md: Open issue): each Open issue, the Review rounds used of the limit, and the draft's head commit and what the Review cost, on a Build's `handed`.
export type { HandedReview, OpenIssue, ReviewRounds } from './status-shape.js';
// The Claude account a run's Sessions bill (GLOSSARY.md: Claude account), on the view's `claudeAccount`. An email and an organization are the person's own: a client shows them on the person's machine only.
export type { ClaudeAccount } from './status-shape.js';
// One login of the Login pool and what it is now (GLOSSARY.md: Login pool), on the view's `pool`.
export type { PoolLoginState } from './login-pause.js';
// Every move a hand-back asks of a person, in order (GLOSSARY.md: Hand-back step): each with its Cause and what it points at, on a Build's `handBackSteps`.
export type { HandBackStep, SteppedTripwire } from './status-shape.js';
// The choices a person has when a Review still asks for changes, each with its label and the one line that says what it starts, in the order to list them for the Open issues (a Session's to fix, or a person's to settle).
export { reviewChoices } from './review-choices.js';
export type { ReviewChoice, ReviewChoiceId } from './review-choices.js';
// the kind of work a Build is (its build from the Go, a Pull-check fix, a Conflict fix, a Feedback round), and where it is or how it ended; `handedBack` is with needs info or needs a person, or a person pushed to its branch first, `draftOpened` with the draft pull request pushed or updated, `stopped` by a person and nothing else, `paused` by a Pause. Whether the draft merged is the Feature's Standing, which no file here holds.
export type { BuildKind, BuildState } from './builds.js';
// What a pull request's Conflict fixes came to (GLOSSARY.md: Conflict work), from a view's `builds`: the fold `nightjar ui` reads, so a client shows the same numbers, in the same words.
export {
	conflictedFiles,
	conflictWork,
	conflictWorkWords,
	latestPullBuilds
} from './conflict-work.js';
export type {
	ConflictBuild,
	ConflictedFile,
	ConflictFixEnd,
	ConflictWork
} from './conflict-work.js';

// The formats of .factory/ this reader knows. A status.json that names none is format 1, the first. Format 2 is the first a run writes with the Builds in this view; a reader that knows only format 1 reads it as unsupported.
const FIRST_FORMAT = 1;
const FORMATS: readonly number[] = [1, 2];

// A Feature or Ticket by its id, and its title where the run wrote one.
export interface RunItem {
	readonly id: string;
	readonly title: string | null;
}

// The kind of work a busy Slot's Session does, in Nightjar's words, not the build loop's.
export type SlotKind =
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

const KINDS: Readonly<Record<Building['step'], SlotKind>> = {
	setup: 'setup',
	preflight: 'preflight',
	build: 'build',
	quick: 'quickRound',
	rerun: 'checkRerun',
	fix: 'fixRound',
	proof: 'proofRound',
	step: 'stepRound',
	review: 'review',
	verify: 'verify',
	reviewRound: 'reviewRound',
	pullChecks: 'pullCheckFix',
	conflicts: 'conflictFix',
	feedback: 'feedbackRound'
};

// One busy Slot, known by its Feature, which is never in two Slots.
export interface BusySlot {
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

// What the run has spent today, of its daily limit, and how fast it builds Tickets.
export interface RunSpend {
	// what the run had spent today when it last wrote; 0 with no run yet
	readonly todayUsd: number;
	// the daily limit the run holds to; null with no run yet
	readonly dailyUsd: number | null;
	readonly ticketsBuiltToday: number;
	// the median time a Ticket's build took; null with none recorded
	readonly medianTicketMs: number | null;
}

// How a build ended: in a draft pull request at `url`, or in a failure, with `why`.
export type BuildOutcome =
	| { readonly kind: 'pull'; readonly url: string }
	| { readonly kind: 'failed'; readonly why: string };

// A build that ended: in a draft pull request, or in a failure.
export interface CompletedBuild {
	readonly feature: RunItem;
	readonly outcome: BuildOutcome;
	readonly finishedAt: string;
	readonly costUsd: number;
	// a pull request's: the Feature's Tickets its branch holds, of all of them; a failure's, or an older pull request's: the Tickets this build built, of a total not known
	readonly tickets: { readonly built: number; readonly total: number | null };
}

// The repo's factory.json resolved with Nightjar's defaults, or what is wrong with it, in Nightjar's words.
export type RunConfiguration =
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

// The Tracker account a run is signed in as; `id` is null where the repo's own Adapter gives only a name.
export interface TrackerAccount {
	readonly name: string;
	readonly id: string | null;
}

// One piece of the run's work on a Feature in this repo (GLOSSARY.md: Build), read from the Feature's Logbook, the ledger and the run's Slots and Queue.
export interface RepoBuild {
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

// A repo's run state, read from a .factory/ in a format this reader knows.
export interface RunView {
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

// A .factory/ written in a format this reader does not know, by a newer Nightjar.
export interface UnsupportedRun {
	readonly supported: false;
	readonly format: number;
	readonly configuration: RunConfiguration;
	// null when the run wrote none
	readonly trackerAccount: TrackerAccount | null;
}

// What `readRun` reads: a run state, or a `.factory/` in a format this reader does not know. Check `supported` first.
export type RunRead = RunView | UnsupportedRun;

// What `readRun` and `watchRun` read with, each the real one by default: a spec or a client sets them to fix the clock or the login.
export interface RunReadOptions {
	// whether a process is alive; the run's pid is checked by default
	readonly alive?: (pid: number) => boolean;
	readonly now?: () => Date;
	// the environment that names the Claude login (`CLAUDE_CONFIG_DIR`, `HOME`) whose Pause is read, as the person's `profile` setting, or each of their `profiles`, then picks; the process's own by default. While a run is going, the Pause of the login or the Login pool that run uses is read instead, where its status.json names it.
	readonly env?: Readonly<Record<string, string | undefined>>;
}

// The run state of the repo at `root`, the folder that holds factory.json and .factory/, read whether or not a run is up. It never throws.
export function readRun(root: string, options: RunReadOptions = {}): RunRead {
	const configuration = configurationOf(root);
	const { format, trackerAccount } = headerOf(root);
	if (!FORMATS.includes(format)) return { supported: false, format, configuration, trackerAccount };
	const view = factoryOf(root, options);
	return {
		supported: true,
		format,
		...project(view),
		builds: buildsOf(root, view, configuration),
		configuration,
		trackerAccount
	};
}

// The repos the person's runs build in (docs/adr/0022), as ~/.nightjar/repos.json records them under `home`, the person's home folder; pass each `root` to readRun or watchRun. None when nothing is recorded.
export function readRepos(home: string = homedir()): RecordedRepo[] {
	return recordedRepos(home);
}

// What a client holds to stop watching.
export interface RunWatch {
	// stops the file watch and the slow look; `onChange` is not called after it
	readonly close: () => void;
}

// Calls `onChange` with the repo's run state once at the start, then whenever it differs by value from the last one sent. A change under .factory/ brings a read within about 50 ms; a look every two seconds catches a run whose process died, and starts the file watch once .factory/ appears. Call `close` to stop; nothing runs after it.
export function watchRun(
	root: string,
	onChange: (read: RunRead) => void,
	options: RunReadOptions = {}
): RunWatch {
	let closed = false;
	let last: RunRead | undefined;
	const look = () => {
		if (closed) return;
		const read = readRun(root, options);
		if (last !== undefined && isDeepStrictEqual(read, last)) return;
		last = read;
		onChange(read);
	};
	const watch = watchFactory(root, look, options.env);
	try {
		look();
	} catch (fault) {
		watch.close();
		throw fault;
	}
	return {
		close: () => {
			closed = true;
			watch.close();
		}
	};
}

// What status.json says of itself in every format: the format it is in, 1 when it names none or there is none to read (one that is no number is no format this reader knows, and reads as 0), and the account the run is signed in as, null when it names none. Both keep their key and shape in every future format.
function headerOf(root: string): { format: number; trackerAccount: TrackerAccount | null } {
	let value: unknown;
	try {
		value = JSON.parse(readFileSync(statusPath(root), 'utf8'));
	} catch {
		return { format: FIRST_FORMAT, trackerAccount: null };
	}
	if (typeof value !== 'object' || value === null)
		return { format: FIRST_FORMAT, trackerAccount: null };
	const format =
		'format' in value ? (typeof value.format === 'number' ? value.format : 0) : FIRST_FORMAT;
	return {
		format,
		trackerAccount: 'trackerAccount' in value ? accountOf(value.trackerAccount) : null
	};
}

// A written account is a name and an id that is a string or null; anything else is none, never a fault.
function accountOf(value: unknown): TrackerAccount | null {
	if (typeof value !== 'object' || value === null) return null;
	const name: unknown = 'name' in value ? value.name : undefined;
	const id: unknown = 'id' in value ? value.id : undefined;
	if (typeof name !== 'string' || name === '') return null;
	return { name, id: typeof id === 'string' ? id : null };
}

function configurationOf(root: string): RunConfiguration {
	let config: Config;
	try {
		config = loadConfig(root);
	} catch (fault) {
		return { ok: false, fault: why(fault) };
	}
	const { tracker } = config;
	const azure = tracker.type === 'azure-devops' ? tracker : null;
	return {
		ok: true,
		signals: { ...config.signals },
		trackerKind: tracker.type,
		featureType: azure?.featureType ?? null,
		organization: azure?.organization ?? null,
		project: azure?.project ?? null,
		workflows: Object.keys(config.workflows ?? {})
	};
}

// The reader's view; should a file fault it anyway, what status.json alone says, with no tails or costs.
function factoryOf(root: string, options: RunReadOptions): FactoryView {
	try {
		return readFactory(root, options);
	} catch {
		const status = readStatus(statusPath(root));
		const stopped = status !== null && !(options.alive ?? pidAlive)(status.pid);
		return { status, stopped, tail: [], completed: [], featureCostUsd: 0, builtToday: 0 };
	}
}

function slotOf({ build, tail, costUsd }: BuildView): BusySlot {
	const ticket = build.ticket;
	return {
		feature: { id: build.feature, title: build.title ?? null },
		ticket:
			ticket === null
				? null
				: { id: ticket, title: build.tickets?.find((t) => t.id === ticket)?.title ?? null },
		kind: KINDS[build.step],
		round: build.round,
		rounds: build.rounds,
		retry: build.retry === undefined ? null : { attempt: build.retry.attempt, of: build.retry.of },
		login: build.login ?? null,
		sessionStartedAt: build.startedAt,
		tail: [...tail],
		featureCostUsd: costUsd
	};
}

// The repo's Builds as a client reads them; none when the files cannot be read.
function buildsOf(root: string, view: FactoryView, configuration: RunConfiguration): RepoBuild[] {
	try {
		const read = readBuilds(root, view, configuration.ok ? { signals: configuration.signals } : {});
		return read.map((b) => ({
			feature: { id: b.feature, title: b.title },
			kind: b.kind,
			state: b.state,
			nth: b.nth,
			startedAt: b.startedAt,
			durationMs: b.durationMs,
			costUsd: b.costUsd,
			...(b.conflictUsd === undefined ? {} : { conflictUsd: b.conflictUsd }),
			...(b.conflictFix === undefined ? {} : { conflictFix: b.conflictFix }),
			base: b.base,
			branch: b.branch,
			lastStep: b.lastStep,
			reason: b.reason,
			...(b.handed === undefined ? {} : { handed: b.handed }),
			...(b.handBackSteps === undefined ? {} : { handBackSteps: b.handBackSteps }),
			pullUrl: b.pullUrl
		}));
	} catch {
		return [];
	}
}

function project(
	view: FactoryView
): Omit<RunView, 'supported' | 'format' | 'builds' | 'configuration' | 'trackerAccount'> {
	const { status } = view;
	return {
		run: lifeOf(view),
		claudeAccount: status?.claudeAccount ?? null,
		warnings: warningsOf(status?.warnings),
		loginPause: loginPauseOfView(view),
		pool: view.pool ?? [],
		usageReserve: typeof status?.usageReserve === 'number' ? status.usageReserve : null,
		useOverage: status?.useOverage === true,
		// a run that has stopped spends nothing
		spendingOverage: view.stopped ? null : spendingOverageOf(status?.spendingOverage),
		settingsFault: running(view) ? settingsFaultOf(status?.settingsFault) : null,
		slots: typeof status?.slots === 'number' ? status.slots : null,
		busySlots: running(view) ? buildViews(view).map(slotOf) : [],
		spend: {
			todayUsd: status?.spentTodayUsd ?? 0,
			dailyUsd: status?.dailyUsd ?? null,
			ticketsBuiltToday: view.builtToday,
			medianTicketMs: view.medianTicketMs ?? null
		},
		completed: view.completed.map(({ event, costUsd, builtTickets }) => ({
			feature: { id: event.feature, title: event.title ?? null },
			outcome:
				event.kind === 'pull'
					? { kind: 'pull', url: event.url }
					: { kind: 'failed', why: event.why },
			finishedAt: event.at,
			costUsd,
			tickets:
				event.kind === 'pull' && event.tickets !== undefined
					? { built: event.tickets.built, total: event.tickets.total }
					: { built: builtTickets ?? 0, total: null }
		}))
	};
}
