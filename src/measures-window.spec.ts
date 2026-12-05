import { describe, expect, it } from 'vitest';
import type { Build } from './builds.js';
import type { PullState } from './code-host.js';
import type { LogbookEntry } from './logbook.js';
import type { Logbooks, PullStates } from './measures.js';
import {
	changeFirst,
	dayKey,
	windowMeasures,
	type LostRow,
	type WindowDays
} from './measures-window.js';
import type { Entry } from './spend.js';

const NOW = new Date('2026-11-26T12:00:00.000Z');
const DAY = 86_400_000;
// an ISO time `days` before NOW, and `minutes` after that
const ago = (days: number, minutes = 0) =>
	new Date(NOW.getTime() - days * DAY + minutes * 60_000).toISOString();

const line = (feature: string, at: string, costUsd: number, over: Partial<Entry> = {}): Entry => ({
	at,
	repo: 'o/app',
	feature,
	ticket: '1',
	branch: `factory/${feature}`,
	step: 'build',
	session: `s-${feature}-${at}`,
	costUsd,
	outcome: 'built',
	durationMs: 10 * 60_000,
	...over
});

const build = (
	feature: string,
	nth: number,
	state: Build['state'],
	startedAt: string,
	over: Partial<Build> = {}
): Build => ({
	feature,
	title: `Feature ${feature}`,
	kind: 'build',
	state,
	nth,
	startedAt,
	durationMs: 60 * 60_000,
	costUsd: 0,
	base: null,
	branch: null,
	lastStep: null,
	reason: null,
	pullUrl: null,
	lastActivityAt: null,
	sessionUsd: null,
	capUsd: null,
	...over
});

const url = (feature: string) => `https://code.example/pull/${feature}`;

const booksOf = (...entries: LogbookEntry[]): Logbooks => {
	const books = new Map<string, LogbookEntry[]>();
	for (const e of entries) books.set(e.feature, [...(books.get(e.feature) ?? []), e]);
	return books;
};

const claim = (feature: string, at: string): LogbookEntry => ({
	at,
	feature,
	kind: 'buildStarted',
	by: 'go',
	branch: `factory/${feature}`,
	workflow: null
});
const draft = (feature: string, at: string): LogbookEntry => ({
	at,
	feature,
	kind: 'pullOpened',
	url: url(feature),
	created: true
});

const ours = { message: 'Build #1\n\nFactory-Ticket: #1', at: ago(5) };
const theirs = { message: 'Fix a typo', at: ago(5) };
const merged = (mergedAt: string, commits = [ours]): PullState => ({
	merged: true,
	mergedAt,
	commits
});
const open: PullState = { merged: false, commits: [ours] };

// In the last 30 days: #1 built in an hour for $2 and merged a day later, all Nightjar's; #2 built for $3 with a fix round, merged with a person's commit; #3 failed after $4 (its fix round counted with it); #4 is a draft still open, after a Review round. 40 days back, in the 30 before: #9, built for $1, merged.
const ENTRIES: Entry[] = [
	line('1', ago(10, 30), 1.5),
	line('1', ago(10, 50), 0.5, { step: 'review', outcome: 'approve', ticket: null }),
	line('2', ago(8, 20), 2),
	line('2', ago(8, 30), 1, { step: 'fix', outcome: 'round 1' }),
	line('3', ago(6, 10), 3, { refused: ['Bash: curl https://x'] }),
	line('3', ago(6, 20), 1, { step: 'fix', outcome: 'round 3 gave up', failure: 'lasting' }),
	line('4', ago(3, 10), 1.2, { refused: ['Bash: curl https://x', 'Bash: npm run e2e'] }),
	line('4', ago(3, 20), 0.8, {
		step: 'build',
		outcome: 'failed: overloaded',
		failure: 'passing',
		durationMs: 30_000
	}),
	line('4', ago(3, 40), 0.6, { step: 'reviewRound', outcome: 'fixed', ticket: null }),
	line('9', ago(40, 30), 1)
];

