// The fold of src/builds.ts, entries in and Builds out: one Feature's Logbook entries, its ledger lines and the work a live process holds it for give its Builds in order, with no file read. One row per case.
import { describe, expect, it } from 'vitest';
import { foldBuilds, type FeatureRecord, type FoldedBuild } from './builds.js';
import type { Spent } from './ledger.js';
import type { Decision, LogbookEntry } from './logbook.js';
import { STOPPED_BY_A_PERSON } from './standing.js';

// the minute of a day, as a time
const t = (minute: number) => new Date(Date.UTC(2026, 9, 30, 9, minute)).toISOString();
const PULL = 'https://github.com/o/app/pull/9';

const entry = (
	minute: number,
	decision: Decision,
	place: { ticket?: string; session?: string } = {}
): LogbookEntry => ({ at: t(minute), feature: '1', ...decision, ...place });

const started = (minute: number, by: 'go' | 'feedback' = 'go') =>
	entry(minute, { kind: 'buildStarted', by, branch: 'factory/1', base: 'main', workflow: null });

const opened = (minute: number, created = true) =>
	entry(minute, { kind: 'pullOpened', url: PULL, created });

const line = (
	minute: number,
	step: Spent['step'],
	over: { id?: string; usd?: number; took?: number; outcome?: string } = {}
): Spent => ({
	feature: '1',
	branch: 'factory/1',
	ticket: null,
	at: Date.parse(t(minute)),
	costUsd: over.usd ?? 1,
	built: false,
	step,
	session: over.id ?? `s-${String(minute)}`,
	outcome: over.outcome ?? 'ok',
	...(over.took === undefined ? {} : { durationMs: over.took * 60_000 })
});

type FixEnd = Extract<Decision, { kind: 'pullFix' }>['end'];

// a build that opened a draft, then a Pull-check fix whose Session ran 5 minutes up to minute 60 and ended as `end`
const pullFix = (end: FixEnd, why?: string): Pick<Row, 'entries' | 'lines'> => ({
	entries: [
		started(0),
		opened(20),
		entry(
			60,
			{
				kind: 'pullFix',
				round: 1,
				rounds: 2,
				failing: [],
				end,
				...(why === undefined ? {} : { why })
			},
			{ session: 'fix1' }
		)
	],
	lines: [line(60, 'pullChecks', { id: 'fix1', took: 5 })]
});

interface Row {
	readonly name: string;
	readonly entries: readonly LogbookEntry[];
	readonly lines?: readonly Spent[];
	readonly alive?: FeatureRecord['alive'];
	readonly builds: readonly Partial<FoldedBuild>[];
}

const draft = { kind: 'build', state: 'draftOpened', reason: null } as const;

