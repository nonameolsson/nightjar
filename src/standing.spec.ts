import { describe, expect, it } from 'vitest';
import type { LogbookEntry } from './logbook.js';
import {
	historyOf,
	logbookMarks,
	moverOf,
	NO_HISTORY,
	offBoardOf,
	STANDING_BECAUSE,
	standingOf,
	type History,
	type PullFact,
	type StandingBecause,
	type StandingInput
} from './standing.js';

const at = (minute: number) => `2026-10-30T08:${String(minute).padStart(2, '0')}:00.000Z`;
const draft: History = { last: null, pull: { url: 'https://code.example/pull/9', at: at(10) } };
const failed: History = { last: { kind: 'failed', at: at(20), why: 'check red' }, pull: null };

// a Feature on the Shelf with nothing known of it, changed by `over`
const input = (over: Partial<StandingInput> = {}): StandingInput => ({
	held: null,
	signal: null,
	listed: true,
	history: NO_HISTORY,
	pause: null,
	...over
});
const standing = (over: Partial<StandingInput>) => standingOf(input(over))?.standing ?? null;

describe('standingOf', () => {
	it('puts a Feature a Slot holds in Building first, whatever its Signals and pull request, since its claim', () => {
		const held = { held: at(30), history: draft };
		expect(standingOf(input({ ...held, signal: 'waiting' }))).toMatchObject({
			standing: 'building',
			since: at(30)
		});
		expect(standing({ ...held, signal: 'go' })).toBe('building');
		// a Slot holds it even where the Tracker's lists do not
		expect(standing({ ...held, listed: false })).toBe('building');
	});

	it('puts needs info or needs a person in Waiting on you, even with an open pull request', () => {
		expect(standing({ signal: 'waiting', history: draft })).toBe('waiting');
	});

	it('puts a failed last build with no Signal in Waiting on you, and with the Go in the Queue, saying it failed', () => {
		expect(standingOf(input({ history: failed }))).toEqual({
			standing: 'waiting',
			because: 'failed',
			next: 'you',
			failed: 'check red'
		});
		expect(standingOf(input({ signal: 'go', history: failed }))).toEqual({
			standing: 'queue',
			because: 'go',
			next: 'nightjar',
			failed: 'check red'
		});
		// a build begun since is not the failed one
		const again = historyOf([
			{ kind: 'failed', at: at(20), why: 'check red' },
			{ kind: 'started', at: at(25) }
		]);
		expect(standing({ history: again })).toBe('shelf');
	});

	it('notes Paused only while the run is paused now, until when the pause has an end', () => {
		const paused: History = { last: { kind: 'paused', at: at(20), why: 'limit' }, pull: null };
		expect(standingOf(input({ signal: 'go', history: paused }))).toEqual({
			standing: 'queue',
			because: 'go',
			next: 'nightjar'
		});
		expect(standingOf(input({ signal: 'go', history: paused, pause: { until: null } }))).toEqual({
			standing: 'queue',
			because: 'go',
			next: 'nightjar',
			paused: { until: null }
		});
		const pause = { until: at(50) };
		expect(standingOf(input({ signal: 'go', history: paused, pause }))).toEqual({
			standing: 'queue',
			because: 'go',
			next: 'nightjar',
			paused: { until: at(50) }
		});
	});

	it('puts a draft with no Signal and no Slot in Pull request, since it opened, its state unknown', () => {
		expect(standingOf(input({ history: draft }))).toEqual({
			standing: 'pull',
			because: 'logbookOnly',
			next: 'you',
			since: at(10),
			pull: { url: 'https://code.example/pull/9', at: at(10), state: 'unknown' }
		});
		// the page cannot tell where the Tracker lists it
		expect(standing({ history: draft, listed: undefined })).toBe('pull');
	});

	it('puts a stopped Feature in Pull request with its draft, else on the Shelf, saying a person stopped it', () => {
		const stopped = { kind: 'stopped', at: at(30) } as const;
		expect(standingOf(input({ history: { ...draft, last: stopped } }))).toMatchObject({
			standing: 'pull',
			stopped: true
		});
		expect(standingOf(input({ history: { last: stopped, pull: null } }))).toEqual({
			standing: 'shelf',
			because: 'noSignal',
			next: 'you',
			stopped: true
		});
	});

	it('leaves off the Board a Feature the whole lists hold nowhere, and one it knows nothing to show of', () => {
		expect(standingOf(input({ listed: false, history: draft }))).toBeNull();
		expect(standingOf(input({ listed: false, history: failed }))).toBeNull();
		// the Shelf holds only what the Tracker lists there
		expect(standingOf(input({ listed: undefined }))).toBeNull();
		expect(standing({})).toBe('shelf');
	});

	it('puts a Stranded Feature in Waiting on you, in the Tracker lists or on none, with a draft or a failure, and behind only a Slot', () => {
		const stranded = { startedAt: at(5), reason: 'stopped by a person' };
		for (const over of [
			{ listed: false },
			{ listed: undefined },
			{ history: draft },
			{ history: failed },
			{ pause: { until: null } }
		])
			expect(standingOf(input({ ...over, stranded }))).toMatchObject({
				standing: 'waiting',
				next: 'you',
				stranded
			});
		// a Slot holds a live run's Feature: it is building, not Stranded
		expect(standing({ held: at(30), stranded })).toBe('building');
	});

	it('never answers Merged while the page knows a pull request only from a Logbook', () => {
		const answers = [draft, failed, NO_HISTORY].flatMap((history) =>
			[true, undefined].map((listed) => standing({ history, listed }))
		);
		expect(answers).not.toContain('merged');
	});
});

