// The Session runner: one Session of any kind of work, from its id to its ledger lines. A Session that ends on a Passing fault gets another Try from the same starting point, after a wait, while the work's money and minutes leave room for it. The Coding agent below it stays one call, one Session.
import type { Failure } from './session.js';
import {
	sessionFactsOf,
	type Allowance,
	type Entry,
	type Fingerprint,
	type LogEntry,
	type ModelUsage
} from './spend.js';

// The wait before the second Try and before the third.
export const RETRY_WAITS_MS = [30_000, 120_000] as const;

// How many Tries a Session gets in all.
export const TRIES = RETRY_WAITS_MS.length + 1;

// Waits `ms`, or until `signal` aborts, for a command that runs no Queue of its own.
export const sleepFor = (ms: number, signal?: AbortSignal): Promise<void> =>
	new Promise<void>((done) => {
		const timer = setTimeout(done, ms);
		signal?.addEventListener(
			'abort',
			() => {
				clearTimeout(timer);
				done();
			},
			{ once: true }
		);
	});

// What every answer of the Coding agent carries, whatever its kind.
export interface Tried {
	readonly kind: string;
	readonly sessionId: string;
	readonly costUsd: number;
	readonly models?: readonly ModelUsage[];
	readonly refused?: readonly string[];
	readonly login?: string;
}

type Failed = Tried & { readonly kind: 'failed'; readonly why: string; readonly failure: Failure };

// A person's Stop during the wait before a Try: no Session ran, so it cost nothing; its ledger line, worded by the work, says it was stopped.
export interface Stopped {
	readonly kind: 'aborted';
	readonly sessionId: string;
	readonly costUsd: 0;
	readonly models?: readonly ModelUsage[];
}

// How each Try's Session starts: a new Session with an id of its own each Try, said on the terminal when `said` words it, the first Try's being `first` when the work already named one; or the Session `sessionId` resumed, the same one each Try.
export type Start =
	| {
			readonly kind: 'fresh';
			readonly said?: (sessionId: string) => string;
			readonly first?: string;
	  }
	| { readonly kind: 'resume'; readonly sessionId: string };

// Where the worktree goes back to between Tries: a commit, a snapshot of uncommitted work, or nowhere, for work that writes nothing.
export type Reset =
	| { readonly to: 'commit'; readonly commit: string }
	| { readonly to: 'snapshot'; readonly mark: string }
	| { readonly to: 'nothing' };

// One Try as the request builder gets it: its Session's id, its budget, the minutes left of the work when it has a deadline, and which Try it is (1 to TRIES).
export interface Try {
	readonly sessionId: string;
	readonly budgetUsd: number;
	readonly minutes?: number;
	readonly attempt: number;
}

// A ledger line's outcome and how the Session ended, and the Preflight's answer where it gave one.
export type Worded = Pick<LogEntry, 'outcome' | 'end'> & Partial<Pick<LogEntry, 'answer'>>;

// What a kind of work hands the runner.
export interface SessionWork<R extends Tried> {
	// the work's name on the terminal: `<name>: <why>; retrying …`
	readonly name: string;
	readonly start: Start;
	readonly reset: Reset;
	// the most every Try together may spend; a retry it leaves no room for is not started
	readonly usd: number;
	// the least another Try needs of what is left of `usd`; the Spend's floor for any Session when left out
	readonly floorUsd?: number;
	// when the work's minutes run out, in epoch milliseconds; a retry the wait would leave no minutes for is not started
	readonly deadline?: number;
	// the ledger line's fixed parts
	readonly line: Pick<LogEntry, 'step' | 'ticket' | 'axis'>;
	// the Coding agent call of one Try
	readonly request: (t: Try) => Promise<R>;
	// marks the work building, as Try `attempt`
	readonly building: (sessionId: string, attempt: number) => void;
	// the ledger outcome of an answer, or of a Stop during the wait before a Try; `retried` when it is a failure another Session of the work follows. Null writes no line, for an answer no Session ran for.
	readonly outcome: (answer: R | Stopped, retried: boolean) => Worded | null;
	// where the work's ledger lines go
	readonly log: (entry: LogEntry) => void;
	// says on the Status note that Try `attempt` is about to start, for work that has a Status note of its own
	readonly retrying?: (attempt: number) => void | Promise<void>;
	// for work that starts again, once, in another new Session when its new Session moved to the next login of the Login pool and could not be resumed there (docs/adr/0076): keeps what the Session `sessionId` left, for `why`, before the worktree goes back; work that only reads has nothing to keep. Left out, the answer says `notResumed` and the caller starts the work again itself.
	readonly again?: (sessionId: string, why: string) => void | Promise<void>;
}

