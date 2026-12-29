// The order the Sessions of a Feature started in, from the ledger's lines and the Sessions going now.
import { fromPartial } from '@total-typescript/shoehorn';
import { describe, expect, it } from 'vitest';
import { sessionsInOrder } from './session-order.js';
import type { Entry } from './spend.js';

const line = (session: string, at: string, minutes?: number, over: Partial<Entry> = {}): Entry =>
	fromPartial({
		feature: '1',
		step: 'build',
		session,
		at: `2026-11-10T${at}:00.000Z`,
		...(minutes === undefined ? {} : { durationMs: minutes * 60_000 }),
		...over
	});

describe('sessionsInOrder', () => {
	it('orders by when each started, not by when it ended', () => {
		const long = line('long', '09:30', 25);
		const short = line('short', '09:20', 5);
		expect(sessionsInOrder([short, long], [], '1')).toEqual(['long', 'short']);
	});

	it('counts a Session that a fix round resumed once, from its first start', () => {
		const entries = [line('a', '09:10', 5), line('b', '09:20', 5), line('a', '09:30', 5)];
		expect(sessionsInOrder(entries, [], '1')).toEqual(['a', 'b']);
	});

	it('has the ones a run has going, and none of another Feature or of a Survey', () => {
		const going = (feature: string, session: string | null) => ({
			feature,
			session,
			startedAt: '2026-11-10T09:15:00.000Z'
		});
		const entries = [
			line('a', '09:10', 5),
			line('other', '09:12', 5, { feature: '2' }),
			line('survey', '09:13', 5, { step: 'survey' }),
			line('c', '09:40', 5)
		];
		expect(
			sessionsInOrder(entries, [going('1', 'live'), going('2', 'x'), going('1', null)], '1')
		).toEqual(['a', 'live', 'c']);
	});
});
