// How each limit that ends the fix rounds names itself.
import { describe, expect, it } from 'vitest';
import { STOP_CAUSES, stopClause, type FixStop } from './fix-stop.js';

const stop = (cause: FixStop['cause']): FixStop => ({
	cause,
	rounds: 1,
	limit: 3,
	spent: 13.6,
	cap: 15
});

describe('stopClause', () => {
	it('names the money cap with what was spent of it, and the rounds run of the limit', () => {
		expect(stopClause(stop('money cap'))).toBe(
			'the money cap ($13.60 of $15.00) ended the fix rounds after 1 of 3'
		);
	});

	it('names the round count and the rounds run of the limit', () => {
		expect(stopClause({ ...stop('round count'), rounds: 3 })).toBe(
			'the round count ended the fix rounds after 3 of 3'
		);
	});

	it('has a sentence for every cause in the closed set', () => {
		for (const cause of STOP_CAUSES) {
			expect(stopClause(stop(cause))).toContain('ended the fix rounds after 1 of 3');
		}
	});
});