// Why a Session that Claude Code refused to resume was not.
export const NOT_RESUMED = 'Claude Code could not resume it';

// What a round's module hands the run's runner: its work, less what the run adds to every Session (its building mark and its ledger lines).
export type RoundWork<R extends Tried> = Omit<SessionWork<R>, 'building' | 'log'>;

// Runs a round's Session through the Session runner, on the run's seams.
export type RunRound = <R extends Tried>(work: RoundWork<R>) => Promise<Ran<R>>;

// What the runner works with: the run's seams and the worktree it puts back.
export interface Runner {
	readonly newId: () => string;
	readonly say: (line: string) => void;
	readonly sleep: (ms: number, signal?: AbortSignal) => Promise<void>;
	readonly now: () => Date;
	readonly allowance: (cap: number, spent: number) => Allowance;
	readonly signal?: AbortSignal;
	readonly tree: {
		readonly revert: (commit: string) => Promise<void>;
		readonly restore: (mark: string) => Promise<void>;
	};
}

// How the Session ended: the last Try's answer (a failure after more than one Try names each Try's reason), the id the last Try ran under, and what every Try spent together.
export interface Ran<R extends Tried> {
	readonly answer: R | Stopped;
	readonly sessionId: string;
	readonly usd: number;
}

// The kind of a failed answer's failure, read from the answer itself: a Coding agent answer's kinds are a union the runner does not know
const failureOf = (a: Tried | Stopped): Failure | undefined =>
	a.kind === 'failed' &&
	'failure' in a &&
	(a.failure === 'passing' || a.failure === 'budget' || a.failure === 'lasting')
		? a.failure
		: undefined;

const passing = <R extends Tried>(r: R): r is R & Failed => failureOf(r) === 'passing';

const notResumed = (a: Tried): boolean =>
	a.kind === 'failed' && 'notResumed' in a && a.notResumed === true;

// What is left of the minutes before `deadline`, at `at`; nothing for work without one.
const minutesLeft = (at: number, deadline: number | undefined) =>
	deadline === undefined ? undefined : (deadline - at) / 60_000;

