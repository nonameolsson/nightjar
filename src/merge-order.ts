// The order a repo's pull requests in line are best merged in, and whose turn it is for a Conflict fix, from test merges already made: reads no file and runs no git.
import type { TestMergeAnswer, TestMerges } from './test-merges.js';

export interface InLine {
	readonly number: number;
	// the Code host says it conflicts with the base
	readonly conflicting: boolean;
}

export interface ClashWith {
	readonly number: number;
	readonly files: readonly string[];
}

export interface Ordered {
	readonly number: number;
	readonly clean: boolean;
	// the files it conflicts with the base in
	readonly conflicts: readonly string[];
	// the others in line it clashes with, the lowest number first
	readonly clashes: readonly ClashWith[];
	readonly anyOrder: boolean;
}

export type Turn =
	| { readonly kind: 'fix'; readonly number: number }
	// no Conflict fix starts: this clean one can be merged now
	| { readonly kind: 'merge'; readonly number: number }
	| { readonly kind: 'none' };

function described(inLine: readonly InLine[], merges: TestMerges | undefined): Ordered[] {
	const numbers = new Set(inLine.map((p) => p.number));
	const tested = new Map(merges?.pulls.map((p) => [p.number, p]));
	return inLine.map(({ number, conflicting }) => {
		const merged = tested.get(number);
		const conflicts = merged?.conflicts;
		const clashes = (merges?.clashes ?? [])
			.flatMap(({ pulls: [a, b], files }): ClashWith[] => {
				if (a !== number && b !== number) return [];
				const other = a === number ? b : a;
				return numbers.has(other) ? [{ number: other, files }] : [];
			})
			.sort((a, b) => a.number - b.number);
		const clean = !conflicting && merged?.unclean !== true && (conflicts?.length ?? 0) === 0;
		return {
			number,
			clean,
			conflicts: conflicts ?? [],
			clashes,
			// one that was never test-merged is not known to clash with nothing
			anyOrder: clean && conflicts !== undefined && clashes.length === 0
		};
	});
}

// The one that clashes with the fewest of those `left`, the lowest number on a tie.
function fewestClashes(left: ReadonlySet<Ordered>): Ordered | undefined {
	const numbers = new Set([...left].map((p) => p.number));
	const count = (p: Ordered) => p.clashes.filter((c) => numbers.has(c.number)).length;
	return [...left].sort((a, b) => count(a) - count(b) || a.number - b.number)[0];
}

// With a fault for an answer the order is by the Code host's word alone.
export function mergeOrder(inLine: readonly InLine[], answer: TestMergeAnswer): readonly Ordered[] {
	const all = described(inLine, answer.kind === 'merges' ? answer : undefined).sort(
		(a, b) => a.number - b.number
	);
	const order = all.filter((p) => p.anyOrder);
	const clean = new Set(all.filter((p) => p.clean && !p.anyOrder));
	const conflicting = new Set(all.filter((p) => !p.clean));
	for (let next = fewestClashes(clean); next; next = fewestClashes(clean)) {
		order.push(next);
		clean.delete(next);
		const hit = new Set(next.clashes.map((c) => c.number));
		for (const other of clean) {
			if (!hit.has(other.number)) continue;
			// once `next` is merged this one conflicts, so it waits with the conflicting ones
			clean.delete(other);
			conflicting.add(other);
		}
	}
	for (let next = fewestClashes(conflicting); next; next = fewestClashes(conflicting)) {
		order.push(next);
		conflicting.delete(next);
	}
	return order;
}

// `mayTake` holds the pull requests the Conflict fix pass may take today.
export function conflictFixTurn(order: readonly Ordered[], mayTake: ReadonlySet<number>): Turn {
	const merge = order.find((p) => p.clean);
	if (merge) return { kind: 'merge', number: merge.number };
	const fix = order.find((p) => mayTake.has(p.number));
	return fix ? { kind: 'fix', number: fix.number } : { kind: 'none' };
}
