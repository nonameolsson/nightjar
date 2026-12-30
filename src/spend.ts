// The Spend module: records each Session's cost and answers whether the day is over and whether work may spend more.

import type { PreflightAnswer, ReviewAxis } from './prompt.js';

// The kinds of a build's work: 'quick' is a Quick round, which like a fix round resumes the Session of the work; 'proof' is a Ticket's Proof round, which resumes its Session too, with the fix rounds after it; 'pullChecks' is a Pull-check fix round, 'conflicts' a Conflict fix, 'feedback' a Feedback round and 'reviewRound' a Review round, each with its check's own fix rounds; 'preflight' is the Preflight, before the first Ticket; 'verify' is the Verifier, before the Review; 'judge' is the judge that picks among a Ticket's green Takes (docs/adr/0027).
type BuildStep =
	| 'build'
	| 'quick'
	| 'fix'
	| 'proof'
	| 'judge'
	| 'review'
	| 'step'
	| 'pullChecks'
	| 'conflicts'
	| 'feedback'
	| 'reviewRound'
	| 'preflight'
	| 'verify';

// What one model did in a Session: its tokens and its share of the Session's dollars.
export interface ModelUsage {
	readonly model: string;
	readonly inputTokens: number;
	readonly outputTokens: number;
	readonly cacheReadTokens: number;
	readonly cacheWriteTokens: number;
	readonly costUsd: number;
}

// The `models`, `refused`, `effort` and `login` a ledger line gets from a Session's outcome, each only when the Session had it.
export const sessionFactsOf = (from: {
	readonly models?: readonly ModelUsage[] | undefined;
	readonly refused?: readonly string[] | undefined;
	readonly effort?: string | undefined;
	readonly login?: string | undefined;
}): {
	readonly models?: readonly ModelUsage[];
	readonly refused?: readonly string[];
	readonly effort?: string;
	readonly login?: string;
} => ({
	...(from.models === undefined ? {} : { models: from.models }),
	...(from.refused === undefined ? {} : { refused: from.refused }),
	...(from.effort === undefined ? {} : { effort: from.effort }),
	...(from.login === undefined ? {} : { login: from.login })
});

// How a Session ended, as the ledger records it beside the outcome's words (docs/adr/0030), so no reader has to match them: `done` is any end that is none of the others (built, a verdict, a round that fixed, a proposal); `questions` a Session that asked instead of building; `gaveUp` a fix or a merge that gave up or was blocked.
export const SESSION_ENDS = ['done', 'failed', 'paused', 'stopped', 'questions', 'gaveUp'] as const;
export type SessionEnd = (typeof SESSION_ENDS)[number];

// How a Session ended, read from its ledger line: the line's `end`, and only for a line written before it had one, the words of its outcome. This is the one place those words are read (docs/adr/0030): the Measures, the Retro, the build stages and the fold all ask it, so a line reads the same everywhere.
export function sessionEndOf(line: {
	readonly outcome: string;
	readonly failure?: 'passing' | 'budget' | 'lasting' | undefined;
	readonly end?: SessionEnd | undefined;
}): SessionEnd {
	if (line.end !== undefined) return line.end;
	const o = line.outcome;
	if (o.includes('stopped by a person')) return 'stopped';
	if (/(^|: )paused: /.test(o)) return 'paused';
	if (line.failure !== undefined || /\bfailed\b/.test(o)) return 'failed';
	if (/^questions\b/.test(o)) return 'questions';
	if (/\bgave up\b|\bblocked\b/.test(o)) return 'gaveUp';
	return 'done';
}

// What a Session ran under, as its ledger line records it for the Measures to compare (src/fingerprint.ts).
export interface Fingerprint {
	// --model, else factory.json's, else `default`; the effort likewise
	readonly model: string;
	readonly effort: string;
	// the model and effort factory.json gives the Review, the Preflight and the Verifier in their place, by key (`review.model`); one a flag overrides is left out, as it is not used
	readonly own?: Readonly<Record<string, string>>;
	// the Feature's Workflow and a hash of what it says; absent on none, and when a prompt file it names could not be read
	readonly workflow?: { readonly name: string; readonly hash: string };
	// a hash of each guidance file the base branch holds, by its path, the skills folders together as `skills`; absent when the base could not be read
	readonly guidance?: Readonly<Record<string, string>>;
	// Nightjar's version
	readonly nightjar: string;
}

