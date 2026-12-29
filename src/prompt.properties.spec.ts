import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { holds } from './fakes/property.js';
import { PROOF_VERDICTS } from './proof.js';
import {
	ISSUE_FIXERS,
	PRIOR_OUTCOMES,
	criterionKey,
	joinAxes,
	priorIssues,
	readFeedbackAnswer,
	readReview,
	sameIssue,
	unmetIssues,
	type Declined,
	type PriorIssue,
	type ReviewIssue
} from './prompt.js';
import { VERIFIER_RESULTS } from './verifier.js';

// a few names that collide, and any words
const file = fc.oneof(fc.constantFrom('a.ts', 'b.ts'), fc.string());
const problem = fc.oneof(
	fc.constantFrom('Twice.', 'A typo.'),
	fc.string({ unit: 'binary' }),
	fc.string({ minLength: 200, maxLength: 600 })
);
const issue: fc.Arbitrary<ReviewIssue> = fc.record(
	{ file, problem, fix: fc.constantFrom(...ISSUE_FIXERS), line: fc.nat() },
	{ requiredKeys: ['file', 'problem', 'fix'] }
);
const prior: fc.Arbitrary<PriorIssue> = fc.record({
	issue,
	answer: fc.oneof(
		fc.constantFrom('fixed' as const, 'left' as const),
		fc.record({ declined: fc.string() })
	)
});

// what a scoped Review's Session may answer: numbers it was not given, outcomes that are none, `inRound` left out
const answer = fc.record({
	summary: fc.string(),
	prior: fc.array(
		fc.record(
			{
				issue: fc.integer({ min: -1, max: 8 }),
				outcome: fc.oneof(fc.constantFrom<string>(...PRIOR_OUTCOMES), fc.string()),
				line: fc.nat()
			},
			{ requiredKeys: ['issue', 'outcome'] }
		),
		{ maxLength: 10 }
	),
	issues: fc.array(
		fc.record(
			{ file, problem, fix: fc.constantFrom(...ISSUE_FIXERS), inRound: fc.boolean() },
			{ requiredKeys: ['file', 'problem'] }
		),
		{ maxLength: 8 }
	)
});
const priors = fc.array(prior, { maxLength: 6 });

const scoped = (output: unknown, given: readonly PriorIssue[]) => {
	const review = readReview(output, given);
	if (review === null) throw new Error('the answer does not read');
	return review;
};
type Named = Pick<ReviewIssue, 'file' | 'problem'>;
const has = (list: readonly Named[], one: Named) =>
	list.some((i) => i.file === one.file && i.problem === one.problem);

describe('the answer of a Review after a round', () => {
	it('answers each prior issue once, and only "fixed" or a decline takes one away', async () => {
		await holds(
			fc.property(priors, answer, (given, said) => {
				const review = scoped(said, given);
				expect(review.prior).toHaveLength(given.length);
				for (const [n, p] of given.entries()) {
					const got = review.prior?.[n];
					expect(got).toMatchObject({ file: p.issue.file, problem: p.issue.problem });
					const about = said.prior.filter((a) => a.issue === n + 1);
					const calledFixed = about.some((a) => a.outcome === 'fixed');
					if (!calledFixed && typeof p.answer !== 'object')
						expect(got?.outcome).toBe('still there');
					if (about.length === 1 && about[0]?.outcome === 'still there') {
						expect(got?.outcome).toBe('still there');
					}
					if (got?.outcome === 'still there') expect(has(review.issues, p.issue)).toBe(true);
				}
			})
		);
	});

	it('holds each new issue or notes it, and notes only one the round did not make', async () => {
		await holds(
			fc.property(priors, answer, (given, said) => {
				const review = scoped(said, given);
				const advisory = review.advisory ?? [];
				const still = (review.prior ?? []).filter((p) => p.outcome === 'still there');
				for (const fresh of said.issues) {
					expect(has(review.issues, fresh) || has(advisory, fresh)).toBe(true);
					if (fresh.inRound !== false) expect(has(review.issues, fresh)).toBe(true);
				}
				for (const a of advisory) {
					expect(said.issues.some((f) => f.inRound === false && has([a], f))).toBe(true);
				}
				for (const i of review.issues) {
					expect(has(still, i) || has(said.issues, i)).toBe(true);
				}
				expect(review.verdict).toBe(review.issues.length === 0 ? 'approve' : 'changes');
			})
		);
	});

	it('never lists an issue as both held and advisory', async () => {
		await holds(
			fc.property(priors, answer, (given, said) => {
				const review = scoped(said, given);
				for (const a of review.advisory ?? []) {
					expect(review.issues.some((i) => sameIssue(a, i))).toBe(false);
				}
			})
		);
	});

	it('reads as a Review or as none, whatever the Session answered', async () => {
		const anything = fc.oneof(
			fc.anything(),
			fc.record({ summary: fc.string(), prior: fc.anything(), issues: fc.array(fc.anything()) })
		);
		await holds(
			fc.property(priors, anything, (given, output) => {
				expect(() => readReview(output, given)).not.toThrow();
			})
		);
	});
});

