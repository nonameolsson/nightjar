// The Preflight over a scripted Coding agent and a worktree stand-in: what it logs, what it throws away, and how each end of its Session reads.
import { describe, expect, it } from 'vitest';
import type { PreflightOutcome, PreflightRequest } from './coding-agent.js';
import type { Decision, Place } from './logbook.js';
import { preflight, preflightMissText, type PreflightContext } from './preflight.js';
import type { PreflightAnswer } from './prompt.js';
import { memorySpend } from './fakes/spend.js';
import type { LogEntry } from './spend.js';
import type { Feature, Ticket } from './tracker.js';

const feature: Feature = { id: '1', title: 'One escape', body: 'Escape once.' };
const ticket: Ticket = {
	id: '2',
	title: 'Share the function',
	body: 'Move it.',
	open: true,
	signals: ['ready'],
	blockedBy: []
};

const NOW = new Date('2026-12-01T10:00:00Z');

interface Bench {
	readonly asked: PreflightRequest[];
	readonly logged: LogEntry[];
	readonly noted: (Decision & Place)[];
	readonly reverts: string[];
	readonly waits: number[];
	// the files the worktree changes; the scripted Session may leave one
	changed: string[];
	head: string;
}

function bench(answer: (req: PreflightRequest, b: Bench) => PreflightOutcome) {
	let ids = 0;
	const b: Bench = {
		asked: [],
		logged: [],
		noted: [],
		reverts: [],
		waits: [],
		changed: [],
		head: 'c1'
	};
	const ctx: PreflightContext = {
		codingAgent: {
			preflight: (req) => {
				b.asked.push(req);
				return Promise.resolve(answer(req, b));
			}
		},
		newId: () => `s-${String((ids += 1))}`,
		say: () => undefined,
		sleep: (ms) => {
			b.waits.push(ms);
			return Promise.resolve();
		},
		now: () => NOW,
		allowance: (cap, spent) => memorySpend().allowance(cap, spent),
		caps: {},
		feature,
		tickets: [ticket],
		featureComments: [],
		workflow: null,
		tree: {
			at: { branch: 'factory/1-one-escape', folder: '/w/1', base: 'origin/main' },
			head: () => Promise.resolve(b.head),
			changed: () => Promise.resolve([...b.changed]),
			revert: (before) => {
				b.reverts.push(before);
				b.changed = [];
				b.head = before;
				return Promise.resolve();
			}
		},
		log: (entry) => b.logged.push(entry),
		note: (entry) => b.noted.push(entry),
		building: () => undefined
	};
	return { b, ctx };
}

// A Session that gives `answer`, at a cost of $0.40.
function answering(answer: PreflightAnswer) {
	return (req: PreflightRequest): PreflightOutcome => ({
		kind: 'answered',
		answer,
		sessionId: req.sessionId,
		costUsd: 0.4
	});
}

