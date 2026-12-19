// A Step that goes round (a Workflow Step with an `until`, which runs up to its `maxRounds`) as the Logbook map draws it: its rounds, in the order they ran, each with what was left after it, and how the Step ended. Built from the items of the Step's part; the map draws it as columns, as it draws the Review (src/ui-logbook-step-map.ts).
import type { LoggedSession, LogbookItem } from './logbook-reader.js';
import type { LogbookEntry } from './logbook.js';
import type { Building } from './status.js';

// How a round stands: running now; its condition held (`met`) or it left items (`left`); it failed, was paused or stopped; or it ran and the Logbook does not say what it left (`ran`, as a round logged before rounds were).
export type StepRoundState = 'running' | 'met' | 'left' | 'failed' | 'paused' | 'stopped' | 'ran';

export interface StepRoundOf {
	readonly round: number;
	readonly state: StepRoundState;
	// how many items it left, where the Logbook says
	readonly left: number | null;
	// the items it left, each as the Step wrote it
	readonly items: readonly string[];
	readonly sessions: readonly LoggedSession[];
}

// How the Step ended: `inFlight` while a round runs or the next is to come; `done`, `unmet` (every round ran and its condition did not hold) or `undone` as its verdict says; `unsettled` when it ended with no verdict (paused, stopped, a fault).
export type StepEnd =
	| { readonly kind: 'inFlight' }
	| { readonly kind: 'done' | 'unmet' | 'undone' }
	| { readonly kind: 'unsettled' };

// One run of a Step that goes round: the rounds it ran, up to its limit.
export interface StepModel {
	// the most rounds the Step may run; null where neither the Logbook, the status file nor the caller says
	readonly limit: number | null;
	readonly rounds: readonly StepRoundOf[];
	readonly end: StepEnd;
}

export interface StepInputs {
	// the Step's round limit, as the build's Workflow gives it (`buildStarted`'s Steps, or the status file's); undefined for a Step with no `until`, or a Logbook that names none
	readonly limit?: number | undefined;
	// the build now, where it is in this Step: running a round
	readonly live: Building | null;
}

type Mutable<T> = { -readonly [K in keyof T]: T[K] };

// How a round's Session ended, where no entry says what the round left
function endOfSession(session: LoggedSession): StepRoundState {
	if (/stopped by a person/.test(session.outcome)) return 'stopped';
	if (/\bpaused\b/.test(session.outcome)) return 'paused';
	if (/\b(failed|blocked)\b/.test(session.outcome)) return 'failed';
	return 'ran';
}

const isVerdict = (item: LogbookItem): item is { kind: 'decision'; entry: StepVerdict } =>
	item.kind === 'decision' && item.entry.kind === 'stepVerdict';

type StepVerdict = Extract<LogbookEntry, { kind: 'stepVerdict' }>;

// The items of the Step's latest run: after the last verdict where the build is in the Step now or the Step ran again since, else up to and from the verdict before it. A Step after each Ticket runs once for each, all in the one part.
function latestRun(items: readonly LogbookItem[], building: boolean): readonly LogbookItem[] {
	const ends = items.flatMap((item, i) => (isVerdict(item) ? [i] : []));
	const last = ends.at(-1);
	if (last === undefined) return items;
	const after = items.slice(last + 1);
	const ran = after.some(
		(i) =>
			(i.kind === 'session' && i.session.kind === 'step') ||
			(i.kind === 'decision' && i.entry.kind === 'stepRound')
	);
	if (building || ran) return after;
	return items.slice((ends.at(-2) ?? -1) + 1, last + 1);
}

// The model of the Step that went round in `items`, or null for a part that is not one: a Step with no `until` has no limit and logs no round entry.
export function stepOf(items: readonly LogbookItem[], inputs: StepInputs): StepModel | null {
	const { live } = inputs;
	const run = latestRun(items, live !== null);
	const rounds = new Map<number, Mutable<StepRoundOf> & { sessions: LoggedSession[] }>();
	const roundAt = (round: number) => {
		let got = rounds.get(round);
		if (got === undefined) {
			got = { round, state: 'ran', left: null, items: [], sessions: [] };
			rounds.set(round, got);
		}
		return got;
	};
	let limit = inputs.limit ?? null;
	let seen = 0;
	let verdict: StepVerdict | null = null;
	let entries = 0;
	for (const item of run) {
		if (item.kind === 'session' && item.session.kind === 'step') {
			const said = /round (\d+)/.exec(item.session.outcome)?.[1];
			const number = said === undefined ? seen + 1 : Number(said);
			seen = Math.max(seen, number);
			const round = roundAt(number);
			round.sessions.push(item.session);
			// an entry that says what the round left comes after its Session, and settles how it stands
			if (round.left === null) round.state = endOfSession(item.session);
		} else if (item.kind === 'decision' && item.entry.kind === 'stepRound') {
			const e = item.entry;
			entries += 1;
			seen = Math.max(seen, e.round);
			limit = e.rounds;
			Object.assign(roundAt(e.round), {
				state: e.holds ? 'met' : 'left',
				left: e.left.length,
				items: e.left
			});
		} else if (isVerdict(item)) verdict = item.entry;
	}
	// not a Step that goes round: nothing says it has a limit, and it logged no round
	if (limit === null && entries === 0) return null;
	if (live?.step === 'step') {
		const running = live.round ?? seen + 1;
		const now = roundAt(running);
		if (now.left === null) now.state = 'running';
		if (live.rounds !== null) limit = live.rounds;
	}
	const ordered = [...rounds.values()].sort((a, b) => a.round - b.round);
	const lastRound = ordered.at(-1);
	// a Step logged before its rounds were: its verdict says what the last round left
	if (verdict !== null && lastRound?.left === null && lastRound.state === 'ran') {
		Object.assign(lastRound, {
			state: verdict.verdict === 'done' ? 'met' : 'left',
			left: verdict.left.length,
			items: verdict.left
		});
	}
	const end: StepEnd =
		live !== null && verdict === null
			? { kind: 'inFlight' }
			: verdict === null
				? { kind: 'unsettled' }
				: { kind: verdict.verdict };
	return { limit, rounds: ordered, end };
}