const BOOKS = booksOf(
	claim('9', ago(40)),
	draft('9', ago(40, 60)),
	claim('1', ago(10)),
	draft('1', ago(10, 60)),
	claim('2', ago(8)),
	draft('2', ago(8, 40)),
	claim('3', ago(6)),
	{ at: ago(6, 1), feature: '3', kind: 'setup', command: 'npm ci', ok: false },
	claim('4', ago(3)),
	{ at: ago(3, 15), feature: '4', kind: 'flaky', tests: ['src/a.spec.ts > waits'] },
	{ at: ago(3, 16), feature: '4', kind: 'flaky', tests: ['src/a.spec.ts > waits'] },
	draft('4', ago(3, 50)),
	{ at: ago(2), feature: '4', kind: 'paused', why: 'Rate limit: resets at 3pm' }
);

const BUILDS: Build[] = [
	build('9', 1, 'draftOpened', ago(40), { pullUrl: url('9') }),
	build('1', 1, 'draftOpened', ago(10), { pullUrl: url('1') }),
	build('2', 1, 'draftOpened', ago(8), { pullUrl: url('2') }),
	build('3', 1, 'failed', ago(6), { reason: 'the check stayed red' }),
	build('4', 1, 'draftOpened', ago(3), { pullUrl: url('4') })
];

const STATES: PullStates = new Map([
	[url('9'), merged(ago(39))],
	[url('1'), merged(ago(9, 60))],
	[url('2'), merged(ago(6, 40), [ours, theirs])],
	[url('4'), open]
]);

const measure = (
	days: WindowDays = 30,
	over: { pullStates?: PullStates; dailyUsd?: number } = {}
) =>
	windowMeasures({
		entries: ENTRIES,
		logbooks: BOOKS,
		builds: BUILDS,
		pullStates: over.pullStates === undefined ? STATES : over.pullStates,
		now: NOW,
		days,
		dailyUsd: over.dailyUsd ?? null
	});

describe('windowMeasures: the headline', () => {
	it('gives both costs: the median per pull request, and all the spend over the pull requests that merged', () => {
		const { now } = measure();
		expect(now.pulls).toBe(3);
		expect(now.merged).toBe(2);
		expect(now.costPerPullUsd).toBe(2.6);
		// $11.60 spent, failed work included, over 2 merged
		expect(now.spentUsd).toBeCloseTo(11.6);
		expect(now.costPerMergedUsd).toBeCloseTo(5.8);
		expect(now.autonomy).toEqual({ kind: 'share', share: 0.5, merged: 2, autonomous: 1 });
		expect(now.timeToPullMs).toBe(50 * 60_000);
		expect(now.sessions).toBe(9);
	});

	it('measures the window before beside it, once the ledger reaches back that far', () => {
		const { before } = measure();
		expect(before).toMatchObject({ pulls: 1, merged: 1, spentUsd: 1, costPerMergedUsd: 1 });
		expect(before?.autonomy).toEqual({ kind: 'share', share: 1, merged: 1, autonomous: 1 });
	});

	it('has no window before when the ledger begins inside this one', () => {
		expect(measure(7).before).toMatchObject({ pulls: 2, merged: 2 });
		expect(measure(90).before).toBeNull();
	});

	it('leaves the merged count and the cost per merged pull request out when the Code host cannot say', () => {
		const { now } = measure(30, { pullStates: null });
		expect(now.merged).toBeNull();
		expect(now.costPerMergedUsd).toBeNull();
		expect(now.costPerPullUsd).toBe(2.6);
	});

	it('gives no cost per merged pull request while none has merged', () => {
		const { now } = measure(30, { pullStates: new Map() });
		expect(now.merged).toBe(0);
		expect(now.unread).toBe(3);
		expect(now.costPerMergedUsd).toBeNull();
		expect(now.autonomy).toEqual({ kind: 'not read' });
	});
});

