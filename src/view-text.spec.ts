import { describe, expect, it } from 'vitest';

import { ago } from './view-text.js';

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
