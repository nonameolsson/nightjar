// The Measures tab's data for `nightjar ui`: the ledger, the Logbooks, the Retros' records and the pull states cached under .factory/, and the watch that keeps those pull states read, an hour apart at the most.
import { readBuilds, type Build } from './builds.js';
import type { CodeHost } from './code-host.js';
import { loadConfig } from './config.js';
import { ledgerPath, readEntries } from './ledger.js';
import { everyLogbook } from './logbook-reader.js';
import { measures, openedPulls, withinWindow, type Measures, type PullStates } from './measures.js';
import {
	measuresPath,
	PULL_STATE_DAYS,
	readPullStates,
	refreshPullStates
} from './measures-cache.js';
import { retroMeasures, type RetroMeasures } from './measures-retros.js';
import {
	changeMeasures,
	DEFAULT_WINDOW,
	WINDOW_DAYS,
	windowMeasures,
	type ChangeMeasures,
	type WindowMeasures
} from './measures-window.js';
import { everyRetroRecord } from './retro-record.js';
import { why } from './say.js';
import { readFactory, type FactoryView } from './status-reader.js';
import { TRACKER_EVERY_MS } from './ui-tracker.js';

// The Code host as the Measures hold it: only whether a pull request merged, and its commits.
export type PullStateReader = Pick<CodeHost, 'pullState'>;

// What the watch knows of the Code host.
export interface CodeHostKnown {
	// `unread` until the Code host has been opened; `none` when it has no pullState, `nohost` when the page has no Code host at all
	readonly reader: 'unread' | 'has' | 'none' | 'nohost';
	// why the Code host could not be opened or asked, null when it could
	readonly fault: string | null;
}

const UNREAD: CodeHostKnown = { reader: 'unread', fault: null };

// What the page knows when the Code host it was given cannot say whether a pull request merged.
export const NO_PULL_STATE: CodeHostKnown = { reader: 'none', fault: null };

// What the page knows when it was given no Code host to ask.
export const NO_CODE_HOST: CodeHostKnown = { reader: 'nohost', fault: null };

// What the Measures tab draws: the measures of the last 30 days the Overview names in a line, each window the tab can show, and what is to be said of Autonomy beside them.
export interface MeasuresView {
	readonly measures: Measures;
	// one for each of WINDOW_DAYS, in that order
	readonly windows: readonly WindowMeasures[];
	// each change to the setup the tab lists, the newest first, with the Builds after it beside those before
	readonly changes: readonly ChangeMeasures[];
	// plain text under the measures, or null when there is nothing to say
	readonly note: string | null;
	// the Code host could not be read: what that leaves stale and why, in plain text, which the page puts over the figures with what to do; null when it was read
	readonly fault: string | null;
	// when the Code host was last asked about the pull requests, as an ISO time; null when it never was, or cannot be
	readonly readAt: string | null;
	// each Retro whose Feature merged, before and after, and each whose Feature is not linked
	readonly retros: RetroMeasures;
}

// What a page that does not have the tab open draws of the Measures: the Overview's line, of the one window it reads. The rest is most of the page and of the work of drawing it, so only an open tab brings it.
export interface MeasuresGlance {
	readonly glance: true;
	readonly windows: readonly WindowMeasures[];
}

// Whether the repo's factory.json names a quickCheck, so the page never advises adding one it has; false for a config that cannot be read.
function hasQuickCheck(root: string): boolean {
	try {
		return loadConfig(root).quickCheck !== undefined;
	} catch {
		return false;
	}
}

// Each Feature's title: one its Builds recorded, else the one the page knows, as Lost or reworked names them.
function titlesOf(
	builds: readonly Build[],
	known: ReadonlyMap<string, string> | undefined
): Map<string, string> {
	const found = new Map(known ?? []);
	for (const b of builds) if (b.title !== null && b.title !== '') found.set(b.feature, b.title);
	return found;
}

// The Overview's line of the Measures at `now`, from the reads `measuresView` makes.
export function measuresGlance(
	root: string,
	known: CodeHostKnown,
	now: Date,
	view?: FactoryView,
	titles?: ReadonlyMap<string, string>
): MeasuresGlance {
	const { read, dailyUsd } = readFor(root, known, now, view, titles);
	return { glance: true, windows: [windowMeasures({ ...read, days: DEFAULT_WINDOW, dailyUsd })] };
}