describe('standingOf with what the Code host says of the pull request', () => {
	const now = '2026-11-10T09:00:00.000Z';
	const daysAgo = (days: number) =>
		new Date(Date.parse(now) - days * 24 * 60 * 60_000).toISOString();
	const url = 'https://code.example/pull/9';
	const open: PullFact = { state: 'open', url, at: at(10) };
	const merged = (days: number): PullFact => ({ state: 'merged', url, at: daysAgo(days) });
	const closed: PullFact = { state: 'closed', url };
	const stands = (over: Partial<StandingInput>) => standing({ now, ...over });

	it('puts an open pull request in Pull request, since it opened, whatever the Logbook says', () => {
		expect(standingOf(input({ pull: open, now }))).toEqual({
			standing: 'pull',
			because: 'pullOpen',
			next: 'you',
			since: at(10),
			pull: { url, at: at(10), state: 'open' }
		});
		// the Logbook's time stands in where the Code host dates none
		const undated: PullFact = { state: 'open', url };
		expect(standingOf(input({ pull: undated, history: draft, now }))).toMatchObject({
			standing: 'pull',
			since: draft.pull?.at
		});
		// a Feature the Tracker's lists hold on none is still on the Board while the page cannot tell where it is listed
		expect(stands({ pull: open, listed: undefined })).toBe('pull');
	});

	it('keeps an open pull request in Pull request when the whole lists hold its Feature nowhere', () => {
		// a Signal the Shelf leaves out, or a Feature closed while its pull request stays open: the Code host gives a Feature an open pull request only when it is the person's
		expect(standingOf(input({ pull: open, listed: false, now }))).toEqual({
			standing: 'pull',
			because: 'openUnlisted',
			next: 'you',
			since: at(10),
			pull: { url, at: at(10), state: 'open' }
		});
		expect(standingOf(input({ pull: open, listed: false, pullWork: true, now }))?.next).toBe(
			'nightjar'
		);
		// it notes how its last build ended, as on the lists
		expect(
			standingOf(input({ pull: open, listed: false, history: { ...failed, pull: null }, now }))
		).toMatchObject({ standing: 'pull', failed: 'check red' });
		// a Slot still comes first
		expect(stands({ pull: open, listed: false, held: at(30) })).toBe('building');
		// a Logbook's draft alone, its state unknown, does not stand without a list
		expect(stands({ history: draft, listed: false })).toBeNull();
	});

	it('puts a Slot, a Signal and the Go ahead of an open pull request', () => {
		expect(stands({ pull: open, held: at(30) })).toBe('building');
		expect(stands({ pull: open, signal: 'waiting' })).toBe('waiting');
		expect(stands({ pull: open, signal: 'go' })).toBe('queue');
		expect(stands({ pull: open, history: failed })).toBe('waiting');
	});

	it('puts a pull request merged in the last 7 days in Merged, since it merged', () => {
		expect(standingOf(input({ pull: merged(3), now }))).toEqual({
			standing: 'merged',
			because: 'merged',
			since: daysAgo(3),
			pull: { url, at: daysAgo(3), state: 'merged' }
		});
		// nobody moves next on a merge
		expect(standingOf(input({ pull: merged(3), now }))?.next).toBeUndefined();
		// a merge closes its Feature, so the lists hold it nowhere; Merged still shows it
		expect(stands({ pull: merged(3), listed: false })).toBe('merged');
		expect(stands({ pull: merged(6.9), listed: false })).toBe('merged');
		// the Go given again, or a Signal, puts it where they put any Feature
		expect(stands({ pull: merged(3), signal: 'go' })).toBe('queue');
	});

	it('takes a pull request merged 8 days ago off the Board when its Feature is closed, and leaves its open Feature on the Shelf', () => {
		expect(stands({ pull: merged(8), listed: false })).toBeNull();
		expect(stands({ pull: merged(8), listed: undefined })).toBeNull();
		expect(stands({ pull: merged(8), listed: true })).toBe('shelf');
	});

	it('counts the 7 days from the moment given, and never hides a merge for want of a date', () => {
		expect(standing({ pull: merged(3), listed: false })).toBe('merged');
		const unreadable: PullFact = { state: 'merged', url, at: 'not a date' };
		expect(stands({ pull: unreadable, listed: false })).toBe('merged');
	});

	it('sends a Feature whose pull request closed unmerged back to the Shelf, saying so', () => {
		expect(standingOf(input({ pull: closed, history: draft, now }))).toEqual({
			standing: 'shelf',
			because: 'pullClosed',
			next: 'you',
			pull: { url, at: draft.pull?.at, state: 'closed' }
		});
		expect(stands({ pull: closed, listed: false })).toBeNull();
		// with the Go again it is a Feature in the Queue like any other
		expect(stands({ pull: closed, signal: 'go' })).toBe('queue');
	});
});

