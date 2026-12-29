import { describe, expect, it } from 'vitest';
import { conflictFixTurn, mergeOrder, type InLine } from './merge-order.js';
import type { TestMergeAnswer } from './test-merges.js';

const clean = (number: number): InLine => ({ number, conflicting: false });
const conflicting = (number: number): InLine => ({ number, conflicting: true });

// What the test merges answered: the files each conflicts with the base in, and the pairs that clash.
function merged(
	numbers: readonly number[],
	pairs: readonly (readonly [number, number])[] = [],
	base: Readonly<Record<number, readonly string[]>> = {}
): TestMergeAnswer {
	return {
		kind: 'merges',
		tips: { base: 'b', branches: {} },
		pulls: numbers.map((number) => ({
			number,
			branch: `factory/${String(number)}`,
			conflicts: base[number] ?? []
		})),
		clashes: pairs.map((pulls) => ({ pulls, files: [`${pulls.join('-')}.txt`] })),
		unread: []
	};
}

const numbers = (order: readonly { readonly number: number }[]) => order.map((p) => p.number);

describe('mergeOrder', () => {
	it('takes the two that do not clash before the one that clashes with both', () => {
		const order = mergeOrder(
			[clean(1), clean(2), clean(3)],
			merged(
				[1, 2, 3],
				[
					[1, 2],
					[1, 3]
				]
			)
		);
		expect(numbers(order)).toEqual([2, 3, 1]);
		expect(order.map((p) => p.anyOrder)).toEqual([false, false, false]);
	});

	it('gives the lower number first of two that clash, whatever order the input is in', () => {
		const first = mergeOrder([clean(4), clean(7)], merged([4, 7], [[4, 7]]));
		const second = mergeOrder([clean(7), clean(4)], merged([7, 4], [[4, 7]]));
		expect(numbers(first)).toEqual([4, 7]);
		expect(second).toEqual(first);
	});

	it('gives for each the files it conflicts in and the others it clashes with', () => {
		const order = mergeOrder(
			[clean(1), conflicting(2)],
			merged([1, 2], [[1, 2]], { 2: ['base.txt'] })
		);
		expect(order).toEqual([
			{
				number: 1,
				clean: true,
				conflicts: [],
				clashes: [{ number: 2, files: ['1-2.txt'] }],
				anyOrder: false
			},
			{
				number: 2,
				clean: false,
				conflicts: ['base.txt'],
				clashes: [{ number: 1, files: ['1-2.txt'] }],
				anyOrder: false
			}
		]);
	});

	it('marks a clean one that clashes with nothing as free to go in any order, and puts it first', () => {
		const order = mergeOrder([clean(1), clean(2), clean(3)], merged([1, 2, 3], [[1, 2]]));
		expect(numbers(order)).toEqual([3, 1, 2]);
		expect(order.map((p) => p.anyOrder)).toEqual([true, false, false]);
	});

	it('counts no clash with a pull request that is not in line', () => {
		const order = mergeOrder([clean(1)], merged([1, 2], [[1, 2]]));
		expect(order).toEqual([{ number: 1, clean: true, conflicts: [], clashes: [], anyOrder: true }]);
	});

	it('puts the conflicting ones after every clean one, the fewest clashes first', () => {
		const order = mergeOrder(
			[conflicting(1), conflicting(2), conflicting(3), clean(4), clean(5)],
			merged(
				[1, 2, 3, 4, 5],
				[
					[1, 2],
					[1, 3],
					[4, 5]
				],
				{ 1: ['a'], 2: ['a'], 3: ['a'] }
			)
		);
		// 5 conflicts once 4 is merged and clashes with none then left; 1 has the most clashes until 2 is taken
		expect(numbers(order)).toEqual([4, 5, 2, 1, 3]);
		expect(order.map((p) => p.clean)).toEqual([true, true, false, false, false]);
	});

	it('does not call one the Code host says conflicts clean, though the test merge found nothing', () => {
		const order = mergeOrder([conflicting(1), clean(2)], merged([1, 2]));
		expect(numbers(order)).toEqual([2, 1]);
		expect(order[1]).toMatchObject({ number: 1, clean: false, anyOrder: false });
	});

	it('does not call one that conflicts by the test merge clean, though the Code host does not say so', () => {
		const order = mergeOrder([clean(1), clean(2)], merged([1, 2], [], { 1: ['a'] }));
		expect(numbers(order)).toEqual([2, 1]);
		expect(order[1]).toMatchObject({ number: 1, clean: false });
	});

	it('does not mark one that was never test-merged as free to go in any order', () => {
		const order = mergeOrder([clean(1)], merged([]));
		expect(order[0]).toMatchObject({ clean: true, anyOrder: false });
	});

	it('orders by the Code host and the lowest number with no test merges', () => {
		const order = mergeOrder([clean(8), conflicting(2), clean(5), conflicting(6)], {
			kind: 'fault',
			reason: 'git is not on the PATH.'
		});
		expect(numbers(order)).toEqual([5, 8, 2, 6]);
		expect(order.map((p) => p.clean)).toEqual([true, true, false, false]);
		expect(order.flatMap((p) => p.clashes)).toEqual([]);
		expect(order.some((p) => p.anyOrder)).toBe(false);
	});
});

describe('conflictFixTurn', () => {
	// 3 clashes with both others, so the order is 1, 2, 3
	const allConflicting = mergeOrder(
		[conflicting(1), conflicting(2), conflicting(3)],
		merged(
			[1, 2, 3],
			[
				[1, 3],
				[2, 3]
			],
			{ 1: ['a'], 2: ['a'], 3: ['a'] }
		)
	);

	it('gives none while any is clean, naming the clean one to merge', () => {
		const order = mergeOrder([conflicting(1), clean(2)], merged([1, 2], [], { 1: ['a'] }));
		expect(conflictFixTurn(order, new Set([1]))).toEqual({ kind: 'merge', number: 2 });
	});

	it('gives the first in the order the pass may take', () => {
		expect(conflictFixTurn(allConflicting, new Set([3, 2, 1]))).toEqual({ kind: 'fix', number: 1 });
	});

	it('passes over one the pass may not take', () => {
		expect(conflictFixTurn(allConflicting, new Set([3, 2]))).toEqual({ kind: 'fix', number: 2 });
	});

	it('gives none when the pass may take no draft', () => {
		expect(conflictFixTurn(allConflicting, new Set())).toEqual({ kind: 'none' });
	});
});