// One Session's line in the ledger.
export interface Entry {
	readonly at: string;
	readonly repo: string;
	readonly feature: string;
	readonly ticket: string | null;
	readonly branch: string;
	// 'retro' is a Retro, 'survey' a Survey and 'shortlist' a Shortlist, which work on no Feature, so their feature and branch are empty; 'explore' is an Exploration, whose feature is the issue it explored and whose branch is empty
	readonly step: BuildStep | 'retro' | 'survey' | 'shortlist' | 'explore';
	readonly session: string;
	readonly costUsd: number;
	readonly outcome: string;
	// how the session ended, as structure; older lines lack it, and a reader of one falls back to the outcome's words
	readonly end?: SessionEnd;
	// why a failed session failed; absent for any other outcome and in older lines
	readonly failure?: 'passing' | 'budget' | 'lasting';
	// how long the session ran, in milliseconds; older lines lack it
	readonly durationMs?: number;
	// the models the session ran on, one entry each; older lines lack it, and so does a session that reported none
	readonly models?: readonly ModelUsage[];
	// each tool call the session's settings refused, as one line (`Bash: npm test`); absent when none was, and in older lines
	readonly refused?: readonly string[];
	// the effort it was started with, or `default` when none was named; older lines lack it
	readonly effort?: string;
	// the login of the person's Login pool it ran on last, by its entry there and never its account; absent without a pool, and in older lines
	readonly login?: string;
	// what a Preflight answered, when it gave an answer; absent for one that gave none and for every other kind
	readonly answer?: PreflightAnswer['answer'];
	// the Review's axis, on a Review's line; older lines lack it
	readonly axis?: ReviewAxis;
	// what it ran under; older lines lack it
	readonly fingerprint?: Fingerprint;
}

// A Retro's, a Survey's or a Shortlist's step: a Session that works on no Feature, so its line names none and no Feature's total holds it.
export const onNoFeature = (step: Entry['step']): step is 'retro' | 'survey' | 'shortlist' =>
	step === 'retro' || step === 'survey' || step === 'shortlist';

// A ledger line as a piece of work gives it: the run adds where and when. A Retro's line goes through the Session runner too, though no build runs it; a Survey and a Shortlist write their own.
export interface LogEntry extends Omit<
	Entry,
	'at' | 'repo' | 'feature' | 'branch' | 'step' | 'end' | 'fingerprint'
> {
	readonly step: BuildStep | 'retro';
	// every writer that sets an outcome sets how it ended too
	readonly end: SessionEnd;
}

// What a piece of work with a cap may still spend.
export interface Allowance {
	// the dollars left of its cap, which the next Session gets as its budget
	readonly usd: number;
	// whether that is enough for another Session
	readonly enough: boolean;
}

// The cap of a Session that is running, held as spent until the Session ends.
export interface Reservation {
	// gives the cap back, for a Session that spent nothing the ledger will show. Safe to call twice.
	release(): void;
	// gives the cap back and holds what the Session `session` actually spent in its place, until its ledger line is recorded: the line is written after the Session returns, and a Session waiting for room must not start on dollars spent but not yet in the ledger. Safe to call twice.
	settle(session: string, usd: number): void;
}

export interface Spend {
	// adds one Session's line to the ledger
	record(entry: Entry): void;
	// every line recorded, oldest first
	entries(): readonly Entry[];
	// the estimated dollars spent on the local day of `now`
	today(now: Date): number;
	// holds `usd`, the cap of a Session that starts now, as spent until the returned Reservation is released; each running Session holds one
	reserve(usd: number): Reservation;
	// holds `usd`, the cap of a Session about to start, as `reserve` does, when it fits under `dailyUsd` beside today's spend and the caps of the Sessions running; else why it does not, and holds nothing. With no other Session running it always holds, as with one Slot. The check and the hold are one step, so two Slots cannot both pass it on the same dollars.
	hold(usd: number, now: Date, dailyUsd: number): Reservation | string;
	// resolves once a held cap is given back, at once when none is held, or when `signal` aborts: a Session that `hold` turned away waits on it to try again
	freed(signal?: AbortSignal): Promise<void>;
	// why the day is over, once today's spend has reached `dailyUsd`; else null. The caps held do not count: a Session they leave no room for waits for one to be given back, and does not pause the run.
	dayOver(now: Date, dailyUsd: number): string | null;
	// what a piece of work that has spent `spent` of its `cap` may still spend; the day's limit is not its business: a Session the other Slots leave no room for waits where it starts
	allowance(cap: number, spent: number): Allowance;
}