describe('why a Feature stands where it does', () => {
	const now = '2026-11-10T09:00:00.000Z';
	const daysAgo = (days: number) =>
		new Date(Date.parse(now) - days * 24 * 60 * 60_000).toISOString();
	const url = 'https://code.example/pull/9';
	const merged = (days: number): PullFact => ({ state: 'merged', url, at: daysAgo(days) });
	const because = (over: Partial<StandingInput>) => standingOf(input({ now, ...over }))?.because;
	const off = (over: Partial<StandingInput>) => offBoardOf(input({ now, ...over }));

	it('names the rule that answered, one for each rule', () => {
		const cases: readonly [StandingBecause, Partial<StandingInput>][] = [
			['held', { held: at(30), signal: 'waiting' }],
			['stranded', { stranded: { startedAt: at(5), reason: 'gone' }, listed: false }],
			['signal', { signal: 'waiting', history: draft }],
			['failed', { history: failed }],
			['go', { signal: 'go', history: failed }],
			['openUnlisted', { pull: { state: 'open', url, draft: true }, listed: false }],
			['draftOpen', { pull: { state: 'open', url, draft: true } }],
			['pullOpen', { pull: { state: 'open', url, draft: false } }],
			// a Code host that does not say whether it is a draft
			['pullOpen', { pull: { state: 'open', url } }],
			['logbookOnly', { history: draft }],
			['merged', { pull: merged(3), listed: false }],
			['merged', { pull: merged(3) }],
			['noSignal', {}],
			['noSignal', { pull: merged(8) }],
			['pullClosed', { pull: { state: 'closed', url }, history: draft }]
		];
		for (const [rule, over] of cases) expect(because(over), rule).toBe(rule);
		expect(new Set(cases.map(([rule]) => rule))).toEqual(new Set(STANDING_BECAUSE));
	});

	it('says why a Feature is off the Board: an old merge with its date, the whole lists, or nothing read yet', () => {
		expect(off({ pull: merged(8), listed: false })).toEqual({
			because: 'mergedLongAgo',
			at: daysAgo(8)
		});
		expect(off({ pull: merged(8), listed: undefined })).toEqual({
			because: 'mergedLongAgo',
			at: daysAgo(8)
		});
		expect(off({ listed: false, history: failed })).toEqual({ because: 'unlisted' });
		expect(off({ pull: { state: 'closed', url }, listed: false })).toEqual({
			because: 'unlisted'
		});
		expect(off({ listed: undefined })).toEqual({ because: 'unknown' });
		// a Build handed back whose Signal the page has not read
		const handed: History = { last: { kind: 'handed', at: at(20) }, pull: null };
		expect(off({ listed: undefined, history: handed })).toEqual({ because: 'unknown' });
	});

	it('answers no off-Board reason for a Feature on the Board', () => {
		expect(off({})).toBeNull();
		expect(off({ pull: merged(3), listed: false })).toBeNull();
		expect(off({ held: at(30), listed: false })).toBeNull();
	});
});

