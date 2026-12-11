import { describe, expect, it } from 'vitest';
import type { CheckResult } from './check.js';
import type { ReviewRoundOutcome, ReviewRoundRequest } from './coding-agent.js';
import type { CutState } from './cut.js';
import { DAILY_LIMIT } from './limit.js';
import type { Declined, ReviewIssue } from './prompt.js';
import { reviewRound, type ReviewRoundContext } from './review-round.js';
import type { RoundWork, Tried } from './session-runner.js';
import type { FixEnd, FixWork } from './workflow.js';

type Logged = Parameters<ReviewRoundContext['note']>[0];

const green: CheckResult = { ok: true, tail: '' };
const red: CheckResult = { ok: false, tail: 'FAIL src/a.spec.ts' };
const usageCut = { limit: 'usage', window: null, fill: null } as const;

// An issue the last Review found, with the fields a test does not vary set.
const issue = (over: Partial<ReviewIssue> = {}): ReviewIssue => ({
	file: 'src/a.ts',
	line: 3,
	problem: 'The name is unclear.',
	fix: 'agent',
	...over
});

const declinedOf = (i: ReviewIssue, reason: string): Declined => ({ ...i, reason });

describe('reviewRound', () => {
	const first = issue();
	const second = issue({ file: 'src/b.ts', line: undefined, problem: 'Add a comment.' });

	// The Coding agent's answer to a Review round that fixed every issue.
	const fixedAll = (req: ReviewRoundRequest): ReviewRoundOutcome => ({
		kind: 'fixed',
		sessionId: req.sessionId,
		costUsd: 0.5,
		summary: 'Renamed it.',
		declined: []
	});

	// One round's seams, and what they recorded. `changed` is whether the Session left a file for the round's commit.
	function harness(options: { changed?: boolean } = {}) {
		const changed = options.changed ?? true;
		const requests: ReviewRoundRequest[] = [];
		const sessions: Pick<
			RoundWork<Tried>,
			'name' | 'start' | 'reset' | 'usd' | 'deadline' | 'line'
		>[] = [];
		const fixes: FixWork[] = [];
		const commits: { round: number; summary: string; session: string }[] = [];
		const discards: { before: string; ticket: string }[] = [];
		const notes: Logged[] = [];
		const said: string[] = [];
		const kept: CutState[] = [];
		const tree: ReviewRoundContext['tree'] = {
			at: { branch: 'factory/1071-a', folder: '/work', base: 'origin/main' },
			head: () => Promise.resolve(commits.length === 0 ? 'c0' : 'c1'),
			diff: () => Promise.resolve({ text: 'the diff', truncated: false }),
			discard: (before, ticket) => {
				discards.push({ before, ticket });
				return Promise.resolve(changed ? 'factory/1071-a-review' : null);
			},
			commitReview: (round, summary, session) => {
				if (!changed) return Promise.resolve(false);
				commits.push({ round, summary, session });
				return Promise.resolve(true);
			}
		};
		const context: ReviewRoundContext = {
			codingAgent: {
				reviewRound: (req) => {
					requests.push(req);
					return Promise.resolve(fixedAll(req));
				}
			},
			say: (line) => said.push(line),
			now: () => new Date('2026-12-11T12:00:00Z'),
			setup: { check: 'npm run check', limits: { ticketUsd: 5, ticketMinutes: 30 } },
			feature: { id: '1071', title: 'Give specs of their own', body: '' },
			tree,
			round: 1,
			issues: [first, second],
			declined: [],
			dailyPause: () => null,
			allowance: (cap, spent) => ({ usd: cap - spent, enough: cap - spent >= 1 }),
			fix: (work) => {
				fixes.push(work);
				return Promise.resolve<FixEnd>({ check: green, spent: work.spent, summaries: [] });
			},
			session: async <R extends Tried>(work: RoundWork<R>) => {
				const { name, start, reset, usd, deadline, line } = work;
				sessions.push({ name, start, reset, usd, deadline, line });
				const sessionId = work.start.kind === 'resume' ? work.start.sessionId : 's-1';
				// the runner says a new Session's id on the terminal
				if (work.start.kind === 'fresh' && work.start.said !== undefined)
					said.push(work.start.said(sessionId));
				const answer = await work.request({ sessionId, budgetUsd: work.usd, attempt: 1 });
				return { answer, sessionId: answer.sessionId, usd: answer.costUsd };
			},
			note: (entry) => notes.push(entry),
			keep: (state) => {
				kept.push(state);
				return Promise.resolve();
			}
		};
		return {
			requests,
			sessions,
			fixes,
			commits,
			discards,
			notes,
			said,
			kept,
			run: (over: Partial<ReviewRoundContext> = {}) => reviewRound({ ...context, ...over })
		};
	}

	// A round the Coding agent answers with `outcome`.
	const answering = (
		outcome: (req: ReviewRoundRequest) => ReviewRoundOutcome
	): Partial<ReviewRoundContext> => ({
		codingAgent: { reviewRound: (req) => Promise.resolve(outcome(req)) }
	});

	const cut: CutState = {
		session: 's-cut',
		spent: 2,
		rounds: 1,
		quickRounds: 1,
		summaries: ['Started on it.']
	};

	describe('paused', () => {
		it('ends on the daily limit before any Session starts', async () => {
			const h = harness();
			const end = await h.run({ dailyPause: () => 'the day is over: $50.00 spent' });
			expect(end).toEqual({
				kind: 'paused',
				why: 'the day is over: $50.00 spent',
				limit: DAILY_LIMIT
			});
			expect(h.requests).toEqual([]);
			expect(h.kept).toEqual([]);
			expect(h.discards).toEqual([]);
			expect(h.notes).toEqual([]);
		});

		it('keeps a resumed round’s work through the daily limit', async () => {
			const h = harness();
			const end = await h.run({ dailyPause: () => 'the day is over', resumed: cut });
			expect(end).toEqual({ kind: 'paused', why: 'the day is over', limit: DAILY_LIMIT });
			expect(h.kept).toEqual([cut]);
			expect(h.requests).toEqual([]);
		});

		it('keeps the Session the usage limit cut off, with what it had spent', async () => {
			const h = harness();
			const end = await h.run(
				answering((req) => ({
					kind: 'paused',
					sessionId: req.sessionId,
					costUsd: 1.5,
					why: 'usage limit reached',
					limit: usageCut
				}))
			);
			expect(end).toMatchObject({ kind: 'paused', why: 'usage limit reached' });
			expect(h.kept).toEqual([
				{ session: 's-1', spent: 1.5, rounds: 0, quickRounds: 0, summaries: [] }
			]);
			expect(h.discards).toEqual([]);
			expect(h.fixes).toEqual([]);
			expect(h.notes).toEqual([
				{
					kind: 'reviewRound',
					round: 1,
					end: 'paused',
					why: 'usage limit reached',
					declined: [],
					session: 's-1'
				}
			]);
		});

		it('adds a resumed round’s cost to what the cut Session had spent', async () => {
			const h = harness();
			await h.run({
				resumed: cut,
				...answering((req) => ({
					kind: 'paused',
					sessionId: req.sessionId,
					costUsd: 1,
					why: 'usage limit reached',
					limit: usageCut
				}))
			});
			expect(h.kept).toEqual([
				{ session: 's-cut', spent: 3, rounds: 1, quickRounds: 1, summaries: ['Started on it.'] }
			]);
		});

		it('throws the work away when a pause is no limit’s and the round is new', async () => {
			const h = harness();
			const end = await h.run(
				answering((req) => ({
					kind: 'paused',
					sessionId: req.sessionId,
					costUsd: 0,
					why: 'the login failed'
				}))
			);
			expect(end).toMatchObject({ kind: 'paused' });
			expect(h.kept).toEqual([]);
			expect(h.discards).toEqual([{ before: 'c0', ticket: 'review' }]);
		});

		it('keeps the work when the fix rounds were cut off by the usage limit', async () => {
			const h = harness();
			const end = await h.run({
				fix: () =>
					Promise.resolve<FixEnd>({
						check: red,
						spent: 3,
						rounds: 2,
						quickRounds: 1,
						summaries: ['Fixed the check once.'],
						halt: { kind: 'paused', why: 'usage limit reached', limit: usageCut }
					})
			});
			expect(end).toMatchObject({ kind: 'paused' });
			expect(h.kept).toEqual([
				{
					session: 's-1',
					spent: 3,
					rounds: 2,
					quickRounds: 1,
					summaries: ['Renamed it.', 'Fixed the check once.']
				}
			]);
			expect(h.commits).toEqual([]);
		});

		it('ends stopped, throwing the work away, when a person stops it', async () => {
			const h = harness();
			const end = await h.run(
				answering((req) => ({ kind: 'aborted', sessionId: req.sessionId, costUsd: 0 }))
			);
			expect(end).toMatchObject({ kind: 'aborted' });
			expect(h.kept).toEqual([]);
			expect(h.discards).toEqual([{ before: 'c0', ticket: 'review' }]);
			expect(h.notes).toMatchObject([{ kind: 'reviewRound', end: 'stopped' }]);
		});
	});

	describe('fixed', () => {
		it('makes one commit with the summary and ends fixed', async () => {
			const h = harness();
			const end = await h.run();
			expect(end).toEqual({ kind: 'fixed', summary: 'Renamed it.', declined: [] });
			expect(h.commits).toEqual([{ round: 1, summary: 'Renamed it.', session: 's-1' }]);
			expect(h.discards).toEqual([]);
			expect(h.said).toEqual([
				'#1071 Review round 1: 2 issues, session s-1',
				'#1071 Review round 1: committed'
			]);
		});

		it('hands the Coding agent the issues, the diff, the earlier declines and no Workflow output', async () => {
			const h = harness();
			const earlier = declinedOf(issue({ file: 'src/old.ts' }), 'out of scope');
			await h.run({ declined: [earlier] });
			expect(h.requests).toHaveLength(1);
			const [req] = h.requests;
			expect(req).toMatchObject({
				kind: 'reviewRound',
				sessionId: 's-1',
				issues: [first, second],
				declined: [earlier],
				diff: { text: 'the diff', truncated: false },
				budgetUsd: 5
			});
			expect(req).not.toHaveProperty('output');
			expect(req).not.toHaveProperty('tickets');
			expect(req).not.toHaveProperty('cut');
		});

		it('gives the Coding agent the built Tickets when there are some, and none for an empty list', async () => {
			const tickets = [
				{ id: '1072', title: 'Pin it', body: '', open: false, signals: [], blockedBy: [] }
			];
			const withTickets = harness();
			await withTickets.run({ tickets });
			expect(withTickets.requests[0]).toHaveProperty('tickets', tickets);
			const without = harness();
			await without.run({ tickets: [] });
			expect(without.requests[0]).not.toHaveProperty('tickets');
		});

		it('runs the round on a Ticket’s money and minutes, from the commit before it', async () => {
			const h = harness();
			await h.run();
			expect(h.sessions).toHaveLength(1);
			expect(h.sessions[0]).toMatchObject({
				name: '#1071 Review round 1',
				start: { kind: 'fresh' },
				reset: { to: 'commit', commit: 'c0' },
				usd: 5,
				deadline: new Date('2026-12-11T12:30:00Z').getTime(),
				line: { step: 'reviewRound', ticket: null }
			});
		});

		it('names the issues it declined, each with its reason, in the Logbook entry', async () => {
			const h = harness();
			const declined = [declinedOf(second, 'a comment would repeat the name')];
			const end = await h.run(
				answering((req) => ({
					kind: 'fixed',
					sessionId: req.sessionId,
					costUsd: 0.5,
					summary: 'Renamed it.',
					declined
				}))
			);
			expect(end).toEqual({ kind: 'fixed', summary: 'Renamed it.', declined });
			expect(h.notes).toEqual([
				{
					kind: 'reviewRound',
					round: 1,
					end: 'fixed',
					commit: 'c1',
					declined: [
						{
							file: 'src/b.ts',
							problem: 'Add a comment.',
							reason: 'a comment would repeat the name'
						}
					],
					session: 's-1'
				}
			]);
		});

		it('keeps the line and axis of a declined issue in its Logbook entry', async () => {
			const h = harness();
			const declined = [declinedOf(issue({ axis: 'standards' }), 'it is the project’s name')];
			await h.run(
				answering((req) => ({
					kind: 'fixed',
					sessionId: req.sessionId,
					costUsd: 0,
					summary: 'Left it.',
					declined
				}))
			);
			expect(h.notes).toMatchObject([
				{
					declined: [
						{
							file: 'src/a.ts',
							line: 3,
							problem: 'The name is unclear.',
							axis: 'standards',
							reason: 'it is the project’s name'
						}
					]
				}
			]);
		});

		it('joins the Session’s summary with those of the fix rounds', async () => {
			const h = harness();
			const end = await h.run({
				fix: (work) =>
					Promise.resolve<FixEnd>({
						check: green,
						spent: work.spent + 1,
						summaries: ['Fixed the check.']
					})
			});
			expect(end).toMatchObject({ kind: 'fixed', summary: 'Renamed it.\n\nFixed the check.' });
			expect(h.commits[0]?.summary).toBe('Renamed it.\n\nFixed the check.');
		});

		it('hands the fix rounds the Session, its cost and the round’s name', async () => {
			const h = harness();
			await h.run();
			expect(h.fixes).toEqual([
				{
					ticket: null,
					name: '#1071 Review round 1',
					sessionId: 's-1',
					cap: 5,
					spent: 0.5,
					of: { kind: 'reviewRound' }
				}
			]);
		});

		it('resumes the cut Session, with the cost and counts the cut left, and says so', async () => {
			const h = harness();
			const end = await h.run({ resumed: cut });
			expect(end).toMatchObject({ kind: 'fixed', summary: 'Started on it.\n\nRenamed it.' });
			expect(h.sessions[0]).toMatchObject({
				start: { kind: 'resume', sessionId: 's-cut' },
				reset: { to: 'nothing' },
				usd: 3
			});
			expect(h.requests[0]).toMatchObject({ sessionId: 's-cut', cut: 's-cut', budgetUsd: 3 });
			expect(h.fixes[0]).toMatchObject({
				sessionId: 's-cut',
				spent: 2.5,
				resumed: { rounds: 1, quickRounds: 1 }
			});
			expect(h.said[0]).toBe('#1071 Review round 1: 2 issues, resuming session s-cut');
		});
	});

	describe('a round that declines every issue', () => {
		const declinedAll = (req: ReviewRoundRequest): ReviewRoundOutcome => ({
			kind: 'fixed',
			sessionId: req.sessionId,
			costUsd: 0.25,
			summary: 'The Review is wrong.',
			declined: [declinedOf(first, 'it is intended'), declinedOf(second, 'it is documented')]
		});

		it('ends fixed with no commit when it changed no file', async () => {
			const h = harness({ changed: false });
			const end = await h.run(answering(declinedAll));
			expect(end).toMatchObject({ kind: 'fixed', summary: 'The Review is wrong.' });
			if (end.kind !== 'fixed') throw new Error(`expected fixed, got ${end.kind}`);
			expect(end.declined.map((d) => d.reason)).toEqual(['it is intended', 'it is documented']);
			expect(h.commits).toEqual([]);
			expect(h.discards).toEqual([]);
			expect(h.said.at(-1)).toBe('#1071 Review round 1: declined every issue');
		});

		it('leaves the commit out of its Logbook entry', async () => {
			const h = harness({ changed: false });
			await h.run(answering(declinedAll));
			expect(h.notes).toHaveLength(1);
			expect(h.notes[0]).toMatchObject({ kind: 'reviewRound', end: 'fixed' });
			expect(h.notes[0]).not.toHaveProperty('commit');
		});

		it('is thrown away when it declined only some issues and changed no file', async () => {
			const h = harness({ changed: false });
			const end = await h.run(
				answering((req) => ({
					kind: 'fixed',
					sessionId: req.sessionId,
					costUsd: 0.25,
					summary: 'Fixed the rest.',
					declined: [declinedOf(first, 'it is intended')]
				}))
			);
			expect(end).toEqual({
				kind: 'failed',
				why: 'it said it fixed the issues but changed no file',
				side: null
			});
			expect(h.notes).toMatchObject([{ end: 'thrownAway' }]);
		});
	});

	describe('failed', () => {
		it('throws the attempt away, keeping it on a side branch', async () => {
			const h = harness();
			const end = await h.run(
				answering((req) => ({
					kind: 'failed',
					sessionId: req.sessionId,
					costUsd: 0.5,
					why: 'the Session ended with no answer',
					failure: 'lasting'
				}))
			);
			expect(end).toEqual({
				kind: 'failed',
				why: 'the Session ended with no answer',
				side: 'factory/1071-a-review'
			});
			expect(h.discards).toEqual([{ before: 'c0', ticket: 'review' }]);
			expect(h.commits).toEqual([]);
			expect(h.fixes).toEqual([]);
			expect(h.said.at(-1)).toBe(
				'#1071 Review round 1 thrown away: the Session ended with no answer'
			);
			expect(h.notes).toEqual([
				{
					kind: 'reviewRound',
					round: 1,
					end: 'thrownAway',
					why: 'the Session ended with no answer',
					declined: [],
					session: 's-1'
				}
			]);
		});

		it('has no side branch when the attempt left nothing', async () => {
			const h = harness({ changed: false });
			const end = await h.run(
				answering((req) => ({
					kind: 'failed',
					sessionId: req.sessionId,
					costUsd: 0,
					why: 'no answer',
					failure: 'lasting'
				}))
			);
			expect(end).toEqual({ kind: 'failed', why: 'no answer', side: null });
		});

		it('is thrown away when the Session reports itself blocked', async () => {
			const h = harness();
			const end = await h.run(
				answering((req) => ({
					kind: 'blocked',
					sessionId: req.sessionId,
					costUsd: 0.1,
					blocker: 'the issue contradicts the Ticket'
				}))
			);
			expect(end).toEqual({
				kind: 'failed',
				why: 'it reports itself blocked: the issue contradicts the Ticket',
				side: 'factory/1071-a-review'
			});
			expect(h.commits).toEqual([]);
		});

		it('is thrown away when the check still fails after the fix rounds', async () => {
			const h = harness();
			const end = await h.run({
				fix: () => Promise.resolve<FixEnd>({ check: red, spent: 2, summaries: [] })
			});
			expect(end).toEqual({
				kind: 'failed',
				why: '`npm run check` still fails after the fix rounds',
				side: 'factory/1071-a-review'
			});
			expect(h.commits).toEqual([]);
			expect(h.discards).toEqual([{ before: 'c0', ticket: 'review' }]);
		});

		it('says it reached its cap when the fix rounds left no money for another', async () => {
			const h = harness();
			const end = await h.run({
				fix: () => Promise.resolve<FixEnd>({ check: red, spent: 4.5, summaries: [] })
			});
			expect(end).toMatchObject({ kind: 'failed', why: 'it reached its cap of $5.00' });
		});
	});

	describe('a Workflow whose output is the note', () => {
		it('asks the Coding agent and the fix rounds to revise only the note', async () => {
			const h = harness();
			const end = await h.run({ output: 'note' });
			expect(end.kind).toBe('fixed');
			expect(h.requests[0]).toMatchObject({ kind: 'reviewRound', output: 'note' });
			expect(h.fixes[0]?.of).toEqual({ kind: 'reviewRound', output: 'note' });
		});

		it('leaves the output out of the request and the fix rounds otherwise', async () => {
			const h = harness();
			await h.run();
			expect(h.requests[0]).not.toHaveProperty('output');
			expect(h.fixes[0]?.of).toEqual({ kind: 'reviewRound' });
		});
	});
});
