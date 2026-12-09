// What a Retro reads from the Logbooks, as pure functions over them: the cases `retro.spec.ts` leaves to this file.
import { describe, expect, it } from 'vitest';
import type { LogbookEntry } from './logbook.js';
import { preflightsIn, reviewIssuesIn } from './retro-logbook.js';

const NOW = Date.parse('2026-11-26T12:00:00Z');
const HOUR_MS = 3_600_000;
const at = (hours: number) => new Date(NOW - hours * HOUR_MS).toISOString();
const WINDOW = { from: NOW - 30 * 24 * HOUR_MS, to: NOW };

type Issue = Extract<LogbookEntry, { kind: 'review' }>['issues'][number];
const issue = (problem: string): Issue => ({ file: 'src/a.ts', line: 1, problem, fix: 'agent' });
const started = (hours: number): LogbookEntry => ({
	at: at(hours),
	feature: '3',
	kind: 'buildStarted',
	by: 'go',
	branch: 'factory/3-x',
	workflow: null
});
const review = (hours: number, issues: Issue[]): LogbookEntry => ({
	at: at(hours),
	feature: '3',
	kind: 'review',
	axis: 'standards',
	verdict: issues.length === 0 ? 'approve' : 'changes',
	summary: null,
	issues
});
const books = (entries: LogbookEntry[]) => new Map([['3', entries]]);

describe('reviewIssuesIn', () => {
	it('reads an issue raised again after a Review that lacked it as a second issue', () => {
		const got = reviewIssuesIn(
			books([started(10), review(9, [issue('A')]), review(8, []), review(7, [issue('A')])]),
			WINDOW
		);
		expect(got.map((i) => [i.at, i.end])).toEqual([
			[at(7), { kind: 'open' }],
			[at(9), { kind: 'fixed' }]
		]);
	});

	it('takes an issue declined by a round that named no axis as declined on either axis', () => {
		const got = reviewIssuesIn(
			books([
				started(10),
				review(9, [issue('A')]),
				{
					at: at(8),
					feature: '3',
					kind: 'reviewRound',
					round: 1,
					end: 'fixed',
					declined: [{ file: 'src/a.ts', line: 1, problem: 'A', reason: 'Right as it is' }]
				}
			]),
			WINDOW
		);
		expect(got.map((i) => i.end)).toEqual([{ kind: 'declined', reason: 'Right as it is' }]);
	});

	it('leaves out an issue whose Review is outside the window, and reads its build to say how a later one ended', () => {
		const old = 31 * 24;
		const got = reviewIssuesIn(
			books([started(old + 1), review(old, [issue('Old')]), review(5, [issue('New')])]),
			WINDOW
		);
		expect(got.map((i) => [i.problem, i.end])).toEqual([['New', { kind: 'open' }]]);
	});

	it('reads no issue from a Logbook with none', () => {
		expect(reviewIssuesIn(books([started(2), review(1, [])]), WINDOW)).toEqual([]);
	});
});

describe('preflightsIn', () => {
	it('reads only the Preflights that asked questions or said out of reach, oldest first', () => {
		const got = preflightsIn(
			books([
				{ at: at(3), feature: '3', kind: 'preflight', answer: 'out of reach', reason: 'No login.' },
				{ at: at(4), feature: '3', kind: 'preflight', answer: 'questions', questions: ['Which?'] },
				{ at: at(2), feature: '3', kind: 'preflight', answer: 'buildable' },
				{ at: at(1), feature: '3', kind: 'preflight', answer: null, why: 'it failed' }
			]),
			WINDOW
		);
		expect(got).toEqual([
			{
				feature: '3',
				at: at(4),
				entry: `3@${at(4)}/preflight`,
				answer: 'questions',
				questions: ['Which?'],
				reason: null,
				session: null,
				transcript: null
			},
			{
				feature: '3',
				at: at(3),
				entry: `3@${at(3)}/preflight`,
				answer: 'out of reach',
				questions: null,
				reason: 'No login.',
				session: null,
				transcript: null
			}
		]);
	});
});