const rows: readonly Row[] = [
	{
		name: 'nothing recorded and no live work gives no Build',
		entries: [],
		builds: []
	},
	{
		name: 'a build from the Go that opened a draft: its start, how long it ran, what its Sessions cost, its base, branch and draft',
		entries: [started(0), opened(30)],
		lines: [line(10, 'build', { usd: 1, took: 9 }), line(25, 'review', { usd: 0.5, took: 4 })],
		builds: [
			{
				kind: 'build',
				state: 'draftOpened',
				startedAt: t(0),
				durationMs: 30 * 60_000,
				costUsd: 1.5,
				reason: null,
				base: 'main',
				branch: 'factory/1',
				pullUrl: PULL
			}
		]
	},
	{
		name: 'a build that faulted is Failed, with the fault as its reason',
		entries: [
			started(0),
			entry(12, {
				kind: 'fault',
				place: 'while building Ticket #3',
				why: 'the Session ran\nout of budget',
				passing: false
			})
		],
		builds: [{ state: 'failed', reason: 'the Session ran out of budget', durationMs: 12 * 60_000 }]
	},
	{
		name: 'a build handed to a person is Handed back, with why',
		entries: [
			started(0),
			entry(5, { kind: 'handed', to: 'needsInfo', why: 'the Preflight asked 2 questions' })
		],
		builds: [{ state: 'handedBack', reason: 'the Preflight asked 2 questions' }]
	},
	{
		name: 'a build a person stopped from the Fleet is Stopped',
		entries: [started(0), entry(6, { kind: 'stopped' })],
		builds: [{ state: 'stopped', reason: STOPPED_BY_A_PERSON }]
	},
	{
		name: 'a Ticket thrown away because a person stopped it is Stopped',
		entries: [started(0), entry(6, { kind: 'thrownAway', branch: null, why: STOPPED_BY_A_PERSON })],
		builds: [{ state: 'stopped', reason: STOPPED_BY_A_PERSON }]
	},
	{
		name: 'a Session whose ledger line says a person stopped it is Stopped',
		entries: [started(0)],
		lines: [line(4, 'build', { outcome: STOPPED_BY_A_PERSON })],
		builds: [{ state: 'stopped', reason: STOPPED_BY_A_PERSON }]
	},
	{
		name: 'a Feedback round a person stopped is Stopped',
		entries: [
			started(0, 'feedback'),
			entry(4, { kind: 'feedbackRound', end: 'stopped', answered: [], left: [] })
		],
		builds: [{ kind: 'feedbackRound', state: 'stopped', reason: STOPPED_BY_A_PERSON }]
	},
	{
		name: 'a paused build is Stopped, saying it was paused',
		entries: [started(0), entry(9, { kind: 'paused', why: 'the daily limit was reached' })],
		builds: [{ state: 'stopped', reason: 'paused: the daily limit was reached' }]
	},
	{
		name: 'a build with no end and no live work is Stopped, the run having ended before it did',
		entries: [started(0)],
		lines: [line(7, 'build')],
		builds: [{ state: 'stopped', reason: 'the run ended before it did', durationMs: 7 * 60_000 }]
	},
	{
		name: 'a build with no end that live work holds is Building, with no duration',
		entries: [started(0)],
		lines: [line(10, 'build', { usd: 2 })],
		alive: { kind: 'build', startedAt: t(5) },
		builds: [
			{
				kind: 'build',
				state: 'building',
				startedAt: t(0),
				durationMs: null,
				costUsd: 2,
				reason: null
			}
		]
	},
	{
		name: 'a fault beats a later hand-back',
		entries: [
			started(0),
			entry(3, { kind: 'fault', place: 'in the Review', why: 'it broke', passing: false }),
			entry(4, { kind: 'handed', to: 'human', why: 'a person has to look' })
		],
		builds: [{ state: 'failed', reason: 'it broke' }]
	},
	{
		name: "a person's Stop beats a later pause",
		entries: [
			started(0),
			entry(3, { kind: 'stopped' }),
			entry(4, { kind: 'paused', why: 'the daily limit was reached' })
		],
		builds: [{ state: 'stopped', reason: STOPPED_BY_A_PERSON }]
	},
	{
		name: 'the last of a hand-back and a draft counts',
		entries: [
			started(0),
			entry(3, { kind: 'handed', to: 'human', why: 'a person has to look' }),
			opened(5)
		],
		builds: [draft]
	},
	{
		name: 'the last of a draft and a pause counts',
		entries: [started(0), opened(3), entry(5, { kind: 'paused', why: 'the limit' })],
		builds: [{ state: 'stopped', reason: 'paused: the limit' }]
	},
	{
		name: 'a Ticket thrown away for another reason leaves a later draft the end',
		entries: [
			started(0),
			entry(3, { kind: 'thrownAway', branch: 'attempt/1', why: 'its check failed' }),
			opened(9)
		],
		builds: [draft]
	},
	{
		name: 'a Feedback round inside a build from the Go is part of that Build',
		entries: [
			started(0),
			opened(10),
			entry(20, { kind: 'feedbackRound', end: 'answered', answered: ['c1'], left: [] }),
			opened(21, false)
		],
		builds: [draft]
	},
	{
		name: 'a build started by a request for changes is a Feedback round Build',
		entries: [
			started(0, 'feedback'),
			entry(2, { kind: 'ticketStarted' }, { ticket: '5' }),
			opened(9, false)
		],
		builds: [{ kind: 'feedbackRound', state: 'draftOpened' }]
	},
	{
		name: 'a Pull-check fix that pushed is Draft opened, starting when its Session did and still naming the draft',
		...pullFix('pushed'),
		builds: [
			draft,
			{
				kind: 'pullCheckFix',
				state: 'draftOpened',
				reason: null,
				startedAt: t(55),
				durationMs: 5 * 60_000,
				costUsd: 1,
				base: 'main',
				branch: 'factory/1',
				pullUrl: PULL
			}
		]
	},
	{
		name: 'a Pull-check fix that gave up is Handed back, with why in one line',
		...pullFix('gaveUp', 'it\ncould not\nfix it'),
		builds: [draft, { kind: 'pullCheckFix', state: 'handedBack', reason: 'it could not fix it' }]
	},
	{
		name: 'a Pull-check fix whose push faulted is Failed',
		...pullFix('faulted', 'git push was refused'),
		builds: [draft, { kind: 'pullCheckFix', state: 'failed', reason: 'git push was refused' }]
	},
	{
		name: 'a Pull-check fix that paused is Stopped, saying it was paused',
		...pullFix('paused', 'the limit'),
		builds: [draft, { kind: 'pullCheckFix', state: 'stopped', reason: 'paused: the limit' }]
	},
	{
		name: 'a Pull-check fix that paused with no why is Stopped, paused',
		...pullFix('paused'),
		builds: [draft, { kind: 'pullCheckFix', state: 'stopped', reason: 'paused' }]
	},
	{
		name: 'a Pull-check fix whose push a person beat is Stopped, a person having pushed first',
		...pullFix('diverged'),
		builds: [draft, { kind: 'pullCheckFix', state: 'stopped', reason: 'a person pushed first' }]
	},
	{
		name: 'a Pull-check fix a person stopped is Stopped',
		...pullFix('stopped'),
		builds: [draft, { kind: 'pullCheckFix', state: 'stopped', reason: STOPPED_BY_A_PERSON }]
	},
	{
		name: 'a Conflict fix a person stopped is Stopped',
		entries: [
			started(0),
			opened(20),
			entry(
				40,
				{ kind: 'conflictFix', round: 1, rounds: 2, conflicting: ['a.ts'], end: 'stopped' },
				{ session: 'merge1' }
			)
		],
		lines: [line(40, 'conflicts', { id: 'merge1', took: 8 })],
		builds: [
			draft,
			{ kind: 'conflictFix', state: 'stopped', reason: STOPPED_BY_A_PERSON, startedAt: t(32) }
		]
	},
	{
		name: 'a fix round that faulted in its Session is a Failed Build of its own',
		entries: [
			started(0),
			opened(20),
			entry(70, {
				kind: 'fault',
				place: 'in Conflict fix 1',
				why: 'git push was refused',
				passing: true
			})
		],
		builds: [draft, { kind: 'conflictFix', state: 'failed', reason: 'git push was refused' }]
	},
	{
		name: 'a fix round merged with no Session begins when it ends',
		entries: [
			started(0),
			opened(20),
			entry(60, { kind: 'pullFix', round: 1, rounds: 2, failing: [], end: 'pushed' })
		],
		builds: [draft, { kind: 'pullCheckFix', startedAt: t(60), durationMs: 0, costUsd: 0 }]
	},
	{
		name: 'a Pull-check fix in a Slot is a Building Build after the build that opened the draft',
		entries: [started(0), opened(20)],
		alive: { kind: 'pullCheckFix', startedAt: t(90) },
		builds: [
			{ ...draft, pullUrl: PULL },
			{ kind: 'pullCheckFix', state: 'building', startedAt: t(90), pullUrl: PULL, base: 'main' }
		]
	},
	{
		name: "a build in a Slot is the Logbook's last build, even one whose decisions read as an end",
		entries: [started(0), entry(5, { kind: 'handed', to: 'needsInfo', why: 'a Ticket asked' })],
		alive: { kind: 'build', startedAt: t(90) },
		builds: [{ kind: 'build', state: 'building', startedAt: t(0), reason: null }]
	},
	{
		name: 'a build in a Slot after a fix round is a Building Build of its own',
		...pullFix('pushed'),
		alive: { kind: 'build', startedAt: t(90) },
		builds: [
			draft,
			{ kind: 'pullCheckFix', state: 'draftOpened' },
			{ kind: 'build', state: 'building', startedAt: t(90), branch: 'factory/1', pullUrl: PULL }
		]
	},
	{
		name: 'a build of a Logbook that did not record its start is read from the live work',
		entries: [],
		lines: [line(3, 'build')],
		alive: { kind: 'build', startedAt: t(90) },
		builds: [{ kind: 'build', state: 'building', startedAt: t(90), costUsd: 0, base: null }]
	},
	{
		name: "a Build's Sessions are the ledger lines from its start up to the next Build's",
		entries: [
			started(0),
			opened(30),
			started(40, 'feedback'),
			opened(50, false),
			started(60, 'feedback')
		],
		lines: [
			line(10, 'build', { usd: 1 }),
			// written as the Feedback round began: today the round's
			line(40, 'review', { usd: 2 }),
			line(45, 'feedback', { usd: 4 }),
			line(70, 'feedback', { usd: 8 })
		],
		builds: [
			{ kind: 'build', costUsd: 1, durationMs: 30 * 60_000 },
			{ kind: 'feedbackRound', costUsd: 6, state: 'draftOpened' },
			{ kind: 'feedbackRound', costUsd: 8, state: 'stopped', durationMs: 10 * 60_000 }
		]
	}
];

describe('the fold of a Feature into its Builds', () => {
	it.each(rows)('$name', ({ entries, lines = [], alive = null, builds }) => {
		expect(foldBuilds({ entries, lines, alive })).toMatchObject(builds);
	});

	it('gives each Build its own Logbook entries and ledger lines', () => {
		const fix = pullFix('pushed');
		const first = line(10, 'build');
		const round = started(80, 'feedback');
		const answered = entry(85, { kind: 'feedbackRound', end: 'answered', answered: [], left: [] });
		const [build, pullCheckFix, feedback] = foldBuilds({
			entries: [...fix.entries, round, answered],
			lines: [first, ...(fix.lines ?? [])],
			alive: null
		});
		expect(build?.entries).toEqual(fix.entries.slice(0, 2));
		expect(build?.lines).toEqual([first]);
		expect(pullCheckFix?.entries).toEqual(fix.entries.slice(2));
		expect(pullCheckFix?.lines).toEqual(fix.lines);
		expect(feedback?.entries).toEqual([round, answered]);
		expect(feedback?.lines).toEqual([]);
	});
});
