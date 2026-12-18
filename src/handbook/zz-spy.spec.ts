import { describe, expect, it, vi } from 'vitest';
import { shippedHandbook } from './handbook.js';
import * as reader from './reader.js';

describe('shippedHandbook', () => {
	it('reads the Articles once, and gives the same Handbook on every later call', () => {
		const read = vi.spyOn(reader, 'readArticle');
		const first = shippedHandbook();
		const calls = read.mock.calls.length;
		expect(first).not.toBeNull();
		expect(calls).toBeGreaterThan(0);
		expect(shippedHandbook()).toBe(first);
		expect(read.mock.calls.length).toBe(calls);
	});
});
