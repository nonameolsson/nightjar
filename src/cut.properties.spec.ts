import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { cutText, readCut, type Cut } from './cut.js';
import { holds } from './fakes/property.js';
import { ISSUE_FIXERS, REVIEW_AXES } from './prompt.js';

const words = fc.string({ unit: 'binary' });
// no record without a prototype: none reads back as one, and strict equality tells the two apart
const choice = fc.record(
	{
		letter: fc.constantFrom('A', 'B', 'C', 'D'),
		label: words,
		consequence: words,
		recommended: fc.boolean()
	},
	{ noNullPrototype: true }
);
const fields = {
	file: words,
	problem: words,
	fix: fc.constantFrom(...ISSUE_FIXERS),
	line: fc.nat(),
	axis: fc.constantFrom(...REVIEW_AXES),
	choices: fc.array(choice, { minLength: 2, maxLength: 4 })
};
const issue = fc.record(fields, {
	requiredKeys: ['file', 'problem', 'fix'],
	noNullPrototype: true
});
const declined = fc.record(
	{ ...fields, reason: words },
	{ requiredKeys: ['file', 'problem', 'fix', 'reason'], noNullPrototype: true }
);

const cut: fc.Arbitrary<Cut> = fc.record(
	{
		work: fc.constant('reviewRound' as const),
		ticket: fc.constant(null),
		session: words,
		spent: fc.double({ min: 0, noNaN: true, noDefaultInfinity: true }),
		rounds: fc.nat(),
		quickRounds: fc.nat(),
		summaries: fc.array(words, { maxLength: 3 }),
		review: fc.record(
			{
				round: fc.nat(),
				issues: fc.array(issue, { maxLength: 4 }),
				declined: fc.array(declined, { maxLength: 3 }),
				advisory: fc.array(issue, { maxLength: 4 }),
				whole: fc.subarray([...REVIEW_AXES])
			},
			{ requiredKeys: ['round', 'issues', 'declined'], noNullPrototype: true }
		)
	},
	{ noNullPrototype: true }
);

describe('the note of a cut Review round', () => {
	it('reads back as written', async () => {
		await holds(
			fc.property(cut, (written) => {
				expect(readCut(cutText(written))).toStrictEqual(written);
			})
		);
	});
});