// What every window is measured from.
function readFor(
	root: string,
	known: CodeHostKnown,
	now: Date,
	view: FactoryView | undefined,
	titles: ReadonlyMap<string, string> | undefined
) {
	const cache = readPullStates(measuresPath(root));
	const pullStates: PullStates =
		known.reader === 'none' || known.reader === 'nohost'
			? null
			: new Map(Object.entries(cache?.states ?? {}));
	const factory = view ?? readFactory(root, { now: () => now });
	const read = {
		entries: readEntries(ledgerPath(root)),
		logbooks: everyLogbook(root),
		builds: readBuilds(root, factory, {}),
		pullStates,
		now,
		quickCheck: hasQuickCheck(root),
		...(titles === undefined ? {} : { titles })
	};
	return { read, cache, dailyUsd: factory.status?.dailyUsd ?? null };
}

// The Measures at `now`, read from .factory/ and factory.json alone: the Code host is asked by the watch, never here. `view` is what the page read of status.json, for the Builds and the Daily limit; left out, it is read here. `titles`: each Feature's title as the page knows it, for one whose Builds recorded none.
export function measuresView(
	root: string,
	known: CodeHostKnown,
	now: Date,
	view?: FactoryView,
	titles?: ReadonlyMap<string, string>
): MeasuresView {
	const { read, cache, dailyUsd } = readFor(root, known, now, view, titles);
	const { entries, logbooks, builds, pullStates } = read;
	const result = measures({ entries, logbooks, pullStates, now });
	const windows = WINDOW_DAYS.map((days) => windowMeasures({ ...read, days, dailyUsd }));
	const fault = known.fault ?? cache?.fault;
	let note: string | null = null;
	let faultNote: string | null = null;
	if (result.autonomy.kind === 'unavailable' && known.reader === 'nohost') {
		note =
			'Merges, Autonomy and the spend per merged pull request are not shown: this page has no Code host to ask which pull requests merged.';
	} else if (result.autonomy.kind === 'unavailable') {
		note =
			'Merges, Autonomy and the spend per merged pull request are not shown: this Code host cannot say which pull requests merged.';
	} else if (fault !== undefined) {
		faultNote = `Autonomy may be out of date: could not read the Code host: ${fault}`;
	}
	return {
		measures: result,
		windows,
		changes: changeMeasures(read),
		note,
		fault: faultNote,
		readAt: pullStates === null ? null : (cache?.readAt ?? null),
		retros: retroMeasures({
			records: everyRetroRecord(root),
			logbooks,
			entries,
			pullStates,
			now,
			titles: titlesOf(builds, titles)
		})
	};
}

export interface MeasuresWatchOptions {
	readonly root: string;
	// the Code host, opened on the first call; its `pullState` is absent on a Code host without it
	// undefined when the page has no Code host
	readonly codeHost: () => Promise<PullStateReader | undefined>;
	// told after each look, whether it read the Code host or not
	readonly changed: () => void;
	readonly every?: (ms: number, tick: () => void) => () => void;
	readonly now?: () => Date;
}

export interface MeasuresWatch {
	readonly known: () => CodeHostKnown;
	// the look in flight, done at once when there is none
	readonly looking: () => Promise<void>;
	readonly stop: () => void;
}

const everyMs = (ms: number, tick: () => void) => {
	const timer = setInterval(tick, ms);
	return () => clearInterval(timer);
};

// Looks at once and every minute whether the pull states are due. The look costs a file read; the Code host is asked only when the cache is an hour old, so a page left open reads it once an hour.
export function watchMeasures(o: MeasuresWatchOptions): MeasuresWatch {
	const now = o.now ?? (() => new Date());
	let known: CodeHostKnown = UNREAD;
	let inFlight: Promise<void> | null = null;
	let stopped = false;
	const look = async () => {
		let codeHost: PullStateReader | undefined;
		try {
			codeHost = await o.codeHost();
		} catch (fault) {
			known = { reader: 'unread', fault: why(fault) };
			return;
		}
		if (codeHost === undefined) {
			known = NO_CODE_HOST;
			return;
		}
		const pullState = codeHost.pullState?.bind(codeHost);
		if (pullState === undefined) {
			known = { reader: 'none', fault: null };
			return;
		}
		known = { reader: 'has', fault: null };
		const at = now();
		const opened = openedPulls(readEntries(ledgerPath(o.root)), everyLogbook(o.root));
		const urls = withinWindow(opened, at, PULL_STATE_DAYS).map((p) => p.url);
		try {
			await refreshPullStates({
				path: measuresPath(o.root),
				codeHost: { pullState },
				urls,
				now: at
			});
		} catch (fault) {
			known = { reader: 'has', fault: why(fault) };
		}
	};
	const tick = () => {
		if (inFlight !== null || stopped) return;
		inFlight = look().then(() => {
			inFlight = null;
			if (!stopped) o.changed();
		});
	};
	tick();
	const stopTicks = (o.every ?? everyMs)(TRACKER_EVERY_MS, tick);
	return {
		known: () => known,
		looking: () => inFlight ?? Promise.resolve(),
		stop: () => {
			stopped = true;
			stopTicks();
		}
	};
}
