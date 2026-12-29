import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { holds } from './fakes/property.js';
import { readFeedbackAnswer } from './prompt.js';

const text = fc.string({ unit: 'grapheme', maxLength: 30 });

// an item of the shape the schema asked for, but for `noChange`, which an older answer lacks and a Session may write wrongly
const item = fc.record(
	{
		feedbackId: text,
		answered: fc.boolean(),
		noChange: fc.oneof(fc.boolean(), fc.constantFrom<unknown>('true', 'false', 1, null, {})),
		note: text
	},
	{ requiredKeys: ['feedbackId', 'answered', 'note'] }
);
// what is no item: it lacks an id, or is no object at all
const junk = fc.oneof(
	fc.constantFrom<unknown>(null, 1, 'comment:1', [], {}),
	fc.record({ answered: fc.boolean(), noChange: fc.boolean(), note: text })
);

// what a Session may write for `noChange` that does not say the piece needed none; an older answer leaves it out
const unsaid = fc.constantFrom<object>(
	{},
	...[false, 'true', 'false', 1, null, {}].map((noChange) => ({ noChange }))
);
const words = fc.record({ id: text, note: text });
// each entry of an answer, made together with the items it must be read as
const entry: fc.Arbitrary<{ readonly given: unknown; readonly read: readonly object[] }> = fc.oneof(
	words.map(({ id, note }) => ({
		given: { feedbackId: id, answered: true, noChange: true, note },
		read: [{ id, answered: true, noChange: true, note }]
	})),
	fc.tuple(words, unsaid).map(([{ id, note }, none]) => ({
		given: { feedbackId: id, answered: true, ...none, note },
		read: [{ id, answered: true, note }]
	})),
	fc
		.tuple(words, fc.oneof(unsaid, fc.constant({ noChange: true })))
		.map(([{ id, note }, none]) => ({
			given: { feedbackId: id, answered: false, ...none, note },
			read: [{ id, answered: false, note }]
		})),
	junk.map((given) => ({ given, read: [] }))
);

describe("a Feedback round's answer", () => {
	it('keeps every item in order, and marks no change only on an answered one that said so', async () => {
		await holds(
			fc.property(fc.array(entry, { maxLength: 8 }), text, (entries, summary) => {
				const read = readFeedbackAnswer({
					outcome: 'answered',
					summary,
					items: entries.map((e) => e.given)
				});
				expect(read).toStrictEqual({
					outcome: 'answered',
					summary,
					items: entries.flatMap((e) => e.read)
				});
			})
		);
	});

	it('is read, or refused with null, whatever it holds', async () => {
		const loose = fc.record(
			{
				outcome: fc.oneof(fc.constantFrom('answered', 'blocked'), fc.anything()),
				summary: fc.oneof(text, fc.anything()),
				items: fc.oneof(fc.array(fc.oneof(item, fc.anything())), fc.anything()),
				blocker: fc.anything()
			},
			{ requiredKeys: [] }
		);
		await holds(
			fc.property(fc.oneof(loose, fc.anything()), (output) => {
				const read = readFeedbackAnswer(output);
				if (read === null) return;
				expect(['answered', 'blocked']).toContain(read.outcome);
				expect(typeof read.summary).toBe('string');
			})
		);
	});
});