describe('windowMeasures: Lost and reworked', () => {
	it('counts a Build that failed once, with every Session of it, its fix round too', () => {
		const unlanded = measure().lost.find((r) => r.kind === 'unlanded');
		expect(unlanded).toMatchObject({ usd: 4, count: 1, before: { usd: 0, count: 0 } });
		expect(unlanded?.items).toEqual([
			{
				text: 'the check stayed red',
				feature: '3',
				title: 'Feature 3',
				session: `s-3-${ago(6, 20)}`,
				state: 'failed',
				usd: 4,
				times: 1
			}
		]);
	});

	it('counts the rounds of Builds that landed by kind, and a failed Session tried again by why', () => {
		const rows = new Map(measure().lost.map((r) => [r.kind, r]));
		expect(rows.get('fixRounds')).toMatchObject({ usd: 1, count: 1 });
		expect(rows.get('fixRounds')?.items[0]).toMatchObject({ feature: '2', usd: 1, times: 1 });
		expect(rows.get('reviewRounds')).toMatchObject({ usd: 0.6, count: 1 });
		expect(rows.get('retried')).toMatchObject({ usd: 0.8, count: 1 });
		expect(rows.get('retried')?.items[0]).toMatchObject({ text: 'passing', times: 1 });
	});

	it('counts refused calls by the call, flaky tests by name, failed setups and pauses, after the rows of dollars', () => {
		const lost = measure().lost;
		const rows = new Map(lost.map((r) => [r.kind, r]));
		expect(rows.get('refused')).toMatchObject({ usd: null, count: 3 });
		expect(rows.get('refused')?.items.map((i) => [i.text, i.times])).toEqual([
			['Bash: curl https://x', 2],
			['Bash: npm run e2e', 1]
		]);
		expect(rows.get('flaky')?.items).toMatchObject([{ text: 'src/a.spec.ts > waits', times: 2 }]);
		expect(rows.get('setup')?.items).toMatchObject([{ text: 'npm ci', feature: '3', times: 1 }]);
		expect(rows.get('paused')?.items).toMatchObject([{ text: 'Rate limit: resets at 3pm' }]);
		expect(lost.map((r) => r.kind)).toEqual([
			'unlanded',
			'fixRounds',
			'retried',
			'reviewRounds',
			'refused',
			'flaky',
			'paused',
			'setup'
		]);
	});

	it('adds the rows of dollars up to what was lost or reworked, and its share of the spend, in both windows', () => {
		const { now, before } = measure();
		// #3's failed Build $4, #2's fix round $1, #4's retried Session $0.80 and Review round $0.60, each line once
		expect(now.lostUsd).toBeCloseTo(6.4);
		expect(now.lostShare).toBeCloseTo(6.4 / 11.6);
		expect(before).toMatchObject({ lostUsd: 0, lostShare: 0 });
		const week = measure(7);
		expect(week.now.lostUsd).toBeCloseTo(5.4);
		expect(week.before?.lostUsd).toBeCloseTo(1);
		expect(measure(90).before).toBeNull();
	});

	it('gives no share of the spend in a window that spent nothing', () => {
		const got = windowMeasures({
			entries: [],
			logbooks: new Map(),
			builds: [],
			pullStates: new Map(),
			now: NOW,
			days: 7
		});
		expect(got.now).toMatchObject({ lostUsd: 0, lostShare: null });
	});

	it('moves a kind with nothing now, but something the window before, to the quiet list', () => {
		// #2's fix round fell 8 days back: in the 7 days before this week, not in this week
		const week = measure(7);
		expect(week.lost.map((r) => r.kind)).not.toContain('fixRounds');
		expect(week.quiet).toMatchObject([
			{ kind: 'fixRounds', usd: 0, count: 0, before: { usd: 1, count: 1 } }
		]);
		expect(measure().quiet).toEqual([]);
	});

	it('names the one or two rows to change first: the costliest rows of dollars, else the most frequent', () => {
		expect(measure().changeFirst).toEqual(['unlanded', 'fixRounds']);
		const row = (kind: LostRow['kind'], usd: number | null, count: number): LostRow => ({
			kind,
			usd,
			count,
			before: null,
			items: []
		});
		expect(changeFirst([row('retried', 0.5, 1), row('refused', null, 4)])).toEqual(['retried']);
		expect(changeFirst([row('refused', null, 4), row('flaky', null, 1)])).toEqual(['refused']);
		expect(changeFirst([])).toEqual([]);
	});

	it('shows nothing lost for a window with no history', () => {
		const got = windowMeasures({
			entries: [],
			logbooks: new Map(),
			builds: [],
			pullStates: new Map(),
			now: NOW,
			days: 7
		});
		expect(got.lost).toEqual([]);
		expect(got.quiet).toEqual([]);
		expect(got.changeFirst).toEqual([]);
		expect(got.now).toMatchObject({ pulls: 0, spentUsd: 0, costPerPullUsd: null });
		expect(got.before).toBeNull();
	});
});