describe('who moves next', () => {
	const url = 'https://code.example/pull/9';
	const open: PullFact = { state: 'open', url, at: at(10) };
	const next = (over: Partial<StandingInput>) => standingOf(input(over))?.next;

	it('is Nightjar in the Queue and Building, the person on the Shelf and in Waiting on you', () => {
		expect(next({ signal: 'go' })).toBe('nightjar');
		expect(next({ held: at(30) })).toBe('nightjar');
		expect(next({})).toBe('you');
		expect(next({ signal: 'waiting' })).toBe('you');
		expect(next({ history: failed })).toBe('you');
		// a Slot holds it, so Nightjar moves even with an open pull request
		expect(next({ held: at(30), pull: open })).toBe('nightjar');
	});

	it('is the person in Pull request, unless Nightjar has work left on the pull request', () => {
		expect(next({ pull: open })).toBe('you');
		expect(next({ pull: open, pullWork: false })).toBe('you');
		expect(next({ pull: open, pullWork: true })).toBe('nightjar');
		// a Logbook's draft, its state unknown, waits on the person
		expect(next({ history: draft })).toBe('you');
	});

	it('is nobody in Merged, and the work left on a pull request moves no other Standing', () => {
		const merged: PullFact = { state: 'merged', url, at: at(10) };
		expect(standingOf(input({ pull: merged, listed: false }))).toMatchObject({
			standing: 'merged'
		});
		expect(next({ pull: merged, listed: false })).toBeUndefined();
		expect(next({ signal: 'waiting', pullWork: true })).toBe('you');
	});

	it('answers each Standing by the one function', () => {
		expect(moverOf('shelf', false)).toBe('you');
		expect(moverOf('queue', false)).toBe('nightjar');
		expect(moverOf('building', false)).toBe('nightjar');
		expect(moverOf('waiting', true)).toBe('you');
		expect(moverOf('pull', true)).toBe('nightjar');
		expect(moverOf('pull', false)).toBe('you');
		expect(moverOf('merged', true)).toBeNull();
	});
});

describe('historyOf and logbookMarks', () => {
	const entry = (minute: number, decision: Record<string, unknown>) =>
		({ ...decision, at: at(minute), feature: '7' }) as LogbookEntry;

	it('reads how the last build ended and the draft it opened from a Logbook, in time order', () => {
		const marks = logbookMarks([
			entry(1, { kind: 'buildStarted', by: 'go', branch: 'b', workflow: null }),
			entry(10, { kind: 'pullOpened', url: 'https://code.example/pull/9', created: true }),
			entry(20, { kind: 'buildStarted', by: 'feedback', branch: 'b', workflow: null }),
			// the open one given a new body keeps the time it opened
			entry(30, { kind: 'pullOpened', url: 'https://code.example/pull/9', created: false }),
			entry(40, { kind: 'pullFix', round: 1, rounds: 2, failing: [], end: 'stopped' })
		]);
		expect(historyOf(marks)).toEqual({
			last: { kind: 'stopped', at: at(40) },
			pull: { url: 'https://code.example/pull/9', at: at(10) }
		});
	});

	it('reads a fault as a failure, a stop as a stop, and other work as nothing', () => {
		const marks = logbookMarks([
			entry(5, { kind: 'thrownAway', branch: null, why: 'stopped by a person' }),
			entry(6, { kind: 'thrownAway', branch: 'b-attempt', why: 'the check stayed red' }),
			entry(7, { kind: 'ticketStarted' }),
			entry(8, { kind: 'fault', place: 'in the check', why: 'boom', passing: false })
		]);
		expect(marks.map((m) => m.kind)).toEqual(['stopped', 'failed']);
		expect(historyOf(marks).last).toEqual({ kind: 'failed', at: at(8), why: 'boom' });
		expect(historyOf([])).toEqual(NO_HISTORY);
	});
});
