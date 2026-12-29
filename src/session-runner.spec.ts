import { describe, expect, it } from 'vitest';
import type { Failure } from './session.js';
import {
	ledgerWriter,
	RETRY_WAITS_MS,
	runSession,
	TRIES,
	type Reset,
	type SessionWork,
	type Start,
	type Try
} from './session-runner.js';
import type { Entry, LogEntry, ModelUsage } from './spend.js';
import { defined } from './fakes/defined.js';
import { memorySpend } from './fakes/spend.js';

type Answer =
	| {
			kind: 'done';
			sessionId: string;
			costUsd: number;
			models?: readonly ModelUsage[];
			login?: string;
	  }
	| {
			kind: 'failed';
			why: string;
			failure: Failure;
			notResumed?: true;
			sessionId: string;
			costUsd: number;
	  }
	| { kind: 'paused'; why: string; resetsAt?: number; sessionId: string; costUsd: number }
	| { kind: 'aborted'; sessionId: string; costUsd: number };

const MODELS: readonly ModelUsage[] = [
	{
		model: 'claude-opus-5-5',
		inputTokens: 10,
		outputTokens: 20,
		cacheReadTokens: 0,
		cacheWriteTokens: 0,
		costUsd: 2
	}
];

// each answer is shaped by the Try's own id, as the Coding agent echoes it
type Scripted = (t: Try) => Answer;
const failed =
	(failure: Failure, why = 'overloaded', costUsd = 1): Scripted =>
	(t) => ({ kind: 'failed', why, failure, sessionId: t.sessionId, costUsd });
// a Session that moved to the next login of the Login pool, where Claude Code refused to resume it
const lost =
	(costUsd = 1): Scripted =>
	(t) => ({
		kind: 'failed',
		why: 'No conversation found',
		failure: 'lasting',
		notResumed: true,
		sessionId: t.sessionId,
		costUsd
	});
const done: Scripted = (t) => ({
	kind: 'done',
	sessionId: t.sessionId,
	costUsd: 2,
	models: MODELS
});

const T0 = Date.parse('2026-06-01T10:00:00Z');

function bench(
	script: Scripted[],
	over: Partial<Pick<SessionWork<Answer>, 'usd' | 'deadline' | 'start' | 'reset'>> & {
		stopInWait?: boolean;
		refused?: Answer['kind'];
		// false for work that starts again by its caller's hand
		again?: boolean;
	} = {}
) {
	let clock = T0;
	let ids = 0;
	const kept: string[] = [];
	const waits: number[] = [];
	const tries: Try[] = [];
	const reverts: string[] = [];
	const restores: string[] = [];
	const lines: LogEntry[] = [];
	const said: string[] = [];
	const building: [string, number][] = [];
	const retrying: number[] = [];
	const stop = new AbortController();
	const run = () =>
		runSession<Answer>(
			{
				newId: () => `s-${String((ids += 1))}`,
				say: (line) => said.push(line),
				sleep: (ms) => {
					waits.push(ms);
					clock += ms;
					if (over.stopInWait === true) stop.abort();
					return Promise.resolve();
				},
				now: () => new Date(clock),
				allowance: (cap, spent) => memorySpend().allowance(cap, spent),
				signal: stop.signal,
				tree: {
					revert: (commit) => {
						reverts.push(`${commit} after ${String(tries.length)}`);
						return Promise.resolve();
					},
					restore: (mark) => {
						restores.push(`${mark} after ${String(tries.length)}`);
						return Promise.resolve();
					}
				}
			},
			{
				name: '#2',
				start: over.start ?? { kind: 'fresh', said: (id) => `#2 Share it: session ${id}` },
				reset: over.reset ?? { to: 'commit', commit: 'c0' },
				usd: over.usd ?? 15,
				...(over.deadline === undefined ? {} : { deadline: over.deadline }),
				line: { step: 'build', ticket: '2' },
				building: (id, attempt) => building.push([id, attempt]),
				request: (t) => {
					tries.push(t);
					const next = script[tries.length - 1];
					if (next === undefined) throw new Error('no more answers');
					// a minute passes in each Session
					clock += 60_000;
					return Promise.resolve(next(t));
				},
				outcome: (answer, retried) =>
					answer.kind === over.refused
						? null
						: answer.kind === 'failed'
							? { outcome: `failed${retried ? ', tried again' : ''}: ${answer.why}`, end: 'failed' }
							: { outcome: answer.kind, end: answer.kind === 'aborted' ? 'stopped' : 'done' },
				log: (entry) => lines.push(entry),
				retrying: (attempt) => {
					retrying.push(attempt);
				},
				...(over.again === false
					? {}
					: {
							// what the Session left is kept before the worktree goes back
							again: (id: string) => {
								kept.push(`${id}, ${String(reverts.length)} reverts`);
							}
						})
			}
		);
	return { run, waits, tries, reverts, restores, lines, said, building, retrying, kept };
}

