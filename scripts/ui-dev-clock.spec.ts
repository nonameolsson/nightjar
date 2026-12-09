import { describe, expect, it } from 'vitest';
import { uiDevClock } from './ui-dev-clock.js';

describe('uiDevClock', () => {
	it('stands still at NIGHTJAR_UI_NOW when it is set', () => {
		const now = uiDevClock({ NIGHTJAR_UI_NOW: '2026-11-02T09:30:00Z' });
		expect(now().toISOString()).toBe('2026-11-02T09:30:00.000Z');
		expect(now().getTime()).toBe(now().getTime());
	});

	it('reads the machine clock when it is not set', () => {
		let ticks = 0;
		const machine = () => new Date(Date.UTC(2026, 0, 1, 0, 0, ticks++));
		const now = uiDevClock({}, machine);
		expect(now().toISOString()).toBe('2026-01-01T00:00:00.000Z');
		expect(now().toISOString()).toBe('2026-01-01T00:00:01.000Z');
		expect(uiDevClock({ NIGHTJAR_UI_NOW: '' }, machine)().toISOString()).toBe(
			'2026-01-01T00:00:02.000Z'
		);
		expect(uiDevClock({})()).toBeInstanceOf(Date);
	});

	it('fails a value that is no ISO time', () => {
		expect(() => uiDevClock({ NIGHTJAR_UI_NOW: 'yesterday' })).toThrow(
			'NIGHTJAR_UI_NOW is yesterday, not an ISO time'
		);
		expect(() => uiDevClock({ NIGHTJAR_UI_NOW: '2026-13-40T99:00:00Z' })).toThrow(/not an ISO/);
	});
});
