import { describe, expect, it } from 'vitest';
import type { ChoiceQuestion, Feedback } from './code-host.js';
import { settledOf } from './feedback-round.js';

const CHOICES = [
	{ letter: 'A', label: 'Accept the gap', consequence: 'It stays.', recommended: true },
	{
		letter: 'B',
		label: 'Write the entry.',
		consequence: 'The Queue writes it.',
		recommended: false
	}
];

const pickOn = (question: string, id: string, letter: string, note = ''): Feedback => ({
	id,
	kind: 'comment',
	author: 'bea',
	body: `${letter} ${note}`,
	at: '2026-01-01T00:00:00Z',
	trusted: true,
	pick: { question, letter, note }
});

const asked = (id: string, problem: string, pick?: Feedback): ChoiceQuestion => ({
	id,
	problem,
	choices: CHOICES,
	...(pick === undefined ? {} : { pick })
});

describe('the issues a person settled', () => {
	it('are those whose latest pick a commit answered, with the Choice, the note, who picked it and the commit', () => {
		const settled = settledOf(
			[asked('comment:1', 'Gap?', pickOn('comment:1', 'comment:5', 'B', 'keep the log line'))],
			new Map([['comment:5', 'abc1234']])
		);
		expect(settled).toEqual([
			{
				problem: 'Gap?',
				choice: CHOICES[1],
				note: 'keep the log line',
				by: 'bea',
				commit: 'abc1234'
			}
		]);
	});

	it('leave out an issue with no pick, and one whose pick no commit answered yet', () => {
		const settled = settledOf(
			[
				asked('comment:1', 'No pick?'),
				asked('comment:2', 'Not answered?', pickOn('comment:2', 'comment:6', 'A'))
			],
			new Map([['comment:5', 'abc1234']])
		);
		expect(settled).toEqual([]);
	});

	it('leave out an issue whose pick names a letter it has no Choice for', () => {
		const settled = settledOf(
			[asked('comment:1', 'Gap?', pickOn('comment:1', 'comment:5', 'D'))],
			new Map([['comment:5', 'abc1234']])
		);
		expect(settled).toEqual([]);
	});

	it('list an issue two Reviews both raised once, as the later settled it', () => {
		const settled = settledOf(
			[
				asked('comment:1', 'Gap?', pickOn('comment:1', 'comment:5', 'A')),
				asked('comment:9', 'Gap?', pickOn('comment:9', 'comment:12', 'B'))
			],
			new Map([
				['comment:5', 'abc1234'],
				['comment:12', 'def5678']
			])
		);
		expect(settled.map((s) => [s.problem, s.choice.letter, s.commit])).toEqual([
			['Gap?', 'B', 'def5678']
		]);
	});
});
