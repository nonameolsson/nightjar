import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { holds } from './fakes/property.js';
import { conflictFixTurn, mergeOrder, type InLine } from './merge-order.js';
import type { TestMergeAnswer } from './test-merges.js';

const number = fc.integer({ min: 1, max: 9 });
const files = fc.uniqueArray(fc.string({ minLength: 1, maxLength: 6 }), {
	minLength: 1,
	maxLength: 3
});

// the answer may be of other pull requests than those in line: one not tested yet, one out of line
const answer: fc.Arbitrary<TestMergeAnswer> = fc.oneof(
	fc.constant({ kind: 'fault' as const, reason: 'git is not on the PATH.' }),
	fc.record({
		kind: fc.constant('merges' as const),
		tips: fc.constant({ base: 'base', branches: {} }),
		pulls: fc.uniqueArray(
			fc.record({
				number,
				branch: fc.constant('factory/1-x'),
				conflicts: fc.oneof(fc.constant([]), files),
				unclean: fc.boolean()
			}),
			{ selector: (p) => p.number, maxLength: 9 }
		),
		clashes: fc.uniqueArray(
			fc.record({
				pulls: fc
					.tuple(number, number)
					.filter(([a, b]) => a !== b)
					.map(([a, b]): [number, number] => (a < b ? [a, b] : [b, a])),
				files
			}),
			{ selector: (c) => c.pulls.join('-'), maxLength: 20 }
		),
		unread: fc.constant([])
	})
);

const inLine: fc.Arbitrary<InLine[]> = fc.uniqueArray(
	fc.record({ number, conflicting: fc.boolean() }),
	{ selector: (p) => p.number, maxLength: 9 }
);

describe('mergeOrder', () => {
	it('holds each pull request in line once, whatever order they are given in', async () => {
		const given = fc.tuple(inLine, answer).chain(([pulls, said]) =>
			fc.record({
				pulls: fc.constant(pulls),
				said: fc.constant(said),
				shuffled: fc.shuffledSubarray(pulls, { minLength: pulls.length }),
				other:
					said.kind === 'fault'
						? fc.constant(said)
						: fc.record({
								kind: fc.constant(said.kind),
								tips: fc.constant(said.tips),
								pulls: fc.shuffledSubarray([...said.pulls], { minLength: said.pulls.length }),
								clashes: fc.shuffledSubarray([...said.clashes], {
									minLength: said.clashes.length
								}),
								unread: fc.constant(said.unread)
							})
			})
		);
		await holds(
			fc.property(given, ({ pulls, said, shuffled, other }) => {
				const order = mergeOrder(pulls, said);
				expect(order.map((p) => p.number).sort()).toEqual(pulls.map((p) => p.number).sort());
				expect(mergeOrder(shuffled, other)).toEqual(order);
			})
		);
	});

	it('leads with those free to go in any order, then a clean one while there is one', async () => {
		await holds(
			fc.property(inLine, answer, (pulls, said) => {
				const order = mergeOrder(pulls, said);
				const free = order.filter((p) => p.anyOrder);
				expect(order.slice(0, free.length)).toEqual(free);
				for (const p of free) {
					expect(p.clean).toBe(true);
					expect(p.clashes).toEqual([]);
				}
				expect(order[0]?.clean ?? false).toBe(order.some((p) => p.clean));
				for (const p of order.filter((o) => o.clean)) {
					expect(p.conflicts).toEqual([]);
					expect(pulls.find((o) => o.number === p.number)?.conflicting).toBe(false);
					const merged = said.kind === 'merges' && said.pulls.find((o) => o.number === p.number);
					expect(merged && merged.unclean === true).toBeFalsy();
				}
			})
		);
	});

	it('gives a Conflict fix only to one that may be taken, and only when none is clean', async () => {
		await holds(
			fc.property(inLine, answer, fc.uniqueArray(number), (pulls, said, take) => {
				const order = mergeOrder(pulls, said);
				const mayTake = new Set(take);
				const turn = conflictFixTurn(order, mayTake);
				const clean = order.filter((p) => p.clean).map((p) => p.number);
				const takeable = order.filter((p) => mayTake.has(p.number)).map((p) => p.number);
				expect(turn.kind).toBe(clean.length > 0 ? 'merge' : takeable.length > 0 ? 'fix' : 'none');
				if (turn.kind === 'merge') expect(clean).toContain(turn.number);
				if (turn.kind === 'fix') expect(turn.number).toBe(takeable[0]);
			})
		);
	});
});
