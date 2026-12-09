// The Preflight over a scripted Coding agent and a worktree stand-in: what it logs, what it throws away, and how each end of its Session reads.
import { describe, expect, it } from 'vitest';
import type { PreflightOutcome, PreflightRequest } from './coding-agent.js';
import type { Decision, Place } from './logbook.js';
import { preflight, preflightMissText, type PreflightContext } from './preflight.js';
import type { PreflightAnswer } from './prompt.js';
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

interface Bench {
	readonly asked: PreflightRequest[];
	readonly logged: LogEntry[];
	readonly noted: (Decision & Place)[];
	readonly reverts: string[];
	// the files the worktree changes; the scripted Session may leave one
	changed: string[];
	head: string;
}

function bench(answer: (req: PreflightRequest, b: Bench) => PreflightOutcome) {
	const b: Bench = { asked: [], logged: [], noted: [], reverts: [], changed: [], head: 'c1' };
	const ctx: PreflightContext = {
		codingAgent: {
			preflight: (req) => {
				b.asked.push(req);
				return Promise.resolve(answer(req, b));
			}
		},
		newId: () => 's-1',
		say: () => undefined,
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
		const { b, ctx } = bench(answering({ answer: 'questions', questions: ['Which file?'] }));
		expect(await preflight(ctx)).toEqual({
			kind: 'answered',
			answer: { answer: 'questions', questions: ['Which file?'] }
		});
		expect(b.logged[0]).toMatchObject({ outcome: 'questions', answer: 'questions' });
	});

	it('keeps its questions in the Logbook entry, each cut to 500 characters', async () => {
		const long = 'x'.repeat(600);
		const { b, ctx } = bench(answering({ answer: 'questions', questions: ['Which file?', long] }));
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
