// The Verifier's Session over a scripted Coding agent and a worktree stand-in: what it asks, what it logs, and how each end of the Session reads.
import { describe, expect, it } from 'vitest';
import type { VerifierOutcome, VerifierRequest } from './coding-agent.js';
import { memorySpend } from './fakes/spend.js';
import type { LogEntry } from './spend.js';
import type { Feature } from './tracker.js';
import type { VerifierAnswer } from './verifier.js';
import { verifierSession, type VerifierSessionContext } from './verifier-session.js';

const feature: Feature = { id: '1', title: 'One escape', body: 'Escape once.' };
const NOW = new Date('2026-12-01T10:00:00Z');

const answer: VerifierAnswer = {
	specs: [
		{ ticket: '2', criterion: 'It escapes once', file: 'src/escape.spec.ts', content: 'it()' }
	],
	skipped: [{ ticket: '2', criterion: 'It reads well', reason: 'prose' }]
};

function bench(reply: (req: VerifierRequest) => VerifierOutcome) {
	let ids = 0;
	const asked: VerifierRequest[] = [];
	const logged: LogEntry[] = [];
	const reverts: string[] = [];
	const waits: number[] = [];
	const said: string[] = [];
	const ctx: VerifierSessionContext = {
		codingAgent: {
			verify: (req) => {
				asked.push(req);
				return Promise.resolve(reply(req));
			}
		},
		newId: () => `s-${String((ids += 1))}`,
		say: (line) => said.push(line),
		sleep: (ms) => {
			waits.push(ms);
			return Promise.resolve();
		},
		now: () => NOW,
		allowance: (cap, spent) => memorySpend().allowance(cap, spent),
		caps: {},
		feature,
		tickets: [{ id: '2', title: 'Escape', criteria: ['It escapes once', 'It reads well'] }],
		named: [],
		tests: [{ files: ['src/**/*.spec.ts'], run: 'npm test -- {files}' }],
		tree: {
			at: { branch: 'factory/1-one-escape', folder: '/w/1', base: 'origin/main' },
			head: () => Promise.resolve('c1'),
			revert: (before) => {
				reverts.push(before);
				return Promise.resolve();
			}
		},
		log: (entry) => logged.push(entry),
		building: () => undefined
	};
	return { ctx, asked, logged, reverts, waits, said };
}

const answering = (req: VerifierRequest): VerifierOutcome => ({
	kind: 'answered',
	answer,
	sessionId: req.sessionId,
	costUsd: 0.4
});

describe('the Verifier’s Session', () => {
	it('asks on its caps’ defaults and logs the specs and skips it answered', async () => {
		const { ctx, asked, logged } = bench(answering);
		expect(await verifierSession(ctx)).toEqual({ kind: 'answered', answer });
		expect(asked[0]).toMatchObject({ kind: 'verify', budgetUsd: 2, minutes: 15 });
		expect(asked[0]?.tickets).toEqual(ctx.tickets);
		expect(logged).toEqual([
			{
				ticket: null,
				step: 'verify',
				session: 's-1',
				costUsd: 0.4,
				outcome: '1 specs, 1 skipped',
				end: 'done'
			}
		]);
	});

	it('runs on the caps factory.json names', async () => {
		const { ctx, asked } = bench(answering);
		await verifierSession({ ...ctx, caps: { usd: 0.5, minutes: 3 } });
		expect(asked[0]).toMatchObject({ budgetUsd: 0.5, minutes: 3 });
	});

	it('gives no answer when its Session fails, saying the first line of why', async () => {
		const { ctx, logged, said } = bench((req) => ({
			kind: 'failed',
			why: 'it reached its budget\nmore output',
			failure: 'budget',
			sessionId: req.sessionId,
			costUsd: 1
		}));
		expect(await verifierSession(ctx)).toEqual({ kind: 'none', why: 'it reached its budget' });
		expect(logged[0]).toMatchObject({ step: 'verify', failure: 'budget' });
		expect(said.at(-1)).toBe('#1: the Verifier gave no answer: it reached its budget');
	});

	it('tries again after a Passing fault, from the commit before it', async () => {
		const { ctx, asked, reverts, waits } = bench((req) =>
			req.sessionId === 's-1'
				? {
						kind: 'failed',
						why: 'overloaded',
						failure: 'passing',
						sessionId: req.sessionId,
						costUsd: 0.1
					}
				: answering(req)
		);
		expect(await verifierSession({ ...ctx, caps: { usd: 5 } })).toEqual({
			kind: 'answered',
			answer
		});
		expect(asked.map((r) => r.sessionId)).toEqual(['s-1', 's-2']);
		expect(waits).toEqual([30_000]);
		expect(reverts).toEqual(['c1']);
	});

	it('starts again at once when its Session could not be resumed on another login of the Login pool', async () => {
		const { ctx, asked, waits } = bench((req) =>
			req.sessionId === 's-1'
				? {
						kind: 'failed',
						why: 'No conversation found',
						failure: 'lasting',
						notResumed: true,
						sessionId: req.sessionId,
						costUsd: 0
					}
				: answering(req)
		);
		expect(await verifierSession(ctx)).toEqual({ kind: 'answered', answer });
		expect(asked.map((r) => r.sessionId)).toEqual(['s-1', 's-2']);
		expect(waits).toEqual([]);
	});

	it('hands back a pause or a stop, logged as such', async () => {
		const paused = bench((req) => ({
			kind: 'paused',
			why: 'the day is over',
			resetsAt: 9,
			sessionId: req.sessionId,
			costUsd: 0
		}));
		expect(await verifierSession(paused.ctx)).toEqual({
			kind: 'paused',
			why: 'the day is over',
			resetsAt: 9
		});
		expect(paused.logged[0]?.outcome).toBe('paused: the day is over');
		const stopped = bench((req) => ({ kind: 'aborted', sessionId: req.sessionId, costUsd: 0 }));
		expect(await verifierSession(stopped.ctx)).toEqual({ kind: 'aborted' });
		expect(stopped.logged[0]?.outcome).toBe('stopped by a person');
	});
});
