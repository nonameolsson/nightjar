import { describe, expect, it } from 'vitest';

import { ago, idMark } from './view-text.js';

describe('idMark', () => {
	it('puts a # before a number or a key, and none before an id that names its repo', () => {
		expect(idMark('12')).toBe('#12');
		expect(idMark('PROJ-1')).toBe('#PROJ-1');
		expect(idMark('o/other#12')).toBe('o/other#12');
	});
});

describe('ago', () => {
	it('says how long ago in one unit, so a quiet row does not tick every second', () => {
		expect(ago(-5_000)).toBe('just now');
		expect(ago(59_000)).toBe('just now');
		expect(ago(60_000)).toBe('1m ago');
		expect(ago(59 * 60_000 + 59_000)).toBe('59m ago');
		expect(ago(60 * 60_000)).toBe('1h ago');
		expect(ago(23 * 3_600_000 + 59 * 60_000)).toBe('23h ago');
		expect(ago(49 * 3_600_000)).toBe('2d ago');
	});
});
