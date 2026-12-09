import { describe, expect, it } from 'vitest';
import { uiDevClock } from './ui-dev-clock.js';

describe('uiDevClock', () => {
	it('stands still at NIGHTJAR_UI_NOW when it is set', () => {
		const now = uiDevClock({ NIGHTJAR_UI_NOW: '2026-11-02T09:30:00Z' });
		expect(now().toISOString()).toBe('2026-11-02T09:30:00.000Z');
		expect(now().getTime()).toBe(now().getTime());
	});

	it('reads the machine clock when it is not set', () => {
		const before = Date.now();
		const now = uiDevClock({})().getTime();
		expect(now).toBeGreaterThanOrEqual(before);
		expect(now).toBeLessThanOrEqual(Date.now());
		expect(uiDevClock({ NIGHTJAR_UI_NOW: '' })().getTime()).toBeGreaterThanOrEqual(before);
	});

	it('fails a value that is no ISO time', () => {
		expect(() => uiDevClock({ NIGHTJAR_UI_NOW: 'yesterday' })).toThrow(
			'NIGHTJAR_UI_NOW is yesterday, not an ISO time'
		);
		expect(() => uiDevClock({ NIGHTJAR_UI_NOW: '2026-13-40T99:00:00Z' })).toThrow(/not an ISO/);
	});
});
