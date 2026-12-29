import { describe, expect, it } from 'vitest';

import type { FactoryView } from './status-reader.js';
import { ago, idMark, KIND_TEXT, pollAfter, stepText, took } from './view-text.js';

describe('the Verifier’s words', () => {
	it('names its step and its ledger kind, so a run in the Verifier reads as one', () => {
		expect(stepText('verify')).toBe('Verifier');
		expect(KIND_TEXT.verify).toBe('Verifier');
	});
});

it('names a Shortlist by its word, and never by the ledger’s own', () => {
	expect(KIND_TEXT.shortlist).toBe('Shortlist');
});

describe('pollAfter', () => {
	it('names the Feature the next poll waits for, in the form the caller writes ids', () => {
		const at = '2026-10-30T09:00:00.000Z';
		const view: FactoryView = {
			status: {
				at,
				pid: 42,
				spentTodayUsd: 0,
				dailyUsd: 8,
				watching: true,
				recent: [],
				doing: {
					kind: 'building',
					feature: '12',
					title: 'Custom views',
					ticket: null,
					step: 'build',
					round: 1,
					rounds: 3,
					session: 's1',
					startedAt: at
				}
			},
			stopped: false,
			tail: [],
			completed: [],
			featureCostUsd: 0,
			builtToday: 0
		};
		expect(pollAfter(view)).toBe('#12');
		expect(pollAfter(view, (id) => `app#${id}`)).toBe('app#12');
	});
});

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

describe('took', () => {
	it('says how long work ran as a person reads it: under a minute, seconds only under ten minutes, then whole minutes and hours', () => {
		expect(took(0)).toBe('<1m');
		expect(took(59_000)).toBe('<1m');
		expect(took(60_000)).toBe('1m 00s');
		expect(took(9 * 60_000 + 59_000)).toBe('9m 59s');
		expect(took(10 * 60_000)).toBe('10m');
		expect(took(41 * 60_000 + 30_000)).toBe('41m');
		expect(took(62 * 60_000)).toBe('1h 02m');
	});
});
