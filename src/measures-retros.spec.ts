import { describe, expect, it } from 'vitest';
import type { PullState } from './code-host.js';
import type { LogbookEntry } from './logbook.js';
import type { Logbooks, PullStates } from './measures.js';
import { retroMeasures } from './measures-retros.js';
import type { RetroRecord } from './prompt.js';
import type { Entry } from './spend.js';

const NOW = new Date('2026-11-26T12:00:00.000Z');
const DAY = 86_400_000;
const days = (n: number, hours = 0) =>
	new Date(NOW.getTime() - n * DAY + hours * 3_600_000).toISOString();
const url = (feature: string) => `https://code.example/pull/${feature}`;

const record = (over: Partial<RetroRecord> = {}): RetroRecord => ({
	at: days(57),
	session: 's-retro',
	window: { from: days(87), to: days(57), days: 30 },
	outcome: 'proposed',
	summary: 'S.',
	evidence: [],
	proposals: [],
	forNightjar: '',
	plan: '.factory/plans/retro-2026-09-30.md',
	feature: '50',
	...over
});

const started = (feature: string, at: string): LogbookEntry => ({
	at,
	feature,
	kind: 'buildStarted',
	by: 'go',
	branch: `factory/${feature}`,
	workflow: null
});
const ticket = (feature: string, at: string, id: string): LogbookEntry => ({
	at,
	feature,
	ticket: id,
	kind: 'ticketStarted'
});
const opened = (feature: string, at: string): LogbookEntry => ({
	at,
	feature,
	kind: 'pullOpened',
	url: url(feature),
	created: true
});
const review = (
	feature: string,
	at: string,
	axis: 'spec' | 'standards' | undefined,
	problems: readonly string[]
): LogbookEntry => ({
	at,
	feature,
	kind: 'review',
	...(axis === undefined ? {} : { axis }),
	verdict: problems.length === 0 ? 'approve' : 'changes',
	summary: null,
	issues: problems.map((problem) => ({ file: 'src/a.ts', problem }))
});
const session = (feature: string, at: string, over: Partial<Entry> = {}): Entry => ({
	at,
	repo: 'o/app',
	feature,
	ticket: '1',
	branch: `factory/${feature}`,
	step: 'build',
	session: `s-${feature}-${at}`,
	costUsd: 1,
	outcome: 'built',
	...over
});

const ours = { message: 'Build #1\n\nFactory-Ticket: #1', at: days(40) };
const theirs = { message: 'Fix a typo', at: days(40) };
const merged = (at: string, commits = [ours]): PullState => ({
	merged: true,
	mergedAt: at,
	commits
});

// Retro `retro-2026-09-30` made Feature #50, whose pull request merged 45 days ago. Before the merge: #50's own Build, with a Review of no axis, and #1's, which ran two fix rounds and a Quick round (one failed), started Ticket a twice and b once, had its spec issue raised twice and fixed, a standards issue, a Review round, and a person's commit on its merged pull request. After: #2, whose one Session asked questions.
const BOOKS: Logbooks = new Map([
	[
		'50',
		[
			started('50', days(58)),
			ticket('50', days(58, 1), 'x'),
			review('50', days(57), undefined, ['old']),
			opened('50', days(56))
		]
	],
	[
		'1',
		[
			started('1', days(50)),
			ticket('1', days(50, 1), 'a'),
			ticket('1', days(50, 2), 'b'),
			ticket('1', days(50, 3), 'a'),
			review('1', days(50, 6), 'spec', ['no test', 'wrong name']),
			review('1', days(50, 6), 'standards', ['long line']),
			review('1', days(50, 8), 'spec', ['no test']),
			opened('1', days(50, 9))
		]
	],
	['2', [started('2', days(30)), ticket('2', days(30, 1), 'c'), opened('2', days(30, 2))]]
]);
const ENTRIES: Entry[] = [
	session('50', days(58, 2)),
	session('1', days(50, 1)),
	session('1', days(50, 2), { step: 'fix', outcome: 'round 1' }),
	session('1', days(50, 3), { step: 'fix', outcome: 'failed: x', failure: 'lasting' }),
	session('1', days(50, 4), { step: 'quick', outcome: 'round 1' }),
	session('1', days(50, 7), { step: 'reviewRound', outcome: 'round 1' }),
	session('2', days(30, 1), { outcome: 'questions: 2' }),
	// a Retro is no Build's
	session('', days(20), { step: 'retro', outcome: 'failed: x' })
];
const STATES: ReadonlyMap<string, PullState> = new Map([
	[url('50'), merged(days(45), [])],
	[url('1'), merged(days(48), [ours, theirs])],
	[url('2'), merged(days(25))]
]);