describe('windowMeasures: the money, the flow and the Sessions', () => {
	it('says what of each kind of work was spent in Builds that did not land, which Lost and reworked counts with those Builds', () => {
		const got = measure();
		const step = (s: string) => got.money.bySteps.find((x) => x.step === s);
		// #2's fix round ($1) reworked a Build that opened its draft; #3's ($1) was inside its failed Build
		expect(step('fix')).toEqual({ step: 'fix', usd: 2, sessions: 2, unlandedUsd: 1 });
		expect(got.lost.find((r) => r.kind === 'fixRounds')?.usd).toBe(1);
		// #3's build Session ($3) is in its failed Build too; #1's, #2's and #4's are not
		expect(step('build')?.unlandedUsd).toBe(3);
		expect(step('reviewRound')?.unlandedUsd).toBe(0);
	});

	it('splits the spend by kind of work and by model, with the share read from the cache', () => {
		const models = [
			{
				model: 'big',
				inputTokens: 100,
				outputTokens: 10,
				cacheReadTokens: 800,
				cacheWriteTokens: 100,
				costUsd: 0.9
			},
			{
				model: 'small',
				inputTokens: 100,
				outputTokens: 10,
				cacheReadTokens: 0,
				cacheWriteTokens: 0,
				costUsd: 0.1
			}
		];
		const got = windowMeasures({
			entries: [line('5', ago(1), 1, { models }), line('5', ago(1, 5), 0.5, { step: 'review' })],
			logbooks: new Map(),
			builds: [],
			pullStates: new Map(),
			now: NOW,
			days: 7,
			dailyUsd: 8
		});
		expect(got.money.bySteps).toEqual([
			{ step: 'build', usd: 1, sessions: 1, unlandedUsd: 0 },
			{ step: 'review', usd: 0.5, sessions: 1, unlandedUsd: 0 }
		]);
		expect(got.money.byModel).toEqual([
			{ model: 'big', usd: 0.9, cacheShare: 0.8 },
			{ model: 'small', usd: 0.1, cacheShare: 0 }
		]);
		expect(got.money).toMatchObject({ modelled: 1, sessions: 2, dailyUsd: 8 });
		expect(got.money.cacheShare).toBeCloseTo(800 / 1100);
	});

	it('gives every local day of the window, today last, a quiet day as nothing', () => {
		const { daily } = measure(7).money;
		expect(daily).toHaveLength(7);
		expect(daily.at(-1)?.day).toBe(dayKey(NOW.getTime()));
		expect(daily.reduce((sum, d) => sum + d.usd, 0)).toBeCloseTo(6.6);
		expect(measure(90).money.daily).toHaveLength(90);
	});

	it('follows the Builds from the Go to merged, and the time from a draft to its merge', () => {
		expect(measure().flow).toEqual({
			began: 4,
			drafted: 3,
			merged: 2,
			handedBack: 0,
			failed: 1,
			stopped: 0,
			building: 0,
			// #1 merged a day after its draft, #2 two days after
			timeToMergeMs: 1.5 * DAY,
			mergeTimed: 2
		});
	});

	it('counts the Sessions by how they ended, with the median a Session ran', () => {
		const { sessions } = measure();
		expect(sessions.total).toBe(9);
		expect(sessions.medianMs).toBe(10 * 60_000);
		expect(sessions.timed).toBe(9);
		expect(sessions.outcomes).toEqual([
			{ outcome: 'done', count: 7 },
			{ outcome: 'failed', count: 2 }
		]);
	});
});
