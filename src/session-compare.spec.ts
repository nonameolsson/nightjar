import { describe, expect, it } from 'vitest';
import { sessionFromReads } from './logbook-reader.js';
import { compareWith, triesOf } from './session-compare.js';
import type { Entry } from './spend.js';

const entry = (over: Partial<Entry> = {}): Entry => ({
	at: '2026-10-30T09:00:00.000Z',
	repo: 'o/app',
	feature: '261',
	ticket: '266',
	branch: 'factory/261-logbook',
	step: 'build',
	session: 'sess-1',
	costUsd: 1,
	outcome: 'built',
	...over
});

const viewOf = (id: string, entries: readonly Entry[]) => sessionFromReads('/r', id, entries, []);

describe('the other tries of a Session', () => {
	it('are the other Sessions of its Feature, Ticket and kind, newest first', () => {
		const entries = [
			entry({ session: 'old', at: '2026-10-30T08:00:00.000Z' }),
			entry({ session: 'sess-1', at: '2026-10-30T09:00:00.000Z' }),
			entry({ session: 'new', at: '2026-10-30T10:00:00.000Z' }),
			entry({ session: 'other-ticket', ticket: '267' }),
			entry({ session: 'other-feature', feature: '300' }),
			entry({ session: 'other-kind', step: 'fix' })
		];
		expect(triesOf(entries, viewOf('sess-1', entries)).map((e) => e.session)).toEqual([
			'new',
			'old'
		]);
	});

	it('are none when it is the only one, or when the ledger has no line for it', () => {
		const alone = [entry()];
		expect(triesOf(alone, viewOf('sess-1', alone))).toEqual([]);
		expect(triesOf(alone, viewOf('sess-9', alone))).toEqual([]);
	});

	it('take a Session resumed by a fix round as the kind it began as, either way round, once by its latest line', () => {
		const entries = [
			entry({ session: 'sess-0', at: '2026-10-30T07:00:00.000Z', step: 'build' }),
			entry({ session: 'sess-0', at: '2026-10-30T07:30:00.000Z', step: 'fix' }),
			entry({ session: 'sess-1', at: '2026-10-30T09:00:00.000Z', step: 'build' }),
			entry({ session: 'fix-only', at: '2026-10-30T10:00:00.000Z', step: 'fix' })
		];
		expect(
			triesOf(entries, viewOf('sess-1', entries)).map((e) => [e.session, e.step, e.at])
		).toEqual([['sess-0', 'fix', '2026-10-30T07:30:00.000Z']]);
		expect(triesOf(entries, viewOf('sess-0', entries)).map((e) => e.session)).toEqual(['sess-1']);
		expect(compareWith(entries, viewOf('sess-1', entries), ['sess-0'])).toEqual({
			ok: true,
			other: 'sess-0'
		});
		expect(compareWith(entries, viewOf('sess-0', entries), ['sess-1'])).toEqual({
			ok: true,
			other: 'sess-1'
		});
	});

	it('keep the axes of a Review apart, and give a Feature-wide Ticket its own', () => {
		const entries = [
			entry({ session: 'a', step: 'review', ticket: null, axis: 'standards' }),
			entry({ session: 'b', step: 'review', ticket: null, axis: 'spec' }),
			entry({ session: 'c', step: 'review', ticket: null, axis: 'standards' })
		];
		expect(triesOf(entries, viewOf('a', entries)).map((e) => e.session)).toEqual(['c']);
	});

	it('are none for a Retro, which works on no Feature', () => {
		const entries = [
			entry({ session: 'a', step: 'retro', feature: '', ticket: null }),
			entry({ session: 'b', step: 'retro', feature: '', ticket: null })
		];
		expect(triesOf(entries, viewOf('a', entries))).toEqual([]);
	});

	it('are none for a Survey, which works on no Feature either', () => {
		const entries = [
			entry({ session: 'a', step: 'survey', feature: '', ticket: null }),
			entry({ session: 'b', step: 'survey', feature: '', ticket: null })
		];
		expect(triesOf(entries, viewOf('a', entries))).toEqual([]);
	});

	it('leave out a ledger line whose Session id could not name a Transcript', () => {
		const entries = [entry(), entry({ session: '../runs' })];
		expect(triesOf(entries, viewOf('sess-1', entries))).toEqual([]);
	});
});

describe('what ?with= may ask', () => {
	const entries = [
		entry({ session: 'sess-1' }),
		entry({ session: 'sess-0', at: '2026-10-30T08:00:00.000Z' }),
		entry({ session: 'elsewhere', ticket: '267' })
	];
	const session = viewOf('sess-1', entries);
	const message = (asked: string[], from = session) => {
		const got = compareWith(entries, from, asked);
		return got.ok ? null : got.message;
	};

	it('takes another try of the same work', () => {
		expect(compareWith(entries, session, ['sess-0'])).toEqual({ ok: true, other: 'sess-0' });
	});

	it('refuses a Session of another Ticket', () => {
		expect(message(['elsewhere'])).toContain('Not another try of this Session');
	});

	it('refuses an id that is not a Session id, and none', () => {
		expect(message(['../runs'])).toBe('Not a Session id');
		expect(message(['a b'])).toBe('Not a Session id');
		expect(message([''])).toBe('Not a Session id');
		expect(message([])).toBe('Not a Session id');
	});

	it('refuses a Session with itself, more than one, and a Session the ledger has no line for', () => {
		expect(message(['sess-1'])).toBe('A Session is not compared with itself');
		expect(message(['sess-0', 'sess-0'])).toBe('Compare with one Session at a time');
		expect(message(['sess-0'], viewOf('running', entries))).toContain('no ledger line yet');
		expect(message(['unknown'])).toContain('Not another try of this Session');
	});
});
