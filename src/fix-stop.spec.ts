// How each limit that ends the fix rounds names itself.
import { describe, expect, it } from 'vitest';
import { STOP_CAUSES, stopClause, stopSentence, type FixStop } from './fix-stop.js';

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
			'the money cap ($13.60 of $15.00) was reached after 1 of 3 fix rounds'
		);
	});

	it('says every fix round ran when the round count ended them', () => {
		expect(stopClause({ ...stop('round count'), rounds: 3 })).toBe('Nightjar ran all 3 fix rounds');
	});

	it('says a fix round left the same failure, and how many of the limit ran', () => {
		expect(stopClause(stop('same failure'))).toBe(
			'a fix round left the same failure as before, so Nightjar stopped after 1 of 3 fix rounds'
		);
	});

	it('has a sentence for every cause in the closed set, naming the rounds run of the limit', () => {
		for (const cause of STOP_CAUSES) {
			expect(stopClause(stop(cause))).toContain('1 of 3');
		}
	});
});

describe('stopSentence', () => {
	it('is the clause as a sentence of its own', () => {
		expect(stopSentence(stop('same failure'))).toBe(
			'A fix round left the same failure as before, so Nightjar stopped after 1 of 3 fix rounds.'
		);
	});
});
