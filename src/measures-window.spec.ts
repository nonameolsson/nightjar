import { describe, expect, it } from 'vitest';
import type { Build } from './builds.js';
import type { PullState } from './code-host.js';
import type { LogbookEntry } from './logbook.js';
import type { Logbooks, PullStates } from './measures.js';
import {
	byReason,
	changeFirst,
	changeMeasures,
	comparisons,
	dayKey,
	FEWEST_TO_COMPARE,
	windowMeasures,
	type Headline,
	type LostItem,
	type LostRow,
	type WindowDays,
	yoursOf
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

describe('the Conflict work of a period', () => {
	const fix = (
		feature: string,
		days: number,
		conflictUsd: number,
		conflicting: string[],
		over: Partial<Build> = {}
	) =>
		build(feature, 1, 'draftOpened', ago(days), {
			kind: 'conflictFix',
			pullUrl: url(feature),
			conflictUsd,
			conflictFix: { gaveUp: false, conflicting },
			...over
		});
	const period = (...builds: Build[]) =>
		windowMeasures({
			entries: [],
			logbooks: new Map(),
			builds,
			pullStates: null,
			now: NOW,
			days: 30
		});

	it('lists the costliest pull requests first, each with its whole Conflict work, and counts the files of the period’s fixes', () => {
		const got = period(
			fix('1', 5, 0.5, ['src/a.ts']),
			// before the period: in #2's Conflict work, but its file is not one of the period's
			fix('2', 45, 2, ['src/old.ts']),
			fix('2', 4, 1, ['src/b.ts', 'src/a.ts']),
			// no fix of #3's ran in the period
			fix('3', 50, 9, ['src/c.ts'])
		);
		expect(got.conflictPulls.map((p) => [p.feature, p.work.fixes, p.work.costUsd])).toEqual([
			['2', 2, 3],
			['1', 1, 0.5]
		]);
		expect(got.conflictFiles).toEqual([
			{ file: 'src/a.ts', fixes: 2 },
			{ file: 'src/b.ts', fixes: 1 }
		]);
	});

	it('keeps the Conflict fixes row when every one gave up, so what they came to is still listed', () => {
		const got = period(
			fix('1', 5, 1, ['src/a.ts'], {
				state: 'handedBack',
				conflictFix: { gaveUp: true, conflicting: ['src/a.ts'] }
			})
		);
		expect(got.lost.map((r) => r.kind)).toContain('conflicts');
		expect(got.conflictPulls[0]?.work.gaveUp).toBe(1);
	});

	it('is changed by no Base merge', () => {
		const fixes = [fix('1', 5, 0.5, ['src/a.ts'])];
		const merged = windowMeasures({
			entries: [],
			logbooks: booksOf({
				at: ago(3),
				feature: '1',
				kind: 'baseMerge',
				end: 'merged',
				base: 'origin/main'
			}),
			builds: fixes,
			pullStates: null,
			now: NOW,
			days: 30
		});
		expect(merged.conflictPulls).toEqual(period(...fixes).conflictPulls);
		expect(merged.conflictFiles).toEqual(period(...fixes).conflictFiles);
	});
});

describe('changeMeasures', () => {
	const sonnet = { model: 'sonnet', effort: 'high', nightjar: '1.0.0' };
	const opus = { ...sonnet, model: 'opus' };

	// One Build a Feature, `days` back, drafted an hour later and merged, under `fingerprint`
	const history = (features: readonly (readonly [string, number, typeof sonnet])[]) => ({
		entries: features.map(([f, days, fingerprint]) => line(f, ago(days, 30), 2, { fingerprint })),
		logbooks: booksOf(
			...features.flatMap(([f, days]) => [claim(f, ago(days)), draft(f, ago(days, 60))])
		),
		builds: features.map(([f, days]) => build(f, 1, 'draftOpened', ago(days), { pullUrl: url(f) })),
		pullStates: new Map(features.map(([f]) => [url(f), merged(ago(1))])),
		now: NOW
	});

	it('compares the Builds that began after a change with those before it, over equal spans', () => {
		const [change] = changeMeasures(
			history([
				// further back than the span, so in neither
				['1', 25, sonnet],
				['2', 15, sonnet],
				['3', 12, sonnet],
				['4', 11, sonnet],
				['5', 10, opus],
				['6', 5, opus],
				['7', 1, opus]
			])
		);
		expect(change?.change.what).toEqual(['model']);
		expect(change?.change.at).toBe(Date.parse(ago(10)));
		expect(change?.spanMs).toBeGreaterThan(9.9 * DAY);
		expect(change?.spanMs).toBeLessThanOrEqual(10 * DAY + 1);
		// the Build that was first under the change counts after it
		expect(change?.now.pulls).toBe(3);
		expect(change?.before?.pulls).toBe(3);
		expect(change?.compare.costPerPull).toEqual({ kind: 'compare' });
	});

	it('says which figures rest on fewer than three merges or drafts', () => {
		const [change] = changeMeasures(
			history([
				['1', 25, sonnet],
				['2', 11, sonnet],
				['3', 10, opus],
				['4', 5, opus],
				['5', 1, opus]
			])
		);
		expect(change?.compare.costPerPull).toEqual({
			kind: 'few',
			period: 'before',
			of: 'drafts',
			n: 1
		});
	});

	it('takes as short a span after a change as the history before it', () => {
		const [change] = changeMeasures(
			history([
				['1', 12, sonnet],
				['2', 10, opus],
				['3', 1, opus]
			])
		);
		expect(Math.round((change?.spanMs ?? 0) / DAY)).toBe(2);
		expect(change?.now.pulls).toBe(1);
		expect(change?.before?.pulls).toBe(1);
	});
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

	it('gives the median from a draft to its merge, the time it waited on a review, from the merges that say when', () => {
		const { now, before } = measure();
		// #1 merged a day after its draft, #2 two days after; #4 is still open
		expect(now.timeToMergeMs).toBe(1.5 * DAY);
		expect(now.mergeTimed).toBe(2);
		// #9 merged 23 hours after its draft
		expect(before).toMatchObject({ timeToMergeMs: 23 * 3_600_000, mergeTimed: 1 });
		// a merge the Code host gave no time for is not measured
		const untimed = new Map(STATES);
		untimed.set(url('2'), { merged: true, commits: [ours] });
		expect(measure(30, { pullStates: untimed }).now).toMatchObject({
			merged: 2,
			timeToMergeMs: DAY,
			mergeTimed: 1
		});
		// with a Code host that cannot say what merged, there is no time to measure
		expect(measure(30, { pullStates: null }).now).toMatchObject({
			timeToMergeMs: null,
			mergeTimed: 0
		});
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

	it('leaves the merged count and the spend per merged pull request out when the Code host cannot say', () => {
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

describe('windowMeasures: Lost or reworked', () => {
	it('counts a Build that failed once, with every Session of it, its fix round too', () => {
		const unlanded = measure().lost.find((r) => r.kind === 'unlanded');
		expect(unlanded).toMatchObject({ usd: 4, count: 1, before: { usd: 0, count: 0 } });
		// by its reason, with the Build under it
		expect(unlanded?.items).toEqual([
			{
				text: 'the check stayed red',
				feature: null,
				title: null,
				session: `s-3-${ago(6, 20)}`,
				state: 'failed',
				usd: 4,
				times: 1,
				builds: [{ feature: '3', title: 'Feature 3', session: `s-3-${ago(6, 20)}`, usd: 4 }]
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
		// a call allowedCommands cannot allow says why; one it could carries no mark
		expect(rows.get('refused')?.items.map((i) => [i.text, i.times, i.denied])).toEqual([
			['Bash: curl https://x', 2, 'network'],
			['Bash: npm run e2e', 1, undefined]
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
		// #4's Session failed on a Passing fault, which no change to the repo prevents
		expect(now.yoursUsd).toBeCloseTo(5.6);
		expect(before).toMatchObject({ lostUsd: 0, lostShare: 0, yoursUsd: 0 });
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

	it('names the one or two rows to change first: the most dollars a change to the repo could save, else the most frequent', () => {
		expect(measure().changeFirst).toEqual(['unlanded', 'fixRounds']);
		const row = (
			kind: LostRow['kind'],
			usd: number | null,
			count: number,
			notYours = { stopped: 0, passing: 0 }
		): LostRow => ({
			kind,
			usd,
			count,
			before: null,
			items: [],
			notYours: usd === null ? null : notYours
		});
		expect(changeFirst([row('retried', 0.5, 1), row('refused', null, 4)])).toEqual(['retried']);
		expect(changeFirst([row('refused', null, 4), row('flaky', null, 1)])).toEqual(['refused']);
		expect(changeFirst([])).toEqual([]);
		// the costliest row, mostly stopped, ranks under one wholly the repo's; one wholly stopped is never named
		expect(
			changeFirst([
				row('unlanded', 5, 3, { stopped: 4, passing: 0 }),
				row('fixRounds', 2, 2),
				row('retried', 1, 1, { stopped: 0, passing: 1 }),
				row('refused', null, 4)
			])
		).toEqual(['fixRounds', 'unlanded']);
		expect(
			changeFirst([row('unlanded', 5, 3, { stopped: 4, passing: 1 }), row('refused', null, 4)])
		).toEqual(['refused']);
	});

	it('knows the repo has a quick command when factory.json names one, or a Quick round ran in the window', () => {
		expect(measure().quickCheck).toBe(false);
		const input = {
			logbooks: BOOKS,
			builds: BUILDS,
			pullStates: STATES,
			now: NOW,
			days: 30 as const
		};
		expect(windowMeasures({ ...input, entries: ENTRIES, quickCheck: true }).quickCheck).toBe(true);
		const quick = line('2', ago(8, 25), 0.2, { step: 'quick', outcome: 'round 1' });
		expect(windowMeasures({ ...input, entries: [...ENTRIES, quick] }).quickCheck).toBe(true);
		// a Quick round before the window says nothing of this one
		expect(windowMeasures({ ...input, entries: [...ENTRIES, quick], days: 7 }).quickCheck).toBe(
			false
		);
	});

	it('splits off what no change to the repo prevents: stopped Builds, and Builds and Sessions that met a Passing fault', () => {
		const with3 = (over: Partial<Build>) =>
			windowMeasures({
				entries: ENTRIES,
				logbooks: BOOKS,
				builds: BUILDS.map((b) => (b.feature === '3' ? { ...b, ...over } : b)),
				pullStates: STATES,
				now: NOW,
				days: 30
			});
		const rows = (w: ReturnType<typeof with3>) => new Map(w.lost.map((r) => [r.kind, r]));
		// as it stands, #3 failed on what the repo can fix; only #4's overloaded Session is not
		const failed = rows(measure());
		expect(failed.get('unlanded')?.notYours).toEqual({ stopped: 0, passing: 0 });
		expect(failed.get('retried')?.notYours).toEqual({ stopped: 0, passing: 0.8 });
		expect(failed.get('refused')?.notYours).toBeNull();
		// #3 stopped: its $4 is not the repo's to fix, and Change first passes over it
		const stopped = with3({ state: 'stopped', reason: 'stopped by a person' });
		expect(rows(stopped).get('unlanded')?.notYours).toEqual({ stopped: 4, passing: 0 });
		expect(yoursOf(rows(stopped).get('unlanded') ?? { usd: null, notYours: null })).toBe(0);
		expect(stopped.now.lostUsd).toBeCloseTo(6.4);
		expect(stopped.now.yoursUsd).toBeCloseTo(1.6);
		expect(stopped.changeFirst).toEqual(['fixRounds', 'reviewRounds']);
		// #3 failed on a Passing fault, such as an overloaded model
		const passing = with3({ reason: 'API Error: 529 overloaded', passingFault: true });
		expect(rows(passing).get('unlanded')?.notYours).toEqual({ stopped: 0, passing: 4 });
		expect(passing.now.yoursUsd).toBeCloseTo(1.6);
	});

	it('groups the Builds that did not land by how and why they ended, the costliest reason first', () => {
		const item = (feature: string, state: LostItem['state'], text: string, usd: number) => ({
			text,
			feature,
			title: `Feature ${feature}`,
			session: `s-${feature}`,
			state,
			usd,
			times: 1
		});
		const grouped = byReason([
			item('5', 'failed', 'git commit failed: the index is locked', 3),
			item('6', 'handedBack', 'the check stayed red after 3 fix rounds', 2.5),
			item('7', 'failed', 'git commit failed: the index is locked', 1),
			item('8', 'handedBack', 'the check stayed red after 3 fix rounds', 2),
			// the same words, ended another way, are another reason
			item('9', 'stopped', 'git commit failed: the index is locked', 0.5)
		]);
		expect(grouped.map((g) => [g.state, g.text, g.usd, g.times])).toEqual([
			['handedBack', 'the check stayed red after 3 fix rounds', 4.5, 2],
			['failed', 'git commit failed: the index is locked', 4, 2],
			['stopped', 'git commit failed: the index is locked', 0.5, 1]
		]);
		expect(grouped[0]?.builds?.map((b) => [b.feature, b.usd])).toEqual([
			['6', 2.5],
			['8', 2]
		]);
		expect(grouped[0]).toMatchObject({ feature: null, title: null });
	});

	it('names an item by its Feature: the title its Build recorded, else another Build of it, else the one the page knows', () => {
		const got = windowMeasures({
			entries: ENTRIES,
			logbooks: BOOKS,
			// #2's Build recorded no title, but an earlier Build of it did; #3's and #4's none at all
			builds: [
				build('2', 0, 'failed', ago(20), { title: 'Second' }),
				...BUILDS.map((b) =>
					b.feature === '2' || b.feature === '3' || b.feature === '4' ? { ...b, title: null } : b
				)
			],
			pullStates: STATES,
			now: NOW,
			days: 30,
			titles: new Map([
				['3', 'Third'],
				['4', 'Fourth']
			])
		});
		const rows = new Map(got.lost.map((r) => [r.kind, r]));
		expect(rows.get('fixRounds')?.items[0]).toMatchObject({ feature: '2', title: 'Second' });
		expect(rows.get('unlanded')?.items[0]?.builds?.[0]).toMatchObject({
			feature: '3',
			title: 'Third'
		});
		expect(rows.get('reviewRounds')?.items[0]).toMatchObject({ feature: '4', title: 'Fourth' });
		// a flaky test and a failed setup, which no Build names, take the title too
		expect(rows.get('flaky')?.items[0]).toMatchObject({ feature: '4', title: 'Fourth' });
		expect(rows.get('setup')?.items[0]).toMatchObject({ feature: '3', title: 'Third' });
		// with nothing known, the item keeps no title, and the page shows its id
		const bare = windowMeasures({
			entries: ENTRIES,
			logbooks: BOOKS,
			builds: BUILDS.map((b) => ({ ...b, title: null })),
			pullStates: STATES,
			now: NOW,
			days: 30
		});
		expect(bare.lost.find((r) => r.kind === 'flaky')?.items[0]?.title).toBeNull();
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

describe('comparisons: which figures are compared with the window before', () => {
	const head = (over: Partial<Headline>): Headline => ({
		pulls: 10,
		merged: 8,
		unread: 0,
		autonomy: { kind: 'share', share: 1, merged: 8, autonomous: 8 },
		costPerPullUsd: 2,
		costPerMergedUsd: 3,
		timeToPullMs: 60_000,
		timeToMergeMs: 3_600_000,
		mergeTimed: 8,
		spentUsd: 30,
		sessions: 20,
		lostUsd: 5,
		lostShare: 5 / 30,
		yoursUsd: 5,
		...over
	});

	it('compares every figure that rests on at least three merges or drafts in both windows', () => {
		expect(FEWEST_TO_COMPARE).toBe(3);
		const three = { merged: 3, pulls: 3, mergeTimed: 3 };
		const got = comparisons(head(three), head(three));
		expect(Object.values(got).every((c) => c.kind === 'compare')).toBe(true);
		// with no window before, the page says there is no earlier data instead
		expect(Object.values(comparisons(head({}), null)).every((c) => c.kind === 'compare')).toBe(
			true
		);
	});

	it('draws no change on one merge: Autonomy and the spend per merged pull request are too few to compare', () => {
		const got = comparisons(head({ merged: 1, mergeTimed: 1 }), head({}));
		expect(got.autonomy).toEqual({ kind: 'few', period: 'now', of: 'merges', n: 1 });
		expect(got.timeToMerge).toEqual({ kind: 'few', period: 'now', of: 'merges', n: 1 });
		expect(got.costPerMerged).toEqual({ kind: 'few', period: 'now', of: 'merges', n: 1 });
		// the drafts are many, so the figures on drafts still compare
		expect(got.costPerPull).toEqual({ kind: 'compare' });
		expect(got.timeToPull).toEqual({ kind: 'compare' });
		expect(got.merged).toEqual({ kind: 'compare' });
		// too few the window before says so too
		expect(comparisons(head({}), head({ merged: 2 })).autonomy).toEqual({
			kind: 'few',
			period: 'before',
			of: 'merges',
			n: 2
		});
	});

	it('draws no change on the figures of drafts, nor on the merged count, below three drafts', () => {
		const got = comparisons(head({ pulls: 2, merged: 2 }), head({}));
		expect(got.costPerPull).toEqual({ kind: 'few', period: 'now', of: 'drafts', n: 2 });
		expect(got.timeToPull).toEqual({ kind: 'few', period: 'now', of: 'drafts', n: 2 });
		expect(got.merged).toEqual({ kind: 'few', period: 'now', of: 'drafts', n: 2 });
	});

	it('draws no change on what rests on merges while more drafts are not read yet than merged', () => {
		// 9 drafts: 4 merged, 5 not read from the Code host yet
		const got = comparisons(head({ pulls: 9, merged: 4, unread: 5 }), head({}));
		expect(got.merged).toEqual({ kind: 'unread', period: 'now', unread: 5 });
		expect(got.autonomy).toEqual({ kind: 'unread', period: 'now', unread: 5 });
		expect(got.costPerMerged).toEqual({ kind: 'unread', period: 'now', unread: 5 });
		expect(got.timeToMerge).toEqual({ kind: 'unread', period: 'now', unread: 5 });
		expect(got.costPerPull).toEqual({ kind: 'compare' });
		// as many read as not still compares
		expect(comparisons(head({ merged: 4, unread: 4 }), head({})).merged).toEqual({
			kind: 'compare'
		});
		// one merge with most not read: too few is said first
		expect(comparisons(head({ merged: 1, unread: 6 }), head({})).autonomy).toMatchObject({
			kind: 'few'
		});
	});

	it("keeps comparing Lost or reworked's dollars, unless the window before spent nothing", () => {
		expect(comparisons(head({ merged: 1, pulls: 1 }), head({})).lost).toEqual({ kind: 'compare' });
		expect(comparisons(head({}), head({ spentUsd: 0 })).lost).toEqual({ kind: 'unspent' });
	});

	it('gives each window its comparisons', () => {
		// 30 days: 2 merges of 3 drafts; the 30 before: 1 of 1
		expect(measure().compare).toMatchObject({
			merged: { kind: 'few', period: 'before', of: 'drafts', n: 1 },
			autonomy: { kind: 'few', period: 'now', of: 'merges', n: 2 },
			timeToMerge: { kind: 'few', period: 'now', of: 'merges', n: 2 },
			lost: { kind: 'compare' }
		});
	});
});

describe('windowMeasures: the money, the flow and the Sessions', () => {
	it('says what of each kind of work was spent in Builds that did not land, which Lost or reworked counts with those Builds', () => {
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

	it('follows the Builds from the Go to merged', () => {
		expect(measure().flow).toEqual({
			began: 4,
			drafted: 3,
			merged: 2,
			handedBack: 0,
			failed: 1,
			stopped: 0,
			building: 0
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
