// The note of a Session the usage limit cut off, and which halts keep a piece of work for it.
import { describe, expect, it } from 'vitest';
import { cutText, cutsSession, keepsWork, readCut, type Cut } from './cut.js';
import { DAILY_LIMIT } from './limit.js';

const cut: Cut = {
	work: 'ticket',
	ticket: '2',
	session: 's-1',
	spent: 1.5,
	rounds: 1,
	quickRounds: 0,
	summaries: ['Built #2']
};

const usage = {
	kind: 'paused',
	why: 'the limit',
	limit: { limit: 'usage', window: 'fiveHour', fill: 100 }
} as const;

describe('the note of a cut Session', () => {
	it('reads back what it was written from', () => {
		expect(readCut(cutText(cut))).toEqual(cut);
	});

	it('keeps a Review round’s Advisory issues, the axes the Review after it reads whole and what the last one said changed', () => {
		const round: Cut = {
			...cut,
			work: 'reviewRound',
			ticket: null,
			review: {
				round: 2,
				issues: [{ file: 'b.ts', problem: 'Twice.', fix: 'agent', why: 'One copy is left.' }],
				declined: [],
				advisory: [{ file: 'a.ts', problem: 'A typo.', fix: 'agent', axis: 'spec' }],
				whole: ['standards'],
				whatChanged: 'Marks are escaped once.'
			}
		};
		expect(readCut(cutText(round))).toEqual(round);
	});

	it('keeps the Choices of a person’s issue', () => {
		const choice = { letter: 'A', label: 'Keep it', consequence: 'Nothing moves.' };
		const round: Cut = {
			...cut,
			work: 'reviewRound',
			ticket: null,
			review: {
				round: 1,
				issues: [
					{
						file: 'a.ts',
						problem: 'Which size?',
						fix: 'person',
						choices: [{ ...choice, recommended: true }]
					}
				],
				declined: []
			}
		};
		expect(readCut(cutText(round))).toEqual(round);
	});

	it('reads as none when there is none, or it is not a cut', () => {
		expect(readCut(null)).toBeNull();
		expect(readCut('not json')).toBeNull();
		expect(readCut('{"work":"ticket"}')).toBeNull();
	});
});

describe('which halts keep a piece of work for its Session to go on', () => {
	it('keeps it when the usage limit or paid overage cut its Session off', () => {
		expect(cutsSession(usage)).toBe(true);
		expect(cutsSession({ ...usage, limit: { ...usage.limit, limit: 'overage' } })).toBe(true);
		expect(keepsWork(usage, false)).toBe(true);
	});

	it('throws it away on the daily limit or a pause that is no limit’s, unless it was resumed from a cut', () => {
		const daily = { kind: 'paused', why: 'the day', limit: DAILY_LIMIT } as const;
		const apiKey = { kind: 'paused', why: 'an API key' } as const;
		expect(keepsWork(daily, false)).toBe(false);
		expect(keepsWork(apiKey, false)).toBe(false);
		expect(keepsWork(daily, true)).toBe(true);
	});

	it('keeps it when the Usage reserve refuses a later Session of work whose own Session ran, never before it ran', () => {
		const reserve = { ...usage, limit: { ...usage.limit, limit: 'reserve' } } as const;
		expect(keepsWork(reserve, false)).toBe(false);
		expect(keepsWork(reserve, false, true)).toBe(true);
		expect(keepsWork({ kind: 'paused', why: 'the day', limit: DAILY_LIMIT }, false, true)).toBe(
			false
		);
	});

	it('does the same when every login of the Login pool was paused before the Session, whichever limit is named', () => {
		const refused = { ...usage, limit: { ...usage.limit, refused: true } } as const;
		expect(cutsSession(refused)).toBe(false);
		expect(keepsWork(refused, false)).toBe(false);
		expect(keepsWork(refused, false, true)).toBe(true);
		expect(keepsWork(refused, true)).toBe(true);
	});

	it('keeps it when its login signed out and the others of the Login pool were paused, whichever limit is named', () => {
		for (const limit of ['usage', 'reserve'] as const) {
			const cutOff = { ...usage, limit: { ...usage.limit, limit, cutOff: true } } as const;
			expect(cutsSession(cutOff)).toBe(true);
			expect(keepsWork(cutOff, false)).toBe(true);
		}
	});

	it('never keeps it through a person’s stop', () => {
		expect(keepsWork({ kind: 'aborted' }, true)).toBe(false);
	});
});
