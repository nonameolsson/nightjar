// A build that stopped on a passing fault is tried again by the run on its own (docs/adr/0038): the Go goes back on, and the run takes the Feature again no sooner than its next try. The count of passing faults in a row and the time of the next try live in the Feature's local Logbook, as its `retry` entries, so a restarted run on the same machine finds them. One pure judgment over those entries, which the queue reads.
import type { LogbookEntry } from './logbook.js';

// How many tries a build gets in a row when each stops on a passing fault: the one a person's Go started, and the retries after it. The last one's passing fault hands the Feature back with needs info.
export const PASSING_TRIES = 3;

// How long the run waits after the first passing fault before it tries again; each wait after it is WAIT_GROWTH times the one before (5, 15 minutes).
export const FIRST_WAIT_MS = 5 * 60_000;
export const WAIT_GROWTH = 3;

// The wait before the next try, after try `attempt` stopped on a passing fault.
export const waitAfter = (attempt: number): number => FIRST_WAIT_MS * WAIT_GROWTH ** (attempt - 1);

// What follows a passing fault: another try, try `attempt` of `of` was the one that stopped and the next starts no sooner than `until` (an ISO date); or, on the last try, the tries ran out.
export type PassingNext =
	| {
			readonly kind: 'retry';
			readonly attempt: number;
			readonly of: number;
			readonly until: string;
	  }
	| { readonly kind: 'ranOut'; readonly of: number };

// The run put working on the Feature: one take of it, by a build or a revisit pass's fix. A Ticket's is logged with its id.
const tookIt = (e: LogbookEntry) =>
	e.kind === 'signal' && e.signal === 'working' && e.on && e.ticket === undefined;

// The last retry the Feature's Logbook records, and how many times a run took the Feature since.
function lastRetry(entries: readonly LogbookEntry[]) {
	const at = entries.findLastIndex((e) => e.kind === 'retry');
	const entry = entries[at];
	if (entry?.kind !== 'retry') return null;
	return { entry, takes: entries.slice(at + 1).filter(tookIt).length };
}

// The tries that stopped on a passing fault in a row before the build now ending: those of the last retry, while no take of the Feature but this build's came after it. A take that ended any other way, such as a pull request, a hand-back or a pause, resets the count.
export function passingStreak(entries: readonly LogbookEntry[]): number {
	const last = lastRetry(entries);
	return last !== null && last.takes <= 1 ? last.entry.attempt : 0;
}

// What follows a passing fault that stopped the build now ending at `now`: another try after a wait that grows with each, or the tries ran out.
export function passingNext(entries: readonly LogbookEntry[], now: Date): PassingNext {
	const attempt = passingStreak(entries) + 1;
	if (attempt >= PASSING_TRIES) return { kind: 'ranOut', of: PASSING_TRIES };
	const wait = waitAfter(attempt);
	return {
		kind: 'retry',
		attempt,
		of: PASSING_TRIES,
		until: new Date(now.getTime() + wait).toISOString()
	};
}

// When the Feature's next try is, as an ISO date, while the run must not take it before then; null when nothing holds it back: no retry, one whose time has passed, or a take of the Feature since.
export function nextTryOf(entries: readonly LogbookEntry[], now: Date): string | null {
	const last = lastRetry(entries);
	if (last === null || last.takes > 0) return null;
	return Date.parse(last.entry.until) > now.getTime() ? last.entry.until : null;
}

// A Feature waiting for its next try, as the page shows it: the passing fault's first line, the try that comes (`attempt` of `of`) and when it starts, an ISO date.
export interface Retrying {
	readonly why: string;
	readonly attempt: number;
	readonly of: number;
	readonly until: string;
}

// The Feature's wait for its next try after a passing fault, from its Logbook: the retry that holds the run off it, as `nextTryOf` finds it. The try is the one that comes, after the one that stopped. Null when nothing holds the Feature back.
export function retryingOf(entries: readonly LogbookEntry[], now: Date): Retrying | null {
	const until = nextTryOf(entries, now);
	const entry = entries.findLast((e) => e.kind === 'retry');
	if (until === null || entry?.kind !== 'retry') return null;
	return {
		why: entry.why.trim().split('\n')[0] ?? '',
		attempt: entry.attempt + 1,
		of: entry.of,
		until
	};
}
