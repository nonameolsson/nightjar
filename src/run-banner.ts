// What a run says first: its Pause and the warning before a limit, as data and in Nightjar's words (docs/adr/0019). `@nonameolsson/nightjar/run` exports `runBanners`, so a client shows what `nightjar ui` shows in the same words; the page calls it too and works out nothing of its own.
import {
	fromNow,
	localTime,
	pauseWords,
	warningWords,
	type LimitWarning,
	type PauseLimit,
	type PauseWindow,
	type PauseWork
} from './limit.js';
import type { FactoryView } from './status-reader.js';
import { pauseOf } from './view-text.js';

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

export function lifeOf(view: FactoryView): RunLife {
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
export function warningsOf(value: unknown): readonly LimitWarning[] {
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

// One thing a run says first: a Pause (the run holds still) or a warning (a window is nearly full, the run goes on).
export interface RunBanner {
	readonly kind: 'pause' | 'warning';
	// in Nightjar's words, ending in a full stop; the times are in the client's local time
	readonly text: string;
}

// A Pause in words. One on a limit is `pauseWords`, said again from its data so "from now" counts from `now`. One that is no limit's, or a file from before Nightjar wrote the data, is the words the run gave, with when it goes on.
function pauseText(pause: RunPause, now: Date, zone: string | undefined): string {
	if (pause.limit !== null)
		return pauseWords(
			{
				limit: pause.limit,
				window: pause.window,
				fill: pause.fill,
				reset: pause.reset,
				work: pause.work,
				...(pause.usd === undefined ? {} : { usd: pause.usd })
			},
			now,
			zone
		);
	const why = pause.why === '' ? 'The run is paused' : pause.why;
	const said = /[.!?]$/.test(why) ? why : `${why}.`;
	const until = pause.until === null ? null : new Date(pause.until);
	if (until === null || Number.isNaN(until.getTime()) || until.getTime() <= now.getTime())
		return said;
	return `${said} The run goes on at ${localTime(until, now, zone)} (${fromNow(until.getTime() - now.getTime())}).`;
}

// What a run says first, Pause before warnings: its Pause, if it is paused, then the latest reading of each window that is nearly full and has not reset. Nothing while nothing is paused and no warning stands. `now` dates "from now" and "read … ago"; `zone` is an IANA time zone, the machine's by default.
export function runBanners(
	read: { readonly run: RunLife; readonly warnings: readonly LimitWarning[] },
	now: Date,
	zone?: string
): readonly RunBanner[] {
	const banners: RunBanner[] = [];
	if (read.run.state === 'paused')
		banners.push({ kind: 'pause', text: pauseText(read.run.pause, now, zone) });
	for (const warning of read.warnings) {
		// a window that has reset has no reading to warn by
		if (warning.resetsAt !== null && warning.resetsAt * 1000 <= now.getTime()) continue;
		banners.push({ kind: 'warning', text: warningWords(warning, now, zone) });
	}
	return banners;
}

// The banners of a page's own view of `.factory/`, through the same projection `readRun` gives a client, so the page shows what a client shows.
export const bannersOf = (view: FactoryView, now: Date, zone?: string): readonly RunBanner[] =>
	runBanners({ run: lifeOf(view), warnings: warningsOf(view.status?.warnings) }, now, zone);
