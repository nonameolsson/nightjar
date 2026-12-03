// @nonameolsson/nightjar/run: a client's read of a repo's run state (docs/adr/0015), projected from the reader the page uses. It loads no Adapter.
import { readFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { loadConfig, type Config } from './config.js';
import { watchFactory } from './factory-watch.js';
import type { LimitWarning, PauseLimit, PauseWindow, PauseWork } from './limit.js';
import { why } from './say.js';
import type { SignalNames } from './signals.js';
import { pidAlive, readFactory, type BuildView, type FactoryView } from './status-reader.js';
import { readStatus, statusPath, type Building } from './status.js';
import { buildViews, pauseOf, running } from './view-text.js';

export type { SignalNames } from './signals.js';
// A Pause and a warning in Nightjar's words, from the data the view holds (docs/adr/0019): the terminal, the Status note, the Logbook and `nightjar ui` say them with these, so a client says them the same.
export { pauseWords, warningWords } from './limit.js';
export type { LimitWarning, PauseData, PauseLimit, PauseWindow, PauseWork } from './limit.js';

// The one format of .factory/ this reader knows; a status.json that names none is in it.
const FORMAT = 1;

// A Feature or Ticket by its id, and its title where the run wrote one.
export interface RunItem {
	readonly id: string;
	readonly title: string | null;
}

// Why the run is paused. `why` is the Pause in Nightjar's words as the run said them when it paused, and `until` is when the run tries again, null when that is not known. The rest is the Pause as data, null where the run did not say (a Pause that is no limit's, or a file from before Nightjar wrote it): which limit, its window and fill, the limit's own reset (an ISO time) and the work it cut off. With a `limit`, `pauseWords` says it again from this data, with "from now" counted from the client's own clock.
export interface RunPause {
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
}

// Whether a run is alive: `never` with no status.json; `stopped` when its process is dead, whatever the file last said; else the run's own state. `wroteAt` is when the run last wrote.
export type RunLife =
	| { readonly state: 'never' }
	| { readonly state: 'stopped' | 'idle' | 'building' | 'off'; readonly wroteAt: string }
	| {
			readonly state: 'paused';
			readonly wroteAt: string;
			readonly pause: RunPause;
	  };

// The kind of work a busy Slot's Session does, in Nightjar's words, not the build loop's.
export type SlotKind =
	| 'setup'
	| 'preflight'
	| 'build'
	| 'quickRound'
	| 'checkRerun'
	| 'fixRound'
	| 'stepRound'
	| 'review'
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
	step: 'stepRound',
	review: 'review',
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
	// set while the Session is tried again after a passing fault: its try, of how many
	readonly retry: { readonly attempt: number; readonly of: number } | null;
	readonly sessionStartedAt: string;
	// the last readable lines of the Session, oldest first
	readonly tail: readonly string[];
	// what the Feature's Sessions have cost since its build began
	readonly featureCostUsd: number;
}

export interface RunSpend {
	// what the run had spent today when it last wrote; 0 with no run yet
	readonly todayUsd: number;
	// the daily limit the run holds to; null with no run yet
	readonly dailyUsd: number | null;
	readonly ticketsBuiltToday: number;
	// the median time a Ticket's build took; null with none recorded
	readonly medianTicketMs: number | null;
}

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
	readonly configuration: RunConfiguration;
	// the account the run is signed in as; the last run's when none is alive; null in a file that has none
	readonly trackerAccount: TrackerAccount | null;
	// the latest warning reading of each usage window the run read from a Session before it was full, until that window resets; none in a file from before Nightjar wrote them
	readonly warnings: readonly LimitWarning[];
}

// A .factory/ written in a format this reader does not know, by a newer Nightjar.
export interface UnsupportedRun {
	readonly supported: false;
	readonly format: number;
	readonly configuration: RunConfiguration;
	// null when the run wrote none
	readonly trackerAccount: TrackerAccount | null;
}

export type RunRead = RunView | UnsupportedRun;

export interface RunReadOptions {
	// whether a process is alive; the run's pid is checked by default
	readonly alive?: (pid: number) => boolean;
	readonly now?: () => Date;
}

// The run state of the repo at `root`, the folder that holds factory.json and .factory/, read whether or not a run is up. It never throws.
export function readRun(root: string, options: RunReadOptions = {}): RunRead {
	const configuration = configurationOf(root);
	const { format, trackerAccount } = headerOf(root);
	if (format !== FORMAT) return { supported: false, format, configuration, trackerAccount };
	return {
		supported: true,
		format,
		...project(factoryOf(root, options)),
		configuration,
		trackerAccount
	};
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
	const watch = watchFactory(root, look);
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
		return { format: FORMAT, trackerAccount: null };
	}
	if (typeof value !== 'object' || value === null) return { format: FORMAT, trackerAccount: null };
	const format = 'format' in value ? (typeof value.format === 'number' ? value.format : 0) : FORMAT;
	return {
		format,
		trackerAccount: 'trackerAccount' in value ? accountOf(value.trackerAccount) : null
	};
}

// A written account is a name and an id that is a string or null; anything else is none, never a fault.
function accountOf(value: unknown): TrackerAccount | null {
	if (typeof value !== 'object' || value === null) return null;
	const { name, id } = value as { name?: unknown; id?: unknown };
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

function lifeOf(view: FactoryView): RunLife {
	const { status } = view;
	if (status === null) return { state: 'never' };
	const wroteAt = status.at;
	if (view.stopped) return { state: 'stopped', wroteAt };
	const pause = pauseOf(view);
	// an older file has no `run`: its `doing` says the run's state
	const own = status.run ?? status.doing.kind;
	if (pause !== null || own === 'paused')
		return {
			state: 'paused',
			wroteAt,
			pause: {
				why: pause?.why ?? '',
				until: pause?.until ?? null,
				limit: pause?.limit ?? null,
				window: pause?.window ?? null,
				fill: pause?.fill ?? null,
				reset: pause?.reset ?? null,
				work: pause?.work ?? null,
				...(typeof pause?.usd === 'number' ? { usd: pause.usd } : {})
			}
		};
	return { state: own, wroteAt };
}

// The warnings a file holds, each as written; one that is not a reading with a time it was read is left out, never a fault.
function warningsOf(value: unknown): readonly LimitWarning[] {
	if (!Array.isArray(value)) return [];
	return value.flatMap((w: unknown) => {
		if (typeof w !== 'object' || w === null) return [];
		const { window, fill, resetsAt, readAt } = w as Record<string, unknown>;
		if (typeof readAt !== 'string') return [];
		return [
			{
				window: window === 'fiveHour' || window === 'weekly' ? window : null,
				fill: typeof fill === 'number' ? fill : null,
				resetsAt: typeof resetsAt === 'number' ? resetsAt : null,
				readAt
			}
		];
	});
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
		sessionStartedAt: build.startedAt,
		tail: [...tail],
		featureCostUsd: costUsd
	};
}

function project(
	view: FactoryView
): Omit<RunView, 'supported' | 'format' | 'configuration' | 'trackerAccount'> {
	const { status } = view;
	return {
		run: lifeOf(view),
		warnings: warningsOf(status?.warnings),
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