// Where the lines are kept: the file, or memory for a spec.
export interface SpendStore {
	append(entry: Entry): void;
	read(): readonly Entry[];
}

// Less than this is too little for another Session.
const MIN_USD = 1;

const dollars = (n: number) => `$${n.toFixed(2)}`;

export const localDay = (d: Date) =>
	`${String(d.getFullYear())}-${String(d.getMonth() + 1)}-${String(d.getDate())}`;

export function spendOver(store: SpendStore): Spend {
	const today = (now: Date) => {
		const day = localDay(now);
		let sum = 0;
		for (const entry of store.read()) {
			if (localDay(new Date(entry.at)) === day) sum += entry.costUsd;
		}
		return sum;
	};
	// the caps of the Sessions running, each held until its Session ends
	const holds = new Set<{ readonly usd: number }>();
	// what Sessions that ended spent, until their ledger lines are recorded
	const unrecorded: { readonly session: string; readonly usd: number }[] = [];
	const reserved = () => {
		let sum = 0;
		for (const hold of holds) sum += hold.usd;
		for (const spent of unrecorded) sum += spent.usd;
		return sum;
	};
	// the Sessions waiting for a cap to be given back
	const waiting = new Set<() => void>();
	const wakeAll = () => {
		const woken = [...waiting];
		waiting.clear();
		for (const wake of woken) wake();
	};
	const reserve = (usd: number): Reservation => {
		const hold = { usd };
		holds.add(hold);
		return {
			release: () => {
				if (holds.delete(hold)) wakeAll();
			},
			settle: (session, spent) => {
				if (!holds.delete(hold)) return;
				unrecorded.push({ session, usd: spent });
				wakeAll();
			}
		};
	};
	const freed = (signal?: AbortSignal): Promise<void> => {
		if (holds.size === 0 || signal?.aborted === true) return Promise.resolve();
		return new Promise((resolve) => {
			const wake = () => {
				waiting.delete(wake);
				signal?.removeEventListener('abort', wake);
				resolve();
			};
			waiting.add(wake);
			signal?.addEventListener('abort', wake, { once: true });
		});
	};
	// why a Session with a `cap` may not start beside the ones running, or null
	const crowded = (now: Date, dailyUsd: number, cap: number): string | null => {
		const others = reserved();
		const spent = today(now);
		const committed = spent + others;
		if (committed + cap <= dailyUsd) return null;
		const counted = `today's estimated spend, ${dollars(spent)}, plus ${dollars(others)} held for the Sessions running in other Slots`;
		return committed >= dailyUsd
			? `${counted}, reached the daily limit of ${dollars(dailyUsd)}`
			: `${counted} and ${dollars(cap)} for this Session would pass the daily limit of ${dollars(dailyUsd)}`;
	};
	return {
		record: (entry) => {
			store.append(entry);
			const at = unrecorded.findIndex((u) => u.session === entry.session);
			if (at >= 0) unrecorded.splice(at, 1);
		},
		entries: () => store.read(),
		today,
		reserve,
		hold: (usd, now, dailyUsd) => {
			// with no other Session running the day is checked only where work starts, so the pause comes as it does with one Slot
			if (holds.size === 0) return reserve(usd);
			return crowded(now, dailyUsd, usd) ?? reserve(usd);
		},
		freed,
		dayOver: (now, dailyUsd) => {
			const spent = today(now);
			return spent >= dailyUsd
				? `today's estimated spend, ${dollars(spent)}, reached the daily limit of ${dollars(dailyUsd)}`
				: null;
		},
		allowance: (cap, spent) => {
			const usd = cap - spent;
			return { usd, enough: usd >= MIN_USD };
		}
	};
}