describe('the criteria of a Review after a round', () => {
	const words = fc.oneof(fc.constantFrom('it works', '- [ ] it  works'), fc.string());
	const ticket = fc.integer({ min: 1, max: 3 });
	const criteria = fc.array(
		fc.record(
			{
				ticket,
				criterion: words,
				status: fc.constantFrom('met' as const, 'not met' as const, 'unverified' as const),
				evidence: fc.string(),
				fix: fc.constantFrom(...ISSUE_FIXERS)
			},
			{ requiredKeys: ['ticket', 'criterion', 'status', 'evidence'] }
		),
		{ maxLength: 5 }
	);
	const verified = fc.array(
		fc.record(
			{
				ticket: ticket.map(String),
				criterion: words,
				result: fc.constantFrom(...VERIFIER_RESULTS),
				spec: fc.string(),
				reason: fc.string()
			},
			{ requiredKeys: ['ticket', 'criterion', 'result'] }
		),
		{ maxLength: 4 }
	);
	const proofs = fc.array(
		fc.record({
			ticket: ticket.map(String),
			criterion: words,
			file: fc.constantFrom('a.spec.ts', 'b.spec.ts'),
			verdict: fc.constantFrom(...PROOF_VERDICTS)
		}),
		{ maxLength: 4 }
	);

	// the Spec axis of a scoped Review, which lists no issue of a criterion itself
	it('holds each unmet one with an issue, which the next Review judges again as a criterion', async () => {
		await holds(
			fc.property(criteria, verified, proofs, (listed, results, ran) => {
				const spec = {
					kind: 'reviewed' as const,
					summary: '',
					issues: unmetIssues(listed),
					criteria: listed
				};
				const review = joinAxes({ standards: { kind: 'skipped' }, spec }, ran, [], results);
				const unmet = [
					...listed
						.filter((c) => c.status === 'not met')
						.map((c) => ({ ticket: String(c.ticket), criterion: c.criterion })),
					...results.filter((r) => r.result === 'not met')
				];
				for (const c of unmet) {
					expect(
						review?.issues.some(
							(i) => i.file === `#${c.ticket}` && i.problem.includes(criterionKey(c.criterion))
						)
					).toBe(true);
				}
				if (unmet.length > 0) expect(review?.verdict).toBe('changes');
				expect(priorIssues(review?.issues ?? [], 'spec', [])).toEqual([]);
			})
		);
	});

	it('holds each one the Spec axis calls not met with an issue, though a round declined every issue before', async () => {
		await holds(
			fc.property(criteria, verified, proofs, (listed, results, ran) => {
				const joined = (declined: readonly Declined[]) => {
					const issues = unmetIssues(listed);
					const spec = { kind: 'reviewed' as const, summary: '', issues, criteria: listed };
					const axes = { standards: { kind: 'skipped' as const }, spec };
					return joinAxes(axes, ran, declined, results)?.issues ?? [];
				};
				const left = joined(joined([]).map((i) => ({ ...i, reason: 'It is meant.' })));
				for (const c of listed.filter((c) => c.status === 'not met')) {
					const key = criterionKey(c.criterion);
					expect(
						left.some((i) => i.file === `#${String(c.ticket)}` && i.problem.includes(key))
					).toBe(true);
				}
			})
		);
	});
});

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
