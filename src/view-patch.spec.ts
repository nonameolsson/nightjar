import { describe, expect, it } from 'vitest';
import { viewPatch, viewPatched } from './view-patch.js';

describe('viewPatch', () => {
	const was = '<ol><li a>1</li><li b>2</li></ol><p>2 lines</p>';
	const now = '<ol><li a>1</li><li b>2</li><li c>3</li></ol><p>3 lines</p>';

	it('names each piece still the same by its number and sends the rest', () => {
		const parts = viewPatch(was, now);
		expect(parts).toEqual([0, 1, '<li b>2</li><li c>3</li></ol><p>3 lines</p>']);
		expect(viewPatched(was, parts)).toBe(now);
	});

	it('sends a view whole against nothing', () => {
		expect(viewPatch('', now)).toEqual([now]);
		expect(viewPatched('', viewPatch('', now))).toBe(now);
	});

	it('makes a view that shrank or changed in the middle', () => {
		const changed = '<ol><li a>one</li><li b>2</li></ol><p>2 lines</p>';
		expect(viewPatched(was, viewPatch(was, changed))).toBe(changed);
		expect(viewPatched(now, viewPatch(now, was))).toBe(was);
	});
});
