import { describe, expect, it } from 'vitest';
import { pickTake, shareDiffs, takesSection, wonText, type Picked, type TakeRun } from './takes.js';

const take = (k: number, over: Partial<TakeRun> = {}): TakeRun => ({
	k,
	model: null,
	outcome: 'green',
	rounds: 0,
	lines: 10,
	usd: 3,
	side: `factory/1-x-take-2-${String(k)}`,
	...over
});

describe('pickTake', () => {
	it('picks the one green Take alone, over red ones before it', () => {
		const got = pickTake([take(1, { outcome: 'red', rounds: 0 }), take(2, { rounds: 3 })]);
		expect(got).toMatchObject({ take: { k: 2 }, rule: 'alone' });
	});

	it('picks the green Take with the fewest fix rounds', () => {
		const got = pickTake([take(1, { rounds: 2, lines: 1 }), take(2, { rounds: 1, lines: 90 })]);
		expect(got).toMatchObject({ take: { k: 2 }, rule: 'fixRounds' });
	});

	it('then the fewest changed lines among those tied on fix rounds', () => {
		const got = pickTake([
			take(1, { rounds: 1, lines: 40 }),
			take(2, { rounds: 1, lines: 12 }),
			take(3, { rounds: 2, lines: 1 })
		]);
		expect(got).toMatchObject({ take: { k: 2 }, rule: 'lines' });
	});

	it('then the earliest', () => {
		const got = pickTake([take(1, { outcome: 'failed' }), take(2), take(3)]);
		expect(got).toMatchObject({ take: { k: 2 }, rule: 'earliest' });
	});

	it('picks the earliest Take that built when none is green', () => {
		const got = pickTake([
			take(1, { outcome: 'questions' }),
			take(2, { outcome: 'red', rounds: 3 }),
			take(3, { outcome: 'red', rounds: 0 })
		]);
		expect(got).toMatchObject({ take: { k: 2 }, rule: 'noneGreen' });
	});

	it('picks nothing when no Take built', () => {
		expect(
			pickTake([
				take(1, { outcome: 'failed' }),
				take(2, { outcome: 'noChange' }),
				take(3, { outcome: 'notStarted' })
			])
		).toBeNull();
	});
});

describe('takesSection', () => {
	it('lists each Take of each Ticket, marks the winner and says why it won', () => {
		const text = takesSection(
			[
				{
					ticket: '2',
					takes: [
						take(1, { model: 'opus', rounds: 1, usd: 4.5 }),
						take(2, { model: 'sonnet', side: null }),
						take(3, { outcome: 'notStarted', why: 'the daily limit', side: null })
					],
					picked: { k: 2, rule: 'fixRounds' }
				},
				{
					ticket: '5',
					takes: [take(1, { outcome: 'failed', why: 'it reached\nits budget', side: null })],
					picked: null
				}
			],
			(id) => `#${id}`,
			(id) => (id === '2' ? 'Share it' : undefined)
		);
		expect(text).toBe(
			[
				'## Takes',
				'',
				'Nightjar built these Tickets more than once from the same commit and kept the best Take.',
				'',
				'### #2 Share it',
				'',
				'- Take 1 on opus: green, 1 fix round, $4.50, kept on `factory/1-x-take-2-1`',
				'- Take 2 on sonnet: green, 0 fix rounds, $3.00, **the winner**, now the Ticket’s commit',
				'- Take 3 on the default model: not started: the daily limit',
				'',
				'Take 2 won: of the green Takes, it needed the fewest fix rounds.',
				'',
				'### #5',
				'',
				'- Take 1 on the default model: failed: it reached its budget, 0 fix rounds, $3.00',
				'',
				'No Take built, so the Ticket was handed back.'
			].join('\n')
		);
	});

	it('says when a Ticket’s Takes came from its Workflow, and still names each Take’s model', () => {
		const text = takesSection(
			[
				{
					ticket: '2',
					workflow: 'bugfix',
					takes: [take(1, { model: 'opus' }), take(2, { model: 'sonnet' })],
					picked: { k: 1, rule: 'judge' }
				},
				{ ticket: '3', takes: [take(1), take(2)], picked: { k: 1, rule: 'alone' } }
			],
			(id) => `#${id}`,
			() => undefined
		);
		expect(text).toContain(
			'### #2\n\nThe Ticket has no **Takes:** line, so its Takes came from the Workflow `bugfix`.\n\n- Take 1 on opus: green'
		);
		expect(text).toContain('- Take 2 on sonnet: green');
		expect(text.match(/came from the Workflow/g)).toHaveLength(1);
	});

	it('says the judge picked the winner, with its reason, or why it left the pick to the fixed rule', () => {
		const section = (picked: Picked) =>
			takesSection(
				[{ ticket: '2', takes: [take(1), take(2)], picked }],
				(id) => `#${id}`,
				() => undefined
			);
		expect(
			section({ k: 2, rule: 'judge', reason: 'It tests the escape.\nTake 1 does not.' })
		).toContain('Take 2 won: the judge picked it: It tests the escape. Take 1 does not.');
		expect(section({ k: 1, rule: 'earliest', unjudged: 'it reached its cap of $3.00' })).toContain(
			'Take 1 won: the green Takes tied on fix rounds and changed lines, and it was the earliest. The judge left the pick to the fixed rule: it reached its cap of $3.00.'
		);
	});
});

describe('wonText', () => {
	it('is the rule alone when no judge ran', () => {
		expect(wonText({ rule: 'alone' })).toBe('it was the only green Take');
	});
});

describe('shareDiffs', () => {
	it('cuts each diff to an equal share, marking a cut one truncated', () => {
		const long = { text: 'x'.repeat(40), truncated: false };
		const short = { text: 'y'.repeat(10), truncated: false };
		expect(shareDiffs([long, short, short], 60)).toEqual([
			{ text: 'x'.repeat(20), truncated: true },
			short,
			short
		]);
	});

	it('keeps a diff already cut marked truncated', () => {
		const cut = { text: 'z'.repeat(5), truncated: true };
		expect(shareDiffs([cut, cut], 60)).toEqual([cut, cut]);
	});
});
