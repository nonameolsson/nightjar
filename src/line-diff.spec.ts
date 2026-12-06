import { describe, expect, it } from 'vitest';
import { lineDiff } from './line-diff.js';

const SIGN = { add: '+', remove: '-', same: ' ' } as const;
const shown = (before: string, after: string) =>
	lineDiff(before, after).map((l) => `${SIGN[l.op]}${l.text}`);

describe('lineDiff', () => {
	it('gives no line for two empty texts, and every line as same for two equal ones', () => {
		expect(shown('', '')).toEqual([]);
		expect(shown('a\nb\n', 'a\nb\n')).toEqual([' a', ' b']);
	});

	it('removes what went before it adds what came, with the shared lines between kept as they stood', () => {
		expect(shown('a\nb\nc', 'a\nB\nB2\nc')).toEqual([' a', '-b', '+B', '+B2', ' c']);
	});

	it('matches up the lines two texts share in the middle', () => {
		expect(shown('a\nb\nkeep\nc\nd', 'a\nB\nkeep\nC\nd')).toEqual([
			' a',
			'-b',
			'+B',
			' keep',
			'-c',
			'+C',
			' d'
		]);
	});

	it('shows a text that only gained lines, or only lost them', () => {
		expect(shown('', 'x\ny')).toEqual(['+x', '+y']);
		expect(shown('x\ny', '')).toEqual(['-x', '-y']);
		expect(shown('a\nc', 'a\nb\nc')).toEqual([' a', '+b', ' c']);
	});

	it('counts a blank line as a line, and a final line break as the end of the last line only', () => {
		expect(shown('a\n\nb\n', 'a\n\nb')).toEqual([' a', ' ', ' b']);
		expect(shown('a', 'a\n\n')).toEqual([' a', '+']);
	});

	it('keeps the lines of a text that moved a line, as removed and added', () => {
		expect(shown('x\ny', 'y\nx')).toEqual(['-x', ' y', '+x']);
	});

	it('shows a change too large to match up as every old line removed, then every new line added', () => {
		const old = Array.from({ length: 600 }, (_, i) => `old ${String(i)}`).join('\n');
		const next = Array.from({ length: 600 }, (_, i) => `new ${String(i)}`).join('\n');
		const lines = lineDiff(`top\n${old}\nbottom`, `top\n${next}\nbottom`);
		expect(lines).toHaveLength(1202);
		expect(lines.slice(1, 601).every((l) => l.op === 'remove')).toBe(true);
		expect(lines.slice(601, 1201).every((l) => l.op === 'add')).toBe(true);
		// the lines both texts start and end with are still kept
		expect(lines[0]).toEqual({ op: 'same', text: 'top' });
		expect(lines[1201]).toEqual({ op: 'same', text: 'bottom' });
	});
});
