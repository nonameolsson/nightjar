import { describe, expect, it } from 'vitest';
import { newSideLines } from './diff.js';

const sorted = (lines: Set<number>) => [...lines].sort((a, b) => a - b);

describe("the lines of a GitHub patch's new side", () => {
	it('holds each added and kept line of every hunk, and no removed one', () => {
		const patch = [
			'@@ -1,4 +1,5 @@ export function f() {',
			' kept 1',
			'-removed',
			'+added 2',
			'+added 3',
			' kept 4',
			'+added 5',
			'@@ -40,3 +41,2 @@',
			' kept 41',
			'-removed',
			'-removed',
			'+added 42',
			'\\ No newline at end of file'
		].join('\n');
		expect(sorted(newSideLines(patch))).toEqual([1, 2, 3, 4, 5, 41, 42]);
	});

	it('reads a hunk header without a count, as GitHub writes one of a single line', () => {
		expect(sorted(newSideLines('@@ -3 +3 @@\n-old\n+new'))).toEqual([3]);
	});

	it('holds no line of a deleted file, nor of a file GitHub gives no patch for', () => {
		expect(sorted(newSideLines('@@ -1,2 +0,0 @@\n-a\n-b'))).toEqual([]);
		expect(sorted(newSideLines(undefined))).toEqual([]);
		expect(sorted(newSideLines(null))).toEqual([]);
	});
});