describe('runSession', () => {
	it('tries a Passing fault again after 30 seconds, then after 2 minutes, three Tries in all', async () => {
		expect([...RETRY_WAITS_MS]).toEqual([30_000, 120_000]);
		expect(TRIES).toBe(3);
		const b = bench([failed('passing'), failed('passing'), done]);
		const ran = await b.run();
		expect(ran.answer).toMatchObject({ kind: 'done', costUsd: 2 });
		expect(b.waits).toEqual([30_000, 120_000]);
		expect(ran.usd).toBe(4);
		// each Try is given what the Tries before it left of the work's money
		expect(b.tries.map((t) => [t.attempt, t.budgetUsd])).toEqual([
			[1, 15],
			[2, 14],
			[3, 13]
		]);
	});

	it('names on its ledger line the login of the pool the Session ran on, and none without a pool', async () => {
		const pooled = bench([(t) => ({ ...done(t), login: 'home' })]);
		await pooled.run();
		expect(pooled.lines.map((l) => l.login)).toEqual(['home']);
		const alone = bench([done]);
		await alone.run();
		expect(alone.lines[0]).not.toHaveProperty('login');
	});

	it('ends on the third Passing fault, naming each Try', async () => {
		const b = bench([failed('passing', 'a'), failed('passing', 'b'), failed('passing', 'c')]);
		const ran = await b.run();
		expect(ran.answer).toMatchObject({
			kind: 'failed',
			failure: 'passing',
			why: 'try 1: a; try 2: b; try 3: c'
		});
		expect(b.waits).toEqual([30_000, 120_000]);
		expect(b.lines.map((l) => l.outcome)).toEqual([
			'failed, tried again: a',
			'failed, tried again: b',
			'failed: try 1: a; try 2: b; try 3: c'
		]);
	});

	it.each([
		['a budget failure', failed('budget')],
		['a lasting failure', failed('lasting')],
		[
			'a pause',
			(t: Try): Answer => ({
				kind: 'paused',
				why: 'the usage limit',
				sessionId: t.sessionId,
				costUsd: 0
			})
		],
		['a Stop', (t: Try): Answer => ({ kind: 'aborted', sessionId: t.sessionId, costUsd: 0 })]
	])('never tries %s again', async (_name, answer) => {
		const b = bench([answer]);
		const ran = await b.run();
		expect(ran.answer).toEqual(answer(defined(b.tries[0])));
		expect(b.waits).toEqual([]);
		expect(b.reverts).toEqual([]);
		expect(b.lines).toHaveLength(1);
	});

	it('starts no retry the money left after a Try has no room for; the failure stands', async () => {
		const b = bench([failed('passing', 'a', 14.5)]);
		const ran = await b.run();
		expect(ran.answer).toMatchObject({ kind: 'failed', why: 'a' });
		expect(b.waits).toEqual([]);
		expect(b.lines.map((l) => [l.outcome, l.failure])).toEqual([['failed: a', 'passing']]);
	});

	it('starts no retry the wait would leave no minutes for; the failure names each Try', async () => {
		// the first Try takes a minute and the wait 30 seconds: two minutes leave room; the second Try ends at 2:30, and its 2-minute wait would pass 3:00
		const b = bench([failed('passing', 'a'), failed('passing', 'b')], {
			deadline: T0 + 3 * 60_000
		});
		const ran = await b.run();
		expect(b.waits).toEqual([30_000]);
		expect(ran.answer).toMatchObject({ kind: 'failed', why: 'try 1: a; try 2: b' });
		expect(b.lines).toHaveLength(2);
	});

	it('gives each Try the minutes left of the work, and none to work without a deadline', async () => {
		const b = bench([failed('passing'), done], { deadline: T0 + 10 * 60_000 });
		await b.run();
		// 10 minutes at first; after a minute's Try and a 30-second wait, 8.5
		expect(b.tries.map((t) => t.minutes)).toEqual([10, 8.5]);
		const free = bench([failed('passing'), done]);
		await free.run();
		expect(free.tries.map((t) => 'minutes' in t)).toEqual([false, false]);
	});

	it('puts the worktree back between Tries, never after the last', async () => {
		const toCommit = bench([failed('passing'), failed('passing'), failed('passing')]);
		await toCommit.run();
		expect(toCommit.reverts).toEqual(['c0 after 1', 'c0 after 2']);
		const toSnapshot = bench([failed('passing'), done], {
			reset: { to: 'snapshot', mark: 'm1' }
		});
		await toSnapshot.run();
		expect(toSnapshot.restores).toEqual(['m1 after 1']);
		expect(toSnapshot.reverts).toEqual([]);
		const nowhere: Reset = { to: 'nothing' };
		const untouched = bench([failed('passing'), done], { reset: nowhere });
		await untouched.run();
		expect([...untouched.reverts, ...untouched.restores]).toEqual([]);
	});

	it('writes one ledger line per Try, with its Session facts and how it ended, and failure: passing on a failed Try', async () => {
		const b = bench([failed('passing', 'overloaded', 0.5), done]);
		await b.run();
		expect(b.lines).toEqual([
			{
				step: 'build',
				ticket: '2',
				session: 's-1',
				costUsd: 0.5,
				outcome: 'failed, tried again: overloaded',
				end: 'failed',
				failure: 'passing'
			},
			{
				step: 'build',
				ticket: '2',
				session: 's-2',
				costUsd: 2,
				models: MODELS,
				outcome: 'done',
				end: 'done'
			}
		]);
	});

	it('writes no line for an answer the work words as none', async () => {
		const b = bench([done], { refused: 'done' });
		await b.run();
		expect(b.lines).toEqual([]);
	});

	it('gives a fresh Try a new id, says it and marks the work building as that Try', async () => {
		const b = bench([failed('passing', 'busy'), done]);
		const ran = await b.run();
		expect(b.tries.map((t) => t.sessionId)).toEqual(['s-1', 's-2']);
		expect(ran.sessionId).toBe('s-2');
		expect(b.building).toEqual([
			['s-1', 1],
			['s-2', 2]
		]);
		expect(b.said).toEqual([
			'#2 Share it: session s-1',
			'#2: busy; retrying after a passing fault, try 2 of 3',
			'#2 Share it: session s-2'
		]);
		expect(b.retrying).toEqual([2]);
	});

	it('runs the first fresh Try under the id the work already named, and each later one under a new id', async () => {
		const start: Start = { kind: 'fresh', first: 'named-1' };
		const b = bench([failed('passing'), failed('passing'), done], { start });
		const ran = await b.run();
		expect(b.tries.map((t) => t.sessionId)).toEqual(['named-1', 's-1', 's-2']);
		expect(ran.sessionId).toBe('s-2');
	});

	it('resumes the same Session in each Try of a resumed one, and hands its id back', async () => {
		const start: Start = { kind: 'resume', sessionId: 'built-1' };
		const b = bench([failed('passing'), done], { start });
		const ran = await b.run();
		expect(b.tries.map((t) => t.sessionId)).toEqual(['built-1', 'built-1']);
		expect(ran.sessionId).toBe('built-1');
		expect(b.said).toEqual(['#2: overloaded; retrying after a passing fault, try 2 of 3']);
	});

	it('starts the work again at once in a new Session when its new one could not be resumed on another login, spending no Try', async () => {
		const start: Start = { kind: 'fresh', first: 'named-1' };
		const b = bench([lost(), failed('passing'), failed('passing'), done], { start });
		const ran = await b.run();
		expect(ran).toMatchObject({ answer: { kind: 'done' }, sessionId: 's-3', usd: 5 });
		expect(b.tries.map((t) => [t.sessionId, t.attempt, t.budgetUsd])).toEqual([
			['named-1', 1, 15],
			['s-1', 1, 14],
			['s-2', 2, 13],
			['s-3', 3, 12]
		]);
		expect(b.waits).toEqual([30_000, 120_000]);
		expect(b.kept).toEqual(['named-1, 0 reverts']);
		expect(b.reverts[0]).toBe('c0 after 1');
		expect(b.lines[0]).toMatchObject({
			session: 'named-1',
			outcome: 'failed, tried again: No conversation found'
		});
		expect(b.said[0]).toBe(
			'#2: Session named-1 was not resumed: Claude Code could not resume it, starting a new one'
		);
	});

	it('starts it again once only: a second Session lost so is the failure', async () => {
		const b = bench([lost(), lost()]);
		const ran = await b.run();
		expect(ran.answer).toMatchObject({ kind: 'failed', notResumed: true });
		expect(b.tries).toHaveLength(2);
		expect(b.kept).toHaveLength(1);
	});

	it.each([
		['the work resumes a Session', { start: { kind: 'resume', sessionId: 'built-1' } }],
		['its caller starts it again', { again: false }],
		['the money left has no room for another', { usd: 1.5 }],
		['no minutes are left', { deadline: T0 + 60_000 }]
	] as const)('hands a Session that was not resumed back when %s', async (_name, over) => {
		const b = bench([lost()], over);
		const ran = await b.run();
		expect(ran.answer).toMatchObject({ kind: 'failed', notResumed: true });
		expect(b.tries).toHaveLength(1);
		expect(b.kept).toEqual([]);
	});

	it('ends as stopped by a person on a Stop during the wait, with no further Try', async () => {
		const b = bench([failed('passing'), done], { stopInWait: true });
		const ran = await b.run();
		expect(ran.answer).toEqual({ kind: 'aborted', sessionId: 's-1', costUsd: 0 });
		expect(ran.usd).toBe(1);
		expect(b.tries).toHaveLength(1);
		// the failed Try's line, then the Stop's, at no cost, worded as the work words a Stop
		expect(b.lines.map((l) => [l.session, l.outcome, l.costUsd])).toEqual([
			['s-1', 'failed, tried again: overloaded', 1],
			['s-1', 'aborted', 0]
		]);
	});
});

