import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
	CAUSE_FAMILIES,
	CAUSES,
	STEP_RANK,
	causeArticle,
	causeMove,
	causeOf,
	causeWords,
	rankSteps,
	stepKind,
	stepsOf
} from './cause.js';
import * as run from './run.js';

describe('the Article of a Cause', () => {
	it('is a docs Article for every Cause, which the footer of its comment links', () => {
		for (const cause of CAUSES) {
			expect(causeArticle(cause), cause).toMatch(/^[a-z-]+$/);
		}
		expect(causeArticle('tripwire')).toBe('pull-request');
		expect(causeArticle('check')).toBe('red-check');
		expect(causeArticle('machine')).toBe('troubleshooting');
		expect(causeArticle('question')).toBe('the-go');
	});
});

describe('a Cause’s move on the page', () => {
	it('names the pull request only where there is one, and says what happens where no Go is due', () => {
		expect(causeMove('review', false)).not.toContain('pull request');
		expect(causeMove('note', false)).not.toContain('pull request');
		expect(causeMove('tripwire', false)).not.toContain('pull request');
		expect(causeMove('review', true)).toMatch(/needs no Go\.$/);
		expect(causeMove('pullChecks', true)).toMatch(/needs no Go\.$/);
		expect(causeMove('outOfReach', false)).toContain('give the Go again');
		expect(causeMove('check', true)).toBe(causeWords('check').move);
	});

	it('lists what is held for safety first in Your move', () => {
		expect(CAUSE_FAMILIES[0]?.family).toBe('held');
	});
});

describe('the Causes', () => {
	it('puts every Cause in exactly one family, each family named once', () => {
		const listed = CAUSE_FAMILIES.flatMap((f) => f.causes);
		expect([...listed].sort()).toEqual([...CAUSES].sort());
		expect(new Set(CAUSE_FAMILIES.map((f) => f.name)).size).toBe(CAUSE_FAMILIES.length);
	});

	it('gives every Cause a label and a move of its own, the move one sentence', () => {
		const labels = CAUSES.map((c) => causeWords(c).label);
		expect(new Set(labels).size).toBe(CAUSES.length);
		for (const cause of CAUSES) {
			const { label, move } = causeWords(cause);
			expect(label).not.toBe('');
			expect(move).toMatch(/^[A-Z].*\.$/);
			expect(move.split('. ')).toHaveLength(1);
		}
	});

	it('gives every Cause at least one act, each only once, and Answer to a question alone', () => {
		for (const cause of CAUSES) {
			const { acts } = causeWords(cause);
			expect(acts.length).toBeGreaterThan(0);
			expect(new Set(acts).size).toBe(acts.length);
		}
		expect(CAUSES.filter((c) => causeWords(c).acts.includes('answer'))).toEqual(['question']);
	});

	it("lists the person's own Causes first and unknown last", () => {
		expect(CAUSES[0]).toBe('question');
		expect(CAUSES.at(-1)).toBe('unknown');
	});

	it('ends the list with Stranded, tripwire, secretFound and unknown, each with the words and acts of its move', () => {
		expect(CAUSES.slice(-4)).toEqual(['stranded', 'tripwire', 'secretFound', 'unknown']);
		expect(causeWords('tripwire')).toEqual({
			label: 'Tripwire',
			move: 'Read the Tripwires on the pull request: undo a change you do not want, or name its file in the Feature, then give the Go again.',
			acts: ['pull', 'go']
		});
		expect(causeWords('secretFound')).toEqual({
			label: 'Secret found',
			move: "Revoke the secret, remove it from the branch's history, then give the Go again.",
			acts: ['go', 'feature']
		});
		expect(causeWords('stranded').move).toBe(
			'Give the Go again, and Nightjar goes on from where it stopped.'
		);
	});

	it('says each Cause’s move as the table of its Article does', () => {
		const article = readFileSync(
			new URL('../docs/articles/learn/the-cause.md', import.meta.url),
			'utf8'
		);
		const table = article.split('## Every Cause, and its move')[1]?.split('\n## ')[0] ?? '';
		// a cell may break a move into two sentences, where the page has one
		const plain = (text: string) =>
			text
				.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
				.replace(/[.:;] (\w)/g, (_, next: string) => `, ${next.toLowerCase()}`)
				.trim();
		const moves = new Map(
			table
				.split('\n')
				.filter((row) => row.startsWith('| '))
				.map((row) => row.split('|').slice(1, -1).map(plain))
				.map((cells) => [cells[0], cells.at(-1)])
		);
		for (const cause of CAUSES) {
			const { label, move } = causeWords(cause);
			expect(moves.get(label), label).toBe(plain(move));
		}
	});

	it('words a Ticket that fails the Ticket contract as Ticket to fix, in the Answer or decide family, with Open on the Tracker as its act', () => {
		expect(causeWords('contract')).toEqual({
			label: 'Ticket to fix',
			move: 'Fix what the comment names, then give the Go again.',
			acts: ['tracker']
		});
		expect(CAUSE_FAMILIES.find((f) => f.family === 'decide')?.causes).toContain('contract');
		expect(CAUSES).toContain('contract');
		expect(causeWords('contract').label).toBe('Ticket to fix');
		expect(causeOf('contract')).toBe('contract');
		// Out of reach no longer names a Ticket that fails the contract
		expect(causeWords('outOfReach').move).not.toMatch(/Ticket contract/);
	});

	it('reads a recorded Cause as it is, and none or one it does not know as unknown', () => {
		expect(causeOf('conflict')).toBe('conflict');
		expect(causeOf('tripwire')).toBe('tripwire');
		expect(causeOf('secretFound')).toBe('secretFound');
		expect(causeOf(undefined)).toBe('unknown');
		expect(causeOf('somethingNewer')).toBe('unknown');
		expect(causeOf(3)).toBe('unknown');
	});

	it('is what @nonameolsson/nightjar/run exports, and the words the Status note uses', () => {
		expect(run.causeWords).toBe(causeWords);
		expect(run.CAUSES).toBe(CAUSES);
	});
});