describe('the Preflight', () => {
	it('asks on its caps’ defaults, and logs a buildable answer with its word', async () => {
		const { b, ctx } = bench(answering({ answer: 'buildable' }));
		expect(await preflight(ctx)).toEqual({ kind: 'answered', answer: { answer: 'buildable' } });
		expect(b.asked[0]).toMatchObject({ kind: 'preflight', budgetUsd: 1, minutes: 10 });
		expect(b.logged).toEqual([
			{
				ticket: null,
				step: 'preflight',
				session: 's-1',
				costUsd: 0.4,
				outcome: 'buildable',
				end: 'done',
				answer: 'buildable'
			}
		]);
		expect(b.noted).toEqual([{ kind: 'preflight', answer: 'buildable', session: 's-1' }]);
		expect(b.reverts).toEqual([]);
	});

	it('logs the login of the pool its Session ran on', async () => {
		const answer = answering({ answer: 'buildable' });
		const { b, ctx } = bench((req) => ({ ...answer(req), login: 'home' }));
		await preflight(ctx);
		expect(b.logged[0]).toMatchObject({ step: 'preflight', login: 'home' });
	});

	it('runs on the caps factory.json names', async () => {
		const { b, ctx } = bench(answering({ answer: 'buildable' }));
		await preflight({ ...ctx, caps: { usd: 0.25, minutes: 3 } });
		expect(b.asked[0]).toMatchObject({ budgetUsd: 0.25, minutes: 3 });
	});

	it('gives no answer when its Session fails, saying the first line of why, and logs the failure with no answer', async () => {
		const { b, ctx } = bench((req) => ({
			kind: 'failed',
			why: 'it reached its budget\nmore output',
			failure: 'budget',
			sessionId: req.sessionId,
			costUsd: 1
		}));
		expect(await preflight(ctx)).toEqual({ kind: 'none', why: 'it reached its budget' });
		expect(b.logged[0]).toMatchObject({
			outcome: 'failed: it reached its budget\nmore output',
			failure: 'budget'
		});
		expect(b.logged[0]).not.toHaveProperty('answer');
		expect(b.noted).toEqual([
			{ kind: 'preflight', answer: null, why: 'it reached its budget', session: 's-1' }
		]);
	});

	it('tries again after a Passing fault, from the commit before it, and acts on the later answer', async () => {
		const { b, ctx } = bench((req) =>
			req.sessionId === 's-1'
				? {
						kind: 'failed',
						why: 'overloaded',
						failure: 'passing',
						sessionId: req.sessionId,
						costUsd: 0.1
					}
				: answering({ answer: 'buildable' })(req)
		);
		expect(await preflight({ ...ctx, caps: { usd: 5 } })).toEqual({
			kind: 'answered',
			answer: { answer: 'buildable' }
		});
		expect(b.waits).toEqual([30_000]);
		expect(b.asked.map((r) => r.sessionId)).toEqual(['s-1', 's-2']);
		expect(b.reverts).toEqual(['c1']);
		expect(b.logged.map((l) => [l.session, l.outcome, l.failure])).toEqual([
			['s-1', 'failed: overloaded', 'passing'],
			['s-2', 'buildable', undefined]
		]);
		expect(b.noted).toEqual([{ kind: 'preflight', answer: 'buildable', session: 's-2' }]);
	});

	it('starts again at once when its Session could not be resumed on another login of the Login pool', async () => {
		const { b, ctx } = bench((req) =>
			req.sessionId === 's-1'
				? {
						kind: 'failed',
						why: 'No conversation found',
						failure: 'lasting',
						notResumed: true,
						sessionId: req.sessionId,
						costUsd: 0
					}
				: answering({ answer: 'buildable' })(req)
		);
		expect(await preflight(ctx)).toEqual({ kind: 'answered', answer: { answer: 'buildable' } });
		expect(b.asked.map((r) => r.sessionId)).toEqual(['s-1', 's-2']);
		expect(b.waits).toEqual([]);
	});

	it('gives no answer when every Try ends on a Passing fault, naming each reason', async () => {
		const { b, ctx } = bench((req) => ({
			kind: 'failed',
			why: 'overloaded',
			failure: 'passing',
			sessionId: req.sessionId,
			costUsd: 0.1
		}));
		expect(await preflight({ ...ctx, caps: { usd: 5 } })).toEqual({
			kind: 'none',
			why: 'try 1: overloaded; try 2: overloaded; try 3: overloaded'
		});
		expect(b.waits).toEqual([30_000, 120_000]);
		expect(b.logged).toHaveLength(3);
	});

	it('tries again at its default $1 cap, with a quarter of it left, and says each Try before it starts', async () => {
		const { b, ctx } = bench((req) =>
			req.sessionId === 's-1'
				? {
						kind: 'failed',
						why: 'overloaded',
						failure: 'passing',
						sessionId: req.sessionId,
						costUsd: 0.1
					}
				: answering({ answer: 'buildable' })(req)
		);
		const retrying: number[] = [];
		expect(await preflight({ ...ctx, retrying: (attempt) => void retrying.push(attempt) })).toEqual(
			{ kind: 'answered', answer: { answer: 'buildable' } }
		);
		expect(b.asked.map((r) => [r.sessionId, r.budgetUsd])).toEqual([
			['s-1', 1],
			['s-2', 0.9]
		]);
		expect(retrying).toEqual([2]);
	});

	it('starts no retry with less than a quarter of its cap left', async () => {
		const { b, ctx } = bench((req) => ({
			kind: 'failed',
			why: 'overloaded',
			failure: 'passing',
			sessionId: req.sessionId,
			costUsd: 0.8
		}));
		// $0.20 is left of the default $1, under its $0.25 quarter
		expect(await preflight(ctx)).toMatchObject({ kind: 'none' });
		expect(b.asked).toHaveLength(1);
		expect(b.waits).toEqual([]);
	});

	it('throws away a file it changed, and its answer counts as none', async () => {
		const { b, ctx } = bench((req, left) => {
			left.changed = ['notes.md'];
			return answering({ answer: 'buildable' })(req);
		});
		const why = 'it changed a file, which was thrown away';
		expect(await preflight(ctx)).toEqual({ kind: 'none', why });
		expect(b.reverts).toEqual(['c1']);
		expect(b.changed).toEqual([]);
		expect(b.logged[0]).toMatchObject({ outcome: `failed: ${why}`, failure: 'lasting' });
		expect(b.logged[0]).not.toHaveProperty('answer');
		expect(b.noted.map((n) => n.kind)).toEqual(['thrownAway', 'preflight']);
	});

	it('keeps its answer when a file was left before it started, such as what setup wrote', async () => {
		const { b, ctx } = bench(answering({ answer: 'buildable' }));
		b.changed = ['setup.txt'];
		expect(await preflight(ctx)).toEqual({ kind: 'answered', answer: { answer: 'buildable' } });
		expect(b.reverts).toEqual([]);
		expect(b.changed).toEqual(['setup.txt']);
	});

	it('throws away a file it changed beside one left before it started', async () => {
		const { b, ctx } = bench((req, left) => {
			left.changed = [...left.changed, 'notes.md'];
			return answering({ answer: 'buildable' })(req);
		});
		b.changed = ['setup.txt'];
		expect(await preflight(ctx)).toMatchObject({ kind: 'none' });
		expect(b.reverts).toEqual(['c1']);
	});

	it('throws away a commit it made', async () => {
		const { b, ctx } = bench((req, left) => {
			left.head = 'c2';
			return answering({ answer: 'buildable' })(req);
		});
		expect(await preflight(ctx)).toMatchObject({ kind: 'none' });
		expect(b.reverts).toEqual(['c1']);
	});

	it('hands back a pause or a stop, logged as such', async () => {
		const paused = bench((req) => ({
			kind: 'paused',
			why: 'the day is over',
			resetsAt: 9,
			sessionId: req.sessionId,
			costUsd: 0
		}));
		expect(await preflight(paused.ctx)).toEqual({
			kind: 'paused',
			why: 'the day is over',
			resetsAt: 9
		});
		expect(paused.b.logged[0]?.outcome).toBe('paused: the day is over');
		const stopped = bench((req) => ({ kind: 'aborted', sessionId: req.sessionId, costUsd: 0 }));
		expect(await preflight(stopped.ctx)).toEqual({ kind: 'aborted' });
		expect(stopped.b.logged[0]?.outcome).toBe('stopped by a person');
	});

	it('logs questions and out of reach with their words', async () => {
		const questions = [{ question: 'Which file?', recommendation: 'marks.ts' }];
		const { b, ctx } = bench(answering({ answer: 'questions', questions }));
		expect(await preflight(ctx)).toEqual({
			kind: 'answered',
			answer: { answer: 'questions', questions }
		});
		expect(b.logged[0]).toMatchObject({ outcome: 'questions', answer: 'questions' });
	});

	it('keeps its questions in the Logbook entry, each cut to 500 characters', async () => {
		const long = 'x'.repeat(600);
		const questions = [{ question: 'Which file?' }, { question: long }];
		const { b, ctx } = bench(answering({ answer: 'questions', questions }));
		await preflight(ctx);
		expect(b.noted).toEqual([
			{
				kind: 'preflight',
				answer: 'questions',
				questions: ['Which file?', 'x'.repeat(500)],
				session: 's-1'
			}
		]);
		expect(b.noted[0]).not.toHaveProperty('reason');
	});

	it('keeps its reason in the Logbook entry when it says out of reach', async () => {
		const { b, ctx } = bench(answering({ answer: 'out of reach', reason: 'It needs a database.' }));
		await preflight(ctx);
		expect(b.noted).toEqual([
			{
				kind: 'preflight',
				answer: 'out of reach',
				reason: 'It needs a database.',
				session: 's-1'
			}
		]);
		expect(b.noted[0]).not.toHaveProperty('questions');
	});

	it('keeps neither field for a buildable answer or for none', async () => {
		const buildable = bench(answering({ answer: 'buildable' }));
		await preflight(buildable.ctx);
		expect(buildable.b.noted[0]).not.toHaveProperty('questions');
		expect(buildable.b.noted[0]).not.toHaveProperty('reason');
		const failed = bench((req) => ({
			kind: 'failed',
			why: 'it reached its budget',
			failure: 'budget',
			sessionId: req.sessionId,
			costUsd: 1
		}));
		await preflight(failed.ctx);
		expect(failed.b.noted[0]).not.toHaveProperty('questions');
		expect(failed.b.noted[0]).not.toHaveProperty('reason');
	});
});

describe('preflightMissText', () => {
	it('says the Preflight gave no answer, why, and that the build went on', () => {
		expect(preflightMissText('it reached its budget')).toBe(
			'The Preflight gave no answer (it reached its budget), so the build went on without it.'
		);
	});
});
