// The fold of src/builds.ts, entries in and Builds out: one Feature's Logbook entries, its ledger lines and the work a live process holds it for give its Builds in order, each ended by the rule of GLOSSARY.md's Build, with no file read. One row per case; a second table reads Logbooks and ledgers written before the writers recorded structure (ADR 0030) the same as their structured twins.
import { describe, expect, it } from 'vitest';
import {
	ENDED_WITHOUT_AN_OUTCOME,
	foldBuilds,
	type FeatureRecord,
	type FoldedBuild
} from './builds.js';
import type { Spent } from './ledger.js';
import type { Decision, LogbookEntry } from './logbook.js';
import { STOPPED_BY, STOPPED_BY_A_PERSON } from './standing.js';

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
	over: { id?: string; usd?: number; took?: number; outcome?: string; end?: Spent['end'] } = {}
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
	...(over.end === undefined ? {} : { end: over.end }),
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

// a fault, with `where` only where a test gives it, as an entry logged before it had one
const fault = (
	minute: number,
	place: string,
	why: string,
	more: Pick<Extract<Decision, { kind: 'fault' }>, 'where'> = {}
) => entry(minute, { kind: 'fault', place, why, passing: false, ...more });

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
	// the ends
	{
		name: 'a build that faulted is Failed, with the fault as its reason',
		entries: [started(0), fault(12, 'while building Ticket #3', 'the Session ran\nout of budget')],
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
		name: 'a build a person stopped is Stopped',
		entries: [started(0), entry(6, { kind: 'stopped' })],
		builds: [{ state: 'stopped', reason: STOPPED_BY_A_PERSON }]
	},
	{
		name: 'a build whose pull request a person merged while it ran is Stopped, and says so, over the Pause and the stopped Session before it',
		entries: [
			started(0, 'feedback'),
			entry(5, { kind: 'paused', why: 'the usage limit was reached' }),
			entry(6, { kind: 'stopped', by: 'merged' })
		],
		lines: [line(4, 'review', { end: 'stopped' })],
		builds: [{ state: 'stopped', reason: STOPPED_BY.merged, unended: false }]
	},
	{
		name: 'a build whose Feature a person closed while it ran is Stopped, and says so',
		entries: [started(0), entry(6, { kind: 'stopped', by: 'closed' })],
		builds: [{ state: 'stopped', reason: STOPPED_BY.closed, unended: false }]
	},
	{
		name: 'a Session whose ledger line ended stopped is Stopped',
		entries: [started(0)],
		lines: [line(4, 'build', { outcome: 'ended', end: 'stopped' })],
		builds: [{ state: 'stopped', reason: STOPPED_BY_A_PERSON }]
	},
	{
		name: "a ledger line's end is read before its outcome's words",
		entries: [started(0), opened(9)],
		lines: [line(4, 'build', { outcome: `built, once ${STOPPED_BY_A_PERSON}`, end: 'done' })],
		builds: [draft]
	},
	{
		name: 'a Feedback round Build a person stopped is Stopped',
		entries: [
			started(0, 'feedback'),
			entry(4, { kind: 'feedbackRound', end: 'stopped', answered: [], left: [] })
		],
		builds: [{ kind: 'feedbackRound', state: 'stopped', reason: STOPPED_BY_A_PERSON }]
	},
	{
		name: 'a paused build is Paused, with why',
		entries: [started(0), entry(9, { kind: 'paused', why: 'the daily limit\nwas reached' })],
		builds: [{ state: 'paused', reason: 'the daily limit was reached' }]
	},
	{
		name: 'a Feedback round that paused is Paused',
		entries: [
			started(0, 'feedback'),
			entry(4, {
				kind: 'feedbackRound',
				end: 'paused',
				why: 'the Rate limit',
				answered: [],
				left: []
			})
		],
		builds: [{ kind: 'feedbackRound', state: 'paused', reason: 'the Rate limit' }]
	},
	// the ends that compete
	{
		name: 'a fault beats a later hand-back',
		entries: [
			started(0),
			fault(3, 'in the Review', 'it broke'),
			entry(4, { kind: 'handed', to: 'human', why: 'a person has to look' })
		],
		builds: [{ state: 'failed', reason: 'it broke' }]
	},
	{
		name: "a fault beats a person's Stop",
		entries: [started(0), entry(3, { kind: 'stopped' }), fault(4, 'in the Review', 'it broke')],
		builds: [{ state: 'failed', reason: 'it broke' }]
	},
	{
		name: "a person's Stop beats a later Pause",
		entries: [
			started(0),
			entry(3, { kind: 'stopped' }),
			entry(4, { kind: 'paused', why: 'the daily limit was reached' })
		],
		builds: [{ state: 'stopped', reason: STOPPED_BY_A_PERSON }]
	},
	{
		name: 'a draft opened after a Review a person stopped in its ledger line is Draft opened, as the run goes on to open it',
		entries: [started(0), opened(9)],
		lines: [line(4, 'review', { end: 'stopped' })],
		builds: [draft]
	},
	{
		name: 'a draft opened after a `stopped` entry is Draft opened',
		entries: [started(0), entry(4, { kind: 'stopped' }), opened(9)],
		builds: [draft]
	},
	{
		name: 'a hand-back after a draft that followed a Stop is Handed back',
		entries: [
			started(0),
			entry(4, { kind: 'stopped' }),
			opened(9),
			entry(10, { kind: 'handed', to: 'human', why: 'its Review still asks for changes' })
		],
		builds: [{ state: 'handedBack', reason: 'its Review still asks for changes' }]
	},
	{
		name: 'a hand-back for its Review carries what the Review left open',
		entries: [
			started(0),
			opened(9),
			entry(10, {
				kind: 'handed',
				to: 'human',
				why: 'its Review still asks for changes',
				open: [
					{ axis: 'spec', text: 'It escapes twice.', path: 'src/marks.ts', line: 3, fix: 'agent' }
				],
				rounds: { used: 2, limit: 2 },
				head: 'abc1234',
				reviewUsd: 5.5
			})
		],
		builds: [
			{
				state: 'handedBack',
				handed: {
					open: [
						{ axis: 'spec', text: 'It escapes twice.', path: 'src/marks.ts', line: 3, fix: 'agent' }
					],
					rounds: { used: 2, limit: 2 },
					head: 'abc1234',
					reviewUsd: 5.5
				}
			}
		]
	},
	{
		name: "a person's Stop after the draft is Stopped",
		entries: [started(0), opened(4), entry(9, { kind: 'stopped' })],
		lines: [line(8, 'review', { end: 'stopped' })],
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
		name: 'the last of a draft and a Pause counts',
		entries: [started(0), opened(3), entry(5, { kind: 'paused', why: 'the limit' })],
		builds: [{ state: 'paused', reason: 'the limit' }]
	},
	// a thrown-away entry is never an end
	{
		name: 'a Ticket thrown away, then a draft opened, is Draft opened',
		entries: [
			started(0),
			entry(3, { kind: 'thrownAway', branch: 'attempt/1', why: 'its check failed' }),
			opened(9)
		],
		builds: [draft]
	},
	{
		name: 'a Feedback round thrown away inside a build leaves the draft its end',
		entries: [
			started(0),
			opened(10),
			entry(20, { kind: 'feedbackRound', end: 'thrownAway', why: 'red', answered: [], left: [] })
		],
		builds: [draft]
	},
	// what started it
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
		name: 'a Feedback round inside a build from the Go that a person stopped stops that Build',
		entries: [
			started(0),
			opened(10),
			entry(20, { kind: 'feedbackRound', end: 'stopped', answered: [], left: [] })
		],
		builds: [{ kind: 'build', state: 'stopped', reason: STOPPED_BY_A_PERSON }]
	},
	{
		name: 'a build started by a request for changes is a Feedback round Build, even when it builds Tickets',
		entries: [
			started(0, 'feedback'),
			entry(2, { kind: 'ticketStarted' }, { ticket: '5' }),
			opened(9, false)
		],
		builds: [{ kind: 'feedbackRound', state: 'draftOpened' }]
	},
	// the fixes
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
	...(['pullFix', 'conflictFix'] as const).map((kind): Row => ({
		name: `a ${kind} that pushed and left a Tripwire is Handed back, with the step that names its file`,
		entries: [
			started(0),
			opened(20),
			entry(
				60,
				kind === 'pullFix'
					? { kind, round: 1, rounds: 2, failing: [], end: 'pushed' }
					: { kind, round: 1, rounds: 2, conflicting: ['a.ts'], end: 'pushed' },
				{ session: 'fix1' }
			),
			entry(60, { kind: 'tripwire', file: 'package.json', content: 'blob-1', tripped: 'path' }),
			entry(60, {
				kind: 'handed',
				to: 'human',
				why: 'its branch trips 1 Tripwire',
				cause: 'tripwire',
				steps: [{ cause: 'tripwire', tripwires: [{ file: 'package.json', content: 'blob-1' }] }]
			})
		],
		builds: [
			draft,
			{
				kind: kind === 'pullFix' ? 'pullCheckFix' : 'conflictFix',
				state: 'handedBack',
				reason: 'its branch trips 1 Tripwire',
				cause: 'tripwire',
				handBackSteps: [
					{ cause: 'tripwire', tripwires: [{ file: 'package.json', content: 'blob-1' }] }
				],
				pullUrl: PULL
			}
		]
	})),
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
		name: 'a Pull-check fix that paused is Paused, with why',
		...pullFix('paused', 'the limit'),
		builds: [draft, { kind: 'pullCheckFix', state: 'paused', reason: 'the limit' }]
	},
	{
		name: 'a Pull-check fix that paused with no why is Paused',
		...pullFix('paused'),
		builds: [draft, { kind: 'pullCheckFix', state: 'paused', reason: null }]
	},
	{
		name: 'a Pull-check fix whose push a person beat is Handed back, a person having pushed first',
		...pullFix('diverged', 'a person pushed to the branch first; the fix is kept on x'),
		builds: [draft, { kind: 'pullCheckFix', state: 'handedBack', reason: 'a person pushed first' }]
	},
	{
		name: 'a Pull-check fix a person stopped is Stopped',
		...pullFix('stopped'),
		builds: [draft, { kind: 'pullCheckFix', state: 'stopped', reason: STOPPED_BY_A_PERSON }]
	},
	{
		name: 'a Conflict fix a person stopped is Stopped, and what it threw away and its Stop leave the build before it alone',
		entries: [
			started(0),
			opened(20),
			entry(
				41,
				{ kind: 'thrownAway', branch: 'factory/1-attempt', why: STOPPED_BY_A_PERSON },
				{ session: 'merge1' }
			),
			entry(41, { kind: 'stopped' }),
			entry(
				42,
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
		name: 'a fix whose push a person beat hands back only the fix, not the build before it',
		entries: [
			started(0),
			opened(20),
			entry(59, { kind: 'thrownAway', branch: 'x', why: 'a person pushed first' }),
			entry(59, { kind: 'handed', to: 'human', why: 'a person pushed first' }),
			entry(
				60,
				{ kind: 'pullFix', round: 1, rounds: 2, failing: [], end: 'diverged' },
				{ session: 'fix1' }
			)
		],
		lines: [line(60, 'pullChecks', { id: 'fix1', took: 5 })],
		builds: [draft, { kind: 'pullCheckFix', state: 'handedBack', reason: 'a person pushed first' }]
	},
	{
		name: 'a fix round that faulted in its Session is a Failed Build of its own, found from where the fault was',
		entries: [
			started(0),
			opened(20),
			fault(70, 'in Conflict fix 1', 'git push was refused', {
				where: { kind: 'conflictFix', round: 1 }
			})
		],
		builds: [draft, { kind: 'conflictFix', state: 'failed', reason: 'git push was refused' }]
	},
	{
		name: "the fault a fix's push ended on is part of that fix, not a Build of its own",
		entries: [
			...pullFix('faulted', 'git push was refused').entries,
			entry(
				60,
				{
					kind: 'fault',
					place: 'in Pull-check fix 1',
					where: { kind: 'pullFix', round: 1 },
					why: 'git push was refused',
					passing: true
				},
				{ session: 'fix1' }
			)
		],
		lines: pullFix('faulted').lines,
		builds: [draft, { kind: 'pullCheckFix', state: 'failed', reason: 'git push was refused' }]
	},
	{
		name: "a fault's where is read before its sentence: one that is not a fix's is the build's",
		entries: [started(0), fault(5, 'in Conflict fix 1', 'it broke', { where: { kind: 'review' } })],
		builds: [{ kind: 'build', state: 'failed', reason: 'it broke' }]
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
	// a Build that never ended
	{
		name: 'a build with no end and no live process is Failed, the run that took it having ended without an outcome',
		entries: [started(0)],
		lines: [line(7, 'build')],
		builds: [
			{
				state: 'failed',
				reason: ENDED_WITHOUT_AN_OUTCOME,
				durationMs: 7 * 60_000,
				endedAt: t(7),
				// a lost run, not a fault it recorded: the Tracker says whether the Feature is Stranded
				unended: true
			}
		]
	},
	{
		name: 'a build a fault ended has an end of its own, which is no lost run',
		entries: [started(0), fault(5, 'in the check', 'boom')],
		builds: [{ state: 'failed', reason: 'boom', endedAt: t(5), unended: false }]
	},
	{
		name: 'a build with no end that a later run took in as Stranded is Handed back, with why',
		entries: [
			started(0),
			entry(90, {
				kind: 'stranded',
				started: t(0),
				why: 'the run that took it\nstopped at Ticket #3',
				pushed: false
			})
		],
		lines: [line(7, 'build')],
		builds: [
			{
				state: 'handedBack',
				reason: 'the run that took it stopped at Ticket #3',
				durationMs: 7 * 60_000
			}
		]
	},
	{
		name: 'a build with no end that a live process holds is Building, with no duration',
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
	// whose ledger lines
	{
		name: "a ledger line no entry names belongs to the Build whose time it falls in, from its start up to the next Build's",
		entries: [
			started(0),
			opened(30),
			started(40, 'feedback'),
			opened(50, false),
			started(60, 'feedback')
		],
		lines: [
			line(10, 'build', { usd: 1 }),
			// written as the Feedback round began, and named by no entry: the round's
			line(40, 'review', { usd: 2 }),
			line(45, 'feedback', { usd: 4 }),
			line(70, 'feedback', { usd: 8 })
		],
		builds: [
			{ kind: 'build', costUsd: 1, durationMs: 30 * 60_000 },
			{ kind: 'feedbackRound', costUsd: 6, state: 'draftOpened' },
			{
				kind: 'feedbackRound',
				costUsd: 8,
				state: 'failed',
				reason: ENDED_WITHOUT_AN_OUTCOME,
				durationMs: 10 * 60_000
			}
		]
	},
	{
		name: 'a ledger line belongs to the Build whose entries name its Session, even one that ends just as the next Build starts',
		entries: [
			started(0),
			entry(39, { kind: 'ticketBuilt', commit: 'abc' }, { ticket: '3', session: 'late' }),
			opened(39),
			started(40, 'feedback'),
			opened(50, false)
		],
		lines: [line(40, 'build', { id: 'late', usd: 2 }), line(45, 'feedback', { usd: 4 })],
		builds: [
			{ kind: 'build', costUsd: 2, durationMs: 40 * 60_000 },
			{ kind: 'feedbackRound', costUsd: 4 }
		]
	},
	{
		name: "a fix that resumed the build's Session has the fix's ledger lines, and the build its own",
		entries: [
			started(0),
			entry(10, { kind: 'ticketBuilt', commit: 'abc' }, { ticket: '3', session: 's1' }),
			opened(20),
			entry(
				60,
				{ kind: 'pullFix', round: 1, rounds: 2, failing: [], end: 'pushed' },
				{ session: 's1' }
			)
		],
		lines: [
			line(10, 'build', { id: 's1', usd: 1 }),
			line(60, 'pullChecks', { id: 's1', usd: 4, took: 5 })
		],
		builds: [
			{ kind: 'build', costUsd: 1 },
			{ kind: 'pullCheckFix', costUsd: 4, startedAt: t(55) }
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

describe('the Session a Build ended in', () => {
	const red = (minute: number, session: string) =>
		entry(
			minute,
			{ kind: 'checkRed', report: 'src/x.ts: red', round: 1, rounds: 3 },
			{ ticket: '2', session }
		);
	const faultIn = (minute: number, session?: string) =>
		entry(
			minute,
			{ kind: 'fault', place: 'in a fix round', why: 'the check stayed red', passing: false },
			session === undefined ? {} : { session }
		);
	const fold = (entries: readonly LogbookEntry[], lines: readonly Spent[] = []) =>
		foldBuilds({ entries, lines, alive: null });

	it('is the last Session the Build’s entries name up to the entry that ended it, with the kind of work the ledger records it as', () => {
		const ended = faultIn(9, 'fix1');
		const [build] = fold(
			[started(0), red(4, 's-a'), ended],
			[line(4, 'build', { id: 's-a' }), line(8, 'fix', { id: 'fix1' })]
		);
		expect(build?.state).toBe('failed');
		expect(build?.endEntry).toBe(ended);
		expect(build?.endSession).toEqual({ id: 'fix1', step: 'fix' });
	});

	it('is the last Session named before it when the entry that ended it names none, as a fault outside any Session', () => {
		const ended = faultIn(9);
		const [build] = fold(
			[started(0), red(4, 's-a'), red(6, 's-b'), ended],
			[line(4, 'build', { id: 's-a' }), line(6, 'fix', { id: 's-b' })]
		);
		expect(build?.endEntry).toBe(ended);
		expect(build?.endSession).toEqual({ id: 's-b', step: 'fix' });
	});

	it('leaves the kind of work out where the ledger has no line for the Session', () => {
		const ended = entry(
			5,
			{ kind: 'handed', to: 'needsInfo', why: 'the Preflight asked 2 questions' },
			{ session: 'pre1' }
		);
		const [build] = fold([started(0), ended]);
		expect(build?.state).toBe('handedBack');
		expect(build?.endSession).toEqual({ id: 'pre1' });
	});

	it('goes by each Build’s own entries, never a neighbour’s', () => {
		const builds = fold([
			started(0),
			red(2, 's-a'),
			faultIn(3),
			started(10),
			red(12, 's-b'),
			faultIn(13)
		]);
		expect(builds.map((b) => b.endSession?.id)).toEqual(['s-a', 's-b']);
	});

	it('is none for a Build that did not Fail or get Handed back, and one whose entries name no Session', () => {
		const builds = [
			// a draft opened
			fold([started(0), red(2, 's-a'), opened(5)]),
			// a person's Stop
			fold([started(0), red(2, 's-a'), entry(4, { kind: 'stopped' })]),
			// a fault that names no Session, in a Build whose entries name none
			fold([started(0), faultIn(4)]),
			// nothing ended it and its entries name no Session
			fold([started(0)])
		];
		for (const [build] of builds) {
			expect(build?.endSession).toBeUndefined();
			expect(build?.endEntry).toBeUndefined();
		}
		expect(builds[3]?.[0]?.unended).toBe(true);
	});

	it('is the last Session the entries name for a Failed Build no entry ended, its run lost, with no end entry', () => {
		const [build] = fold(
			[started(0), red(2, 's-a'), red(4, 's-b')],
			[line(2, 'build', { id: 's-a' }), line(4, 'fix', { id: 's-b' })]
		);
		expect(build?.state).toBe('failed');
		expect(build?.unended).toBe(true);
		expect(build?.endSession).toEqual({ id: 's-b', step: 'fix' });
		expect(build).not.toHaveProperty('endEntry');
	});

	it('is none for the Build a live process holds', () => {
		const [build] = foldBuilds({
			entries: [started(0), red(2, 's-a')],
			lines: [],
			alive: { kind: 'build', startedAt: t(0) }
		});
		expect(build?.state).toBe('building');
		expect(build?.endSession).toBeUndefined();
	});

	it('is the entry that stranded a Build a later run took in', () => {
		const stranded = entry(
			30,
			{ kind: 'stranded', started: t(0), why: 'it ended without an outcome', pushed: false },
			{ session: 'lost1' }
		);
		const [build] = fold([started(0), red(2, 's-a'), stranded]);
		expect(build?.state).toBe('handedBack');
		expect(build?.endEntry).toBe(stranded);
		expect(build?.endSession?.id).toBe('lost1');
	});
});

// A Logbook and ledger written before the writers recorded structure (words only), and its structured twin: both read the same, as `builds` says.
interface Twin {
	readonly name: string;
	readonly old: Pick<Row, 'entries' | 'lines'>;
	readonly now: Pick<Row, 'entries' | 'lines'>;
	readonly builds: readonly Partial<FoldedBuild>[];
}

const twins: readonly Twin[] = [
	{
		name: 'a Ticket thrown away because a person stopped it reads as a `stopped` entry',
		old: {
			entries: [
				started(0),
				entry(6, { kind: 'thrownAway', branch: null, why: STOPPED_BY_A_PERSON }, { ticket: '3' })
			]
		},
		now: { entries: [started(0), entry(6, { kind: 'stopped' })] },
		builds: [{ state: 'stopped', reason: STOPPED_BY_A_PERSON }]
	},
	{
		name: 'a Session whose outcome says a person stopped it reads as one that ended `stopped`',
		old: { entries: [started(0)], lines: [line(4, 'build', { outcome: STOPPED_BY_A_PERSON })] },
		now: {
			entries: [started(0)],
			lines: [line(4, 'build', { outcome: 'ended', end: 'stopped' })]
		},
		builds: [{ state: 'stopped', reason: STOPPED_BY_A_PERSON }]
	},
	{
		name: "a fix's fault found from its sentence reads as one found from its where",
		old: {
			entries: [started(0), opened(20), fault(70, 'in Conflict fix 1', 'git push was refused')]
		},
		now: {
			entries: [
				started(0),
				opened(20),
				fault(70, 'in Conflict fix 1', 'git push was refused', {
					where: { kind: 'conflictFix', round: 1 }
				})
			]
		},
		builds: [draft, { kind: 'conflictFix', state: 'failed', reason: 'git push was refused' }]
	},
	{
		name: 'a fault in a Pull-check fix not yet counted reads as one whose where says so',
		old: { entries: [started(0), opened(20), fault(70, 'in a Pull-check fix', 'no checks')] },
		now: {
			entries: [
				started(0),
				opened(20),
				fault(70, 'in a Pull-check fix', 'no checks', { where: { kind: 'pullFix', round: null } })
			]
		},
		builds: [draft, { kind: 'pullCheckFix', state: 'failed', reason: 'no checks' }]
	},
	{
		name: 'a fault in a build reads the same with or without its where',
		old: { entries: [started(0), fault(5, 'in the Review', 'it broke')] },
		now: {
			entries: [started(0), fault(5, 'in the Review', 'it broke', { where: { kind: 'review' } })]
		},
		builds: [{ kind: 'build', state: 'failed', reason: 'it broke' }]
	}
];

// what a Build says of itself, without the entries and lines it holds, which differ between twins
const said = (builds: readonly FoldedBuild[]) =>
	builds.map(({ kind, state, reason, startedAt, durationMs, costUsd }) => ({
		kind,
		state,
		reason,
		startedAt,
		durationMs,
		costUsd
	}));

describe('the fold of a Logbook and ledger written before the structure', () => {
	it.each(twins)('$name', ({ old, now, builds }) => {
		const fold = (r: Pick<Row, 'entries' | 'lines'>) =>
			foldBuilds({ entries: r.entries, lines: r.lines ?? [], alive: null });
		expect(fold(old)).toMatchObject(builds);
		expect(said(fold(old))).toEqual(said(fold(now)));
	});
});