describe('the rank of Hand-back steps', () => {
	const KIND_ORDER = ['question', 'hold', 'other'];

	it('orders every Cause, each once', () => {
		expect([...STEP_RANK].sort()).toEqual([...CAUSES].sort());
		expect(new Set(STEP_RANK).size).toBe(STEP_RANK.length);
	});

	it('puts the questions first, then the holds for safety, then the rest, with unknown last', () => {
		const kinds = STEP_RANK.map(stepKind);
		expect(kinds.map((k) => KIND_ORDER.indexOf(k))).toEqual(
			kinds.map((k) => KIND_ORDER.indexOf(k)).sort((a, b) => a - b)
		);
		expect(STEP_RANK.filter((c) => stepKind(c) === 'question')).toEqual(['review', 'question']);
		expect(STEP_RANK.filter((c) => stepKind(c) === 'hold')).toEqual(['tripwire', 'secretFound']);
		expect(STEP_RANK.at(-1)).toBe('unknown');
	});

	it("orders a hand-back's steps by it, whatever order they came in, keeping steps of one Cause in theirs", () => {
		expect(
			rankSteps([
				{ cause: 'note' },
				{ cause: 'tripwire' },
				{ cause: 'check', ticket: '2' },
				{ cause: 'review' },
				{ cause: 'check', ticket: '3' }
			])
		).toEqual([
			{ cause: 'review' },
			{ cause: 'tripwire' },
			{ cause: 'check', ticket: '2' },
			{ cause: 'check', ticket: '3' },
			{ cause: 'note' }
		]);
		// a Tripwire and an open question: the question first, as a pick can change the branch
		expect(rankSteps([{ cause: 'tripwire' }, { cause: 'review' }]).map((s) => s.cause)).toEqual([
			'review',
			'tripwire'
		]);
	});

	it('reads the steps a hand-back recorded as they are, and one that recorded none as one step of its Cause', () => {
		const steps = [{ cause: 'review' as const, issues: [0] }, { cause: 'tripwire' as const }];
		expect(stepsOf({ cause: 'review', steps })).toBe(steps);
		expect(stepsOf({ cause: 'tripwire' })).toEqual([{ cause: 'tripwire' }]);
		expect(stepsOf({ cause: 'check', steps: [] })).toEqual([{ cause: 'check' }]);
		// one for Tickets that wait names the Blocking Features beside its Cause
		expect(stepsOf({ cause: 'question', blocking: ['471'] })).toEqual([
			{ cause: 'question', blocking: ['471'] }
		]);
		// a hand-back from before Causes were
		expect(stepsOf({})).toEqual([{ cause: 'unknown' }]);
	});
});