describe('ledgerWriter', () => {
	it('writes each line where the work ran, timed from when its Session started, or else from the line before', () => {
		let clock = T0;
		const entries: Entry[] = [];
		const ledger = ledgerWriter(
			{ now: () => new Date(clock), record: (e) => entries.push(e) },
			{ repo: 'o/app', feature: '1', branch: 'factory/1-x' }
		);
		const line = {
			step: 'pullChecks',
			ticket: null,
			session: 's-1',
			costUsd: 1,
			end: 'done'
		} as const;
		clock += 60_000;
		ledger.started();
		clock += 90_000;
		ledger.write({ ...line, outcome: 'pull checks 1' });
		clock += 30_000;
		ledger.write({ ...line, outcome: 'round 1' });
		expect(entries).toEqual([
			{
				at: new Date(T0 + 150_000).toISOString(),
				repo: 'o/app',
				feature: '1',
				branch: 'factory/1-x',
				durationMs: 90_000,
				...line,
				outcome: 'pull checks 1'
			},
			{
				at: new Date(T0 + 180_000).toISOString(),
				repo: 'o/app',
				feature: '1',
				branch: 'factory/1-x',
				durationMs: 30_000,
				...line,
				outcome: 'round 1'
			}
		]);
	});

	it('puts what the work there runs under on each line', () => {
		const entries: Entry[] = [];
		const fingerprint = { model: 'opus', effort: 'high', nightjar: '1.0.0' };
		const ledger = ledgerWriter(
			{ now: () => new Date(T0), record: (e) => entries.push(e) },
			{ repo: 'o/app', feature: '1', branch: 'factory/1-x', fingerprint }
		);
		const line = {
			step: 'build',
			ticket: '2',
			session: 's-1',
			costUsd: 1,
			outcome: 'built',
			end: 'done'
		} as const;
		ledger.write(line);
		ledger.write(line);
		expect(entries.map((e) => e.fingerprint)).toEqual([fingerprint, fingerprint]);
		// where none could be read, the line says nothing, as an older line does
		ledgerWriter(
			{ now: () => new Date(T0), record: (e) => entries.push(e) },
			{ repo: 'o/app', feature: '1', branch: 'factory/1-x', fingerprint: undefined }
		).write(line);
		expect(Object.keys(entries.at(-1) ?? {})).not.toContain('fingerprint');
	});
});