// Runs the work's Session, and again after each wait while it ends on a Passing fault and the work's money and minutes leave room; each Try gets its own ledger line. A new Session lost on its way to another login is no Try spent: work with `again` starts over at once.
export async function runSession<R extends Tried>(
	runner: Runner,
	work: SessionWork<R>
): Promise<Ran<R>> {
	const whys: string[] = [];
	let usd = 0;
	const write = (sessionId: string, answer: R | Stopped, retried: boolean) => {
		const worded = work.outcome(answer, retried);
		if (worded === null) return;
		const failure = failureOf(answer);
		work.log({
			...work.line,
			session: sessionId,
			costUsd: answer.costUsd,
			...sessionFactsOf(answer),
			...worded,
			...(failure === undefined ? {} : { failure })
		});
	};
	// whether the work still has the money and, after `wait`, the minutes for another Session
	const room = (wait: number) => {
		const minutes = minutesLeft(runner.now().getTime() + wait, work.deadline);
		const left = work.usd - usd;
		const enough =
			work.floorUsd === undefined ? runner.allowance(left, 0).enough : left >= work.floorUsd;
		return enough && (minutes === undefined || minutes > 0);
	};
	const reset = async () => {
		if (work.reset.to === 'commit') await runner.tree.revert(work.reset.commit);
		if (work.reset.to === 'snapshot') await runner.tree.restore(work.reset.mark);
	};
	let attempt = 1;
	// whether the work started again after a Session that was not resumed, which it does once
	let lost = false;
	for (;;) {
		const { start } = work;
		const sessionId =
			start.kind === 'resume'
				? start.sessionId
				: attempt === 1 && !lost && start.first !== undefined
					? start.first
					: runner.newId();
		if (start.kind === 'fresh' && start.said !== undefined) runner.say(start.said(sessionId));
		work.building(sessionId, attempt);
		const minutes = minutesLeft(runner.now().getTime(), work.deadline);
		const got = await work.request({
			sessionId,
			budgetUsd: work.usd - usd,
			...(minutes === undefined ? {} : { minutes }),
			attempt
		});
		usd += got.costUsd;
		const { again } = work;
		if (again !== undefined && start.kind === 'fresh' && !lost && notResumed(got) && room(0)) {
			lost = true;
			write(sessionId, got, true);
			const why = `Session ${sessionId} was not resumed: ${NOT_RESUMED}`;
			runner.say(`${work.name}: ${why}, starting a new one`);
			await again(sessionId, why);
			await reset();
			continue;
		}
		if (!passing(got)) {
			write(sessionId, got, false);
			return { answer: got, sessionId, usd };
		}
		whys.push(got.why);
		const wait = RETRY_WAITS_MS[attempt - 1];
		if (wait === undefined || !room(wait)) {
			const why =
				whys.length === 1 ? got.why : whys.map((w, i) => `try ${String(i + 1)}: ${w}`).join('; ');
			const answer = { ...got, why };
			write(sessionId, answer, false);
			return { answer, sessionId, usd };
		}
		write(sessionId, got, true);
		runner.say(
			`${work.name}: ${got.why}; retrying after a passing fault, try ${String(attempt + 1)} of ${String(TRIES)}`
		);
		await work.retrying?.(attempt + 1);
		await reset();
		await runner.sleep(wait, runner.signal);
		if (runner.signal?.aborted === true) {
			const stopped: Stopped = { kind: 'aborted', sessionId, costUsd: 0 };
			// the Stop gets its own line, at no cost, worded as the work words a Stop during a Session
			write(sessionId, stopped, false);
			return { answer: stopped, sessionId, usd };
		}
		attempt += 1;
	}
}

// Where a ledger line was written from: the repo, the Feature and its branch, and what the work there runs under.
export interface LedgerPlace {
	readonly repo: string;
	readonly feature: string;
	readonly branch: string;
	readonly fingerprint?: Fingerprint | undefined;
}

// The one place a ledger line is built: a piece of work's line, where it ran, and how long its Session took, from `startedAt` to `at`.
export const ledgerEntry = (
	place: LedgerPlace,
	logged: LogEntry,
	startedAt: Date,
	at: Date
): Entry => {
	const { fingerprint, ...where } = place;
	return {
		at: at.toISOString(),
		...where,
		durationMs: Math.max(0, at.getTime() - startedAt.getTime()),
		...logged,
		...(fingerprint === undefined ? {} : { fingerprint })
	};
};

// Writes a piece of work's ledger lines: each Session's line, timed from when it started.
export interface LedgerWriter {
	// a Session starts now
	readonly started: () => void;
	readonly write: (logged: LogEntry) => void;
}

// The one writer of ledger lines, a build's and a revisit pass's alike: each line is built by `ledgerEntry` at `place` and handed to `record`; a line written with no Session started since the last is timed from that line.
export function ledgerWriter(
	seams: { readonly now: () => Date; readonly record: (entry: Entry) => void },
	place: LedgerPlace
): LedgerWriter {
	let startedAt = seams.now();
	return {
		started: () => {
			startedAt = seams.now();
		},
		write: (logged) => {
			const at = seams.now();
			seams.record(ledgerEntry(place, logged, startedAt, at));
			startedAt = at;
		}
	};
}
