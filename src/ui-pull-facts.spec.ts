import { describe, expect, it } from 'vitest';
import { factChip, factMark, marksOf, PULL_FACT_CLASS, PULL_MARKS } from './ui-pull-facts.js';

describe('the facts of an open pull request', () => {
	it('draws each fact with a mark of its own shape, so no hue alone tells them apart', () => {
		const shapes = PULL_MARKS.map((kind) => factMark(kind).replace(/class="[^"]*"/g, ''));
		expect(new Set(shapes).size).toBe(PULL_MARKS.length);
		for (const kind of PULL_MARKS) {
			expect(factMark(kind)).toMatch(
				/^<svg class="fm" viewBox="0 0 14 14" width="14" height="14" aria-hidden="true" focusable="false">/
			);
		}
	});

	it('lists what stands in the way first: a conflict, red Pull checks, changes requested, then running and green', () => {
		expect(PULL_MARKS).toEqual(['conflict', 'red', 'changes', 'running', 'green']);
	});

	it('puts a fact in its chip with its own words, or the words it is given', () => {
		expect(factChip('conflict')).toMatch(/^<span class="pf cf"><svg[^]*<\/svg>conflict<\/span>$/);
		expect(factChip('green', '2 Pull checks green')).toMatch(
			/^<span class="pf chk green"><svg[^]*<\/svg>2 Pull checks green<\/span>$/
		);
		expect(factChip('red', 'a <b>')).toContain('a &#60;b&#62;</span>');
		// the three that stand in the way have the classes the stylesheet puts on a wash
		expect([PULL_FACT_CLASS.conflict, PULL_FACT_CLASS.red, PULL_FACT_CLASS.changes]).toEqual([
			'cf',
			'chk red',
			'ask'
		]);
	});

	it('says more of a fact in its chip’s tooltip when given it', () => {
		expect(factChip('conflict', 'conflict', '1 Conflict fix, $1.00 <&>')).toMatch(
			/^<span class="pf cf" title="1 Conflict fix, \$1\.00 &#60;&#38;&#62;"><svg/
		);
		expect(factChip('conflict')).not.toContain('title=');
	});

	it('reads what the Code host says of a pull request as its marks, worst first', () => {
		expect(marksOf({ checks: 'green', changes: true, conflict: true })).toEqual([
			'conflict',
			'changes',
			'green'
		]);
		expect(marksOf({ checks: 'red' })).toEqual(['red']);
		expect(marksOf({ conflict: false, changes: false })).toEqual([]);
	});
});