const measured = (
	o: {
		records?: { name: string; record: RetroRecord }[];
		pullStates?: PullStates;
		now?: Date;
	} = {}
) =>
	retroMeasures({
		records: o.records ?? [{ name: 'retro-2026-09-30', record: record() }],
		logbooks: BOOKS,
		entries: ENTRIES,
		pullStates: o.pullStates === undefined ? STATES : o.pullStates,
		now: o.now ?? NOW,
		titles: new Map([['50', 'Tighten the lint rules']])
	});

describe('retroMeasures', () => {
	it('gives each merged Retro Feature one line, with the five numbers of the Builds before its merge and after it', () => {
		const r = measured();
		expect(r.unlinked).toEqual([]);
		expect(r.merged).toEqual([
			{
				retro: 'retro-2026-09-30',
				feature: '50',
				title: 'Tighten the lint rules',
				url: url('50'),
				mergedAt: days(45),
				before: {
					from: days(75),
					to: days(45),
					builds: 2,
					sessions: 6,
					failed: 1,
					tickets: 3,
					fixRounds: 3,
					spec: 2,
					standards: 1,
					noAxis: 1,
					reviewRounds: 1,
					merged: 2,
					personCommits: 1
				},
				after: {
					from: days(45),
					to: days(15),
					builds: 1,
					sessions: 1,
					failed: 1,
					tickets: 1,
					fixRounds: 0,
					spec: 0,
					standards: 0,
					noAxis: 0,
					reviewRounds: 0,
					merged: 1,
					personCommits: 0
				},
				soFar: false
			}
		]);
	});

	it('reads the date of each ledger line once, however many Retros and Builds there are', () => {
		let reads = 0;
		const counted = ENTRIES.map((e) => ({
			...e,
			get at() {
				reads += 1;
				return e.at;
			}
		}));
		reads = 0;
		retroMeasures({
			records: ['a', 'b', 'c'].map((name) => ({ name, record: record() })),
			logbooks: BOOKS,
			entries: counted,
			pullStates: STATES,
			now: NOW
		});
		expect(reads).toBe(ENTRIES.length);
	});

	it('marks an after side short of its 30 days as so far, and ends it now', () => {
		const states = new Map(STATES);
		// merged 20 days ago: #2's Build, 30 days ago, falls before it; #1's, 50 days ago, is not after the window's start
		states.set(url('50'), merged(days(20), []));
		const line = measured({ pullStates: states }).merged?.[0];
		expect(line?.soFar).toBe(true);
		expect(line?.before).toMatchObject({ from: days(50), to: days(20), builds: 1 });
		expect(line?.after).toMatchObject({ from: days(20), to: NOW.toISOString(), builds: 0 });
		// a day short of its 30 days is still so far; at 30 days it is not
		const short = measured({ pullStates: states, now: new Date(NOW.getTime() + 9 * DAY) });
		expect(short.merged?.[0]?.soFar).toBe(true);
		const full = measured({ pullStates: states, now: new Date(NOW.getTime() + 10 * DAY) });
		expect(full.merged?.[0]?.soFar).toBe(false);
	});

	it('names a Retro whose proposed Feature is not linked, and leaves out one that proposed nothing', () => {
		const r = measured({
			records: [
				{
					name: 'retro-2026-11-01',
					record: record({
						at: days(25),
						feature: undefined,
						plan: '.factory/plans/retro-2026-11-01.md'
					})
				},
				{
					name: 'retro-2026-11-10',
					record: record({
						at: days(16),
						feature: undefined,
						plan: '.factory/plans/retro-2026-11-10.md'
					})
				},
				{
					name: 'retro-2026-11-12',
					record: record({ at: days(14), feature: undefined, outcome: 'nothing', plan: undefined })
				}
			]
		});
		expect(r.merged).toEqual([]);
		expect(r.unlinked).toEqual([
			{ retro: 'retro-2026-11-10', at: days(16), plan: '.factory/plans/retro-2026-11-10.md' },
			{ retro: 'retro-2026-11-01', at: days(25), plan: '.factory/plans/retro-2026-11-01.md' }
		]);
	});

	it('measures no Retro whose Feature has not merged, or merged before the Retro ran, and none when the Code host cannot say', () => {
		const open = new Map(STATES);
		open.set(url('50'), { merged: false, commits: [] });
		expect(measured({ pullStates: open }).merged).toEqual([]);
		expect(
			measured({ records: [{ name: 'retro-2026-10-20', record: record({ at: days(37) }) }] }).merged
		).toEqual([]);
		expect(measured({ pullStates: null })).toEqual({ merged: null, unlinked: [] });
	});

	it('puts the newest merge first', () => {
		const r = measured({
			records: [
				{ name: 'retro-2026-09-30', record: record() },
				{ name: 'retro-2026-10-20', record: record({ at: days(37), feature: '2' }) }
			]
		});
		expect(r.merged?.map((m) => m.retro)).toEqual(['retro-2026-10-20', 'retro-2026-09-30']);
	});
});
