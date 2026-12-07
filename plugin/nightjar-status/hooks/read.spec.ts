import { describe, expect, it } from 'vitest';
import { readStatus } from './read';

const file = (over: Record<string, unknown> = {}) =>
	JSON.stringify({
		format: 2,
		at: '2026-01-01T10:00:00.000Z',
		pid: 4242,
		spentTodayUsd: 1.5,
		dailyUsd: 60,
		doing: {
			kind: 'building',
			feature: '5',
			title: 'Saved views',
			ticket: '7',
			step: 'build',
			round: 1,
			rounds: 2,
			session: 's',
			startedAt: '2026-01-01T09:58:00.000Z'
		},
		recent: [{ kind: 'built', feature: '5', ticket: '6', seq: 1, at: '2026-01-01T09:50:00.000Z' }],
		codeMoved: null,
		...over
	});

describe('reading the status file', () => {
	it('reads the fields the status line shows, and leaves the rest', () => {
		expect(readStatus(file())).toEqual({
			at: '2026-01-01T10:00:00.000Z',
			pid: 4242,
			spentTodayUsd: 1.5,
			dailyUsd: 60,
			doing: {
				kind: 'building',
				feature: '5',
				title: 'Saved views',
				ticket: '7',
				step: 'build',
				round: 1,
				rounds: 2,
				session: 's',
				startedAt: '2026-01-01T09:58:00.000Z'
			},
			recent: [
				{ kind: 'built', feature: '5', ticket: '6', seq: 1, at: '2026-01-01T09:50:00.000Z' }
			],
			builds: [],
			codeMoved: null
		});
	});

	it('reads each kind of doing, and an older file without builds or codeMoved', () => {
		const idle = { kind: 'idle', nextPollAt: '2026-01-01T10:05:00.000Z' };
		const paused = { kind: 'paused', why: 'the weekly limit', until: null, limit: 'weekly' };
		expect(readStatus(file({ doing: idle }))?.doing).toEqual(idle);
		expect(readStatus(file({ doing: paused }))?.doing).toEqual({
			kind: 'paused',
			why: 'the weekly limit',
			until: null
		});
		expect(readStatus(file({ doing: { kind: 'off' }, codeMoved: undefined }))).toMatchObject({
			doing: { kind: 'off' },
			builds: [],
			codeMoved: null
		});
	});

	it('reads every event the toasts say, and skips one of newer Nightjar code', () => {
		const at = '2026-01-01T09:50:00.000Z';
		const recent = [
			{ kind: 'pull', feature: '5', url: 'https://code.example/pull/9', seq: 1, at },
			{ kind: 'failed', feature: '5', why: 'the check failed', seq: 2, at },
			{ kind: 'needs-info', feature: '5', ticket: null, why: 'which page?', seq: 3, at },
			{ kind: 'stale', commit: 'abc123', seq: 4, at },
			{ kind: 'something-new', feature: '5', seq: 5, at }
		];
		expect(readStatus(file({ recent }))?.recent.map((e) => e.seq)).toEqual([1, 2, 3, 4]);
	});

	it('reads as none a file that is not JSON, or not the shape of a Status', () => {
		expect(readStatus('{"at": ')).toBeUndefined();
		expect(readStatus('[]')).toBeUndefined();
		expect(readStatus(file({ pid: '4242' }))).toBeUndefined();
		expect(readStatus(file({ doing: { kind: 'building', feature: '5' } }))).toBeUndefined();
		expect(readStatus(file({ doing: { kind: 'dreaming' } }))).toBeUndefined();
		expect(readStatus(file({ recent: 'none' }))).toBeUndefined();
	});
});
