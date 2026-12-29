// Test merges kept in memory, for the specs of what works from them: a spec says which pull requests conflict with the base and which two clash, and every other one is clean.
import type { PullBranch, TestMergeAnswer } from '../test-merges.js';

export class FakeTestMerges {
	// why git cannot answer; null while it can
	fault: string | null = null;
	// the files a pull request conflicts with the base in, by its number
	readonly conflicts = new Map<number, readonly string[]>();
	// the pairs that clash, the lower number first
	readonly clashes: (readonly [number, number])[] = [];
	// the files a pair clashes in, by its numbers as `1-2`; a pair with none here clashes in `1-2.txt`
	readonly clashFiles = new Map<string, readonly string[]>();
	// each time it was asked: the numbers, and the answer of the last time it was given back
	readonly asked: {
		readonly numbers: readonly number[];
		readonly before: TestMergeAnswer | undefined;
	}[] = [];

	of = (
		pulls: readonly PullBranch[],
		before: TestMergeAnswer | undefined
	): Promise<TestMergeAnswer> => {
		const numbers = pulls.map((p) => p.number);
		this.asked.push({ numbers, before });
		if (this.fault !== null) return Promise.resolve({ kind: 'fault', reason: this.fault });
		return Promise.resolve({
			kind: 'merges',
			tips: { base: 'base', branches: {} },
			pulls: pulls.map((p) => ({ ...p, conflicts: this.conflicts.get(p.number) ?? [] })),
			clashes: this.clashes
				.filter((pair) => pair.every((n) => numbers.includes(n)))
				.map((pair) => ({
					pulls: pair,
					files: this.clashFiles.get(pair.join('-')) ?? [`${pair.join('-')}.txt`]
				})),
			unread: []
		});
	};
}
