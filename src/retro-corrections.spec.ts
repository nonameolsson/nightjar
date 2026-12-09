// Which merged pull requests a Retro reads as Corrections, from the Logbooks and what the Code host said of them.
import { describe, expect, it } from 'vitest';
import type { PullState } from './code-host.js';
import type { Decision, LogbookEntry, Place } from './logbook.js';
import { correctionsIn, isPick } from './retro-corrections.js';

const NOW = Date.parse('2026-11-26T12:00:00Z');
const DAY_MS = 86_400_000;
const days = (n: number) => new Date(NOW - n * DAY_MS).toISOString();
const WINDOW = { from: NOW - 30 * DAY_MS, to: NOW };
const URL = 'https://code.example/pull/100';
const NIGHTJAR = 'Build #2\n\nFactory-Ticket: 2';

// A Logbook entry written without its Feature
type Unfiled = Decision & Place & { readonly at: string };

// Feature 3's Logbook
const book = (entries: readonly Unfiled[]) =>
	new Map<string, LogbookEntry[]>([['3', entries.map((e) => ({ ...e, feature: '3' }))]]);

const opened = (n: number, url = URL): Unfiled => ({
	at: days(n),
	kind: 'pullOpened',
	url,
	created: true
});

const states = (state: Partial<PullState>, url = URL) =>
	new Map<string, PullState>([[url, { merged: true, mergedAt: days(2), commits: [], ...state }]]);

describe('isPick', () => {
	it.each([
		['comment:1', 'A', true],
		['comment:1', 'B. the Queue writes it', true],
		['comment:1', '2 C', true],
		['comment:1', ' D \n', true],
		['comment:1', 'A: it reads better', true],
		['comment:1', 'A test is missing.', false],
		['comment:1', '2 A test is missing.', false],
		['comment:1', 'Keep the old name.', false],
		['comment:1', 'Also rename it', false],
		['review:1', 'B', false]
	])('%s %s: %s', (id, text, pick) => {
		expect(isPick({ id, text })).toBe(pick);
	});
});

describe('correctionsIn', () => {
	it('reads none from a Code host that cannot say what merged', () => {
		expect(correctionsIn(book([opened(5)]), null, WINDOW)).toEqual([]);
	});

	it("takes Nightjar's last commit before the merge, never one after it", () => {
		const found = correctionsIn(
			book([
				{ at: days(6), kind: 'ticketBuilt', commit: 'c1', ticket: '2' },
				opened(5),
				{ at: days(1), kind: 'ticketBuilt', commit: 'later', ticket: '4' }
			]),
			states({
				commits: [
					{ message: NIGHTJAR, at: days(6) },
					{ message: 'Fix', at: days(3) }
				]
			}),
			WINDOW
		);
		expect(found).toEqual([
			{
				feature: '3',
				url: URL,
				mergedAt: days(2),
				lastCommit: 'c1',
				commits: ['Fix'],
				feedback: [],
				unkept: []
			}
		]);
	});

	it("counts a Review round's commit as Nightjar's, so its fixes never read as the person's", () => {
		const found = correctionsIn(
			book([
				{ at: days(7), kind: 'ticketBuilt', commit: 'c1', ticket: '2' },
				{ at: days(6), kind: 'reviewRound', round: 1, end: 'fixed', commit: 'r1', declined: [] },
				// a round that declined every issue made no commit
				{ at: days(5.5), kind: 'reviewRound', round: 2, end: 'fixed', declined: [] },
				opened(5)
			]),
			states({ commits: [{ message: 'Fix', at: days(3) }] }),
			WINDOW
		);
		expect(found.map((c) => c.lastCommit)).toEqual(['r1']);
	});

	it("counts a Pull-check fix's and a Conflict fix's commit as Nightjar's, so the diff starts after them", () => {
		const found = correctionsIn(
			book([
				{ at: days(7), kind: 'ticketBuilt', commit: 'c1', ticket: '2' },
				opened(6),
				{
					at: days(5),
					kind: 'pullFix',
					round: 1,
					rounds: 2,
					failing: [],
					end: 'pushed',
					commit: 'p1'
				},
				{
					at: days(4),
					kind: 'conflictFix',
					round: 1,
					rounds: 2,
					conflicting: [],
					end: 'pushed',
					commit: 'k1'
				},
				// a round that pushed nothing made no commit
				{ at: days(3.5), kind: 'pullFix', round: 2, rounds: 2, failing: [], end: 'gaveUp' }
			]),
			states({ commits: [{ message: 'Fix', at: days(3) }] }),
			WINDOW
		);
		expect(found.map((c) => c.lastCommit)).toEqual(['k1']);
	});

	it('keeps the Feedback answered on that pull request only, and a person-less one with only a pick is none', () => {
		const other = 'https://code.example/pull/99';
		const round = (n: number, id: string, text: string): Unfiled => ({
			at: days(n),
			kind: 'feedbackRound',
			end: 'answered',
			commit: `fb-${id}`,
			answered: [id],
			feedback: [{ id, author: 'bob', text }],
			left: []
		});
		const entries = [
			opened(9, other),
			round(8, 'comment:1', 'On the other one.'),
			opened(5),
			round(4, 'comment:2', 'A')
		];
		const merged = new Map<string, PullState>([
			[URL, { merged: true, mergedAt: days(2), commits: [] }],
			[other, { merged: false, commits: [] }]
		]);
		expect(correctionsIn(book(entries), merged, WINDOW)).toEqual([]);
	});

	it('leaves out a pull request merged with no time said', () => {
		const state: PullState = { merged: true, commits: [{ message: 'Fix', at: days(3) }] };
		expect(correctionsIn(book([opened(5)]), new Map([[URL, state]]), WINDOW)).toEqual([]);
	});
});
