// --once, --watch and --dry-run over the in-memory Tracker, with the build loop scripted.
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { withoutTermLinks } from './footer.js';
import { fileLoginPauses, poolPauses, type LoginPause } from './login-pause.js';
import { DAILY_LIMIT, pauseWords } from './limit.js';
import {
	conflictsHandedOver,
	featureMarker,
	featureOfBody,
	handedOver,
	markConflictsHandedOver,
	markHandedOver,
	type ConflictFixOutcome,
	type ConflictingDraft,
	type FeatureOutcome,
	type PullFixOutcome,
	type RedDraft
} from './build.js';
import type { ConflictState, OpenPull, Pull, PullChecks } from './code-host.js';
import type { ExploreEnd } from './explore.js';
import { FakeCodeHost } from './fakes/code-host.js';
import { memoryLogbook } from './fakes/logbook.js';
import { FakeTestMerges } from './fakes/test-merges.js';
import { FakeTracker, type NewItem } from './fakes/tracker.js';
import type { Cause } from './cause.js';
import { BuildFault, SetupFailure } from './fault.js';
import { handedDraftOf } from './handed-draft.js';
import { FOOTER } from './fakes/footer.js';
import { fileLogbook, noteFor, type Decision, type Logbook, type Place } from './logbook.js';
import { mergesPass, type MergesPass } from './merges.js';
import { pausedNote, RETRY_NOTE } from './next-step.js';
import type { Waiting } from './plan.js';
import {
	buildNamed,
	cannotClaim,
	conflictsPass,
	dryRun,
	featureExit,
	fixNamed,
	BACKOFF_MS,
	PAUSE_MS,
	publishPass,
	pullChecksPass,
	revisitExit,
	queue,
	slotSay,
	takeInStranded,
	wakeSource,
	type PortEnv,
	type QueueDeps
} from './queue.js';
import { publishMark, type PublishMark } from './publish.js';
import { RateLimit } from './rate-limit.js';
import { DEFAULT_SIGNAL_NAMES, type Signal } from './signals.js';
import type { Doing, Happened, Queued, WaitingOnYou } from './status.js';
import { statusNoteText, untilText, waitingOfNote } from './status-note.js';
import { noteStepsOf } from './step-ticks.js';
import { STATUS_MARKER } from './tracker.js';
import { branchFor, GitFailure } from './worktree.js';

// `app`: Nightjar acts through a Nightjar App's bot for ann (docs/adr/0051)
function world(o: { readonly app?: true } = {}) {
	const tracker =
		o.app === true ? new FakeTracker('nightjar-ann[bot]').actFor('ann') : new FakeTracker('ann');
	tracker.add({ id: '4', title: 'Later', assignees: ['ann'], signals: ['go'], children: ['5'] });
	tracker.add({ id: '2', title: 'Older', assignees: ['ann'], signals: ['go'], children: ['3'] });
	tracker.add({ id: '6', title: 'Not mine', assignees: ['bob'], signals: ['go'], children: ['7'] });
	tracker.add({ id: '8', title: 'No Go', assignees: ['ann'], children: ['9'] });
	for (const id of ['3', '5', '7', '9']) tracker.add({ id, title: `Ticket ${id}` });
	const built: string[] = [];
	const lines: string[] = [];
	const doing: Doing[] = [];
	const happened: Happened[] = [];
	const moved: string[] = [];
	const refreshes: { queue: Queued[]; waitingOnYou: WaitingOnYou }[] = [];
	// refreshes and builds in the order they happened
	const trail: string[] = [];
	const sleeps: number[] = [];
	const stop = new AbortController();
	let outcome = (id: string): Promise<FeatureOutcome> => {
		built.push(id);
		trail.push(`build ${id}`);
		// as the build loop does, the Go comes off the Feature it takes
		return tracker.removeSignal(id, 'go').then(() => ({ kind: 'nothing', waiting: [] }));
	};
	const deps: QueueDeps = {
		tracker,
		person: 'ann',
		build: ({ id }) => outcome(id),
		status: {
			codeMoved: (commit) => moved.push(commit),
			doing: (d) => doing.push(d),
			finished: () => undefined,
			happened: (h) => happened.push(h),
			refreshed: (queue, waitingOnYou) => {
				refreshes.push({ queue, waitingOnYou });
				trail.push(`refresh ${queue.map((q) => q.id).join(',')}`);
			}
		},
		now: () => new Date(2026, 9, 30, 9),
		say: (line) => lines.push(line),
		sleep: (ms) => {
			sleeps.push(ms);
			if (sleeps.length >= 2) stop.abort();
			return Promise.resolve();
		},
		signal: stop.signal
	};
	const buildWaiting = (left: Waiting[]) => {
		outcome = (id) => {
			built.push(id);
			trail.push(`build ${id}`);
			return tracker.removeSignal(id, 'go').then(() => ({ kind: 'nothing', waiting: left }));
		};
	};
	const failWith = (fault: Error) => {
		outcome = async (id) => {
			built.push(id);
			await tracker.addSignal(id, 'working');
			await tracker.removeSignal(id, 'go');
			throw fault;
		};
	};
	return {
		tracker,
		deps,
		built,
		lines,
		doing,
		happened,
		sleeps,
		stop,
		failWith,
		refreshes,
		moved,
		trail,
		buildWaiting
	};
}

describe('queue --once', () => {
	it('builds the oldest Feature assigned to the person with the Go, then exits', async () => {
		const w = world();
		expect(await queue(w.deps, true)).toBe(0);
		expect(w.built).toEqual(['2']);
	});

	it('says so and exits when no Feature with the Go is assigned to the person', async () => {
		const w = world();
		await w.tracker.removeSignal('2', 'go');
		await w.tracker.removeSignal('4', 'go');
		expect(await queue(w.deps, true)).toBe(0);
		expect(w.built).toEqual([]);
		expect(w.lines).toContain('no Feature with the Go is assigned to ann');
	});

	// a paused build puts the Go back before it pushes; a push that then fails must not leave it on
	it('takes the Go off a Feature it hands back, so the next pass does not build it again', async () => {
		const w = world();
		const pausedThenRejected: QueueDeps['build'] = async ({ id }) => {
			await w.tracker.addSignal(id, 'working');
			await w.tracker.removeSignal(id, 'go');
			await w.tracker.addSignal(id, 'go');
			throw new Error('git could not push factory/2-older: ! [rejected]');
		};
		expect(await queue({ ...w.deps, build: pausedThenRejected }, true)).toBe(1);
		expect(w.tracker.signalsOf('2')).toEqual(['needsInfo']);
	});

	it('hands the Feature back when its build fails on a fault', async () => {
		const w = world();
		w.failWith(new Error('the network went away'));
		expect(await queue(w.deps, true)).toBe(1);
		expect(w.tracker.signalsOf('2')).toEqual(['needsInfo']);
		expect(w.tracker.said('2')[0]).toMatch(/^\*\*Restart this when the network is back\*\*\n/);
		expect(w.tracker.note('2')).toContain(
			'<!-- nightjar:why Nightjar stopped on a fault: the network went away. -->'
		);
		expect(w.happened).toEqual([
			{
				kind: 'failed',
				feature: '2',
				title: 'Older',
				why: 'the network went away',
				startedAt: new Date(2026, 9, 30, 9).toISOString(),
				next: [
					'Swap the label `needs-info` for `factory-go`. Nightjar then continues where it stopped.'
				],
				cause: 'passing'
			}
		]);
		// the Status note names the same Cause as the event
		expect(w.tracker.note('2')).toContain('<!-- nightjar:cause passing -->');
	});

	it('records a machine problem for a git command that failed, such as a commit a signing agent refused', async () => {
		const w = world();
		w.failWith(new GitFailure('git commit failed: error: 1Password: agent returned an error'));
		expect(await queue(w.deps, true)).toBe(1);
		expect(w.happened).toMatchObject([{ kind: 'failed', feature: '2', cause: 'machine' }]);
		expect(w.tracker.note('2')).toContain('<!-- nightjar:cause machine -->');
	});

	it('records a machine problem for a fault while the Feature was set up, and unknown for one it cannot place', async () => {
		const run = { tickets: [], session: null, pull: null };
		const setUp = world();
		setUp.failWith(new BuildFault(new Error('EACCES'), { ...run, place: { kind: 'setup' } }));
		await queue(setUp.deps, true);
		expect(setUp.happened).toMatchObject([{ cause: 'machine' }]);
		const elsewhere = world();
		elsewhere.failWith(new BuildFault(new Error('boom'), { ...run, place: { kind: 'review' } }));
		await queue(elsewhere.deps, true);
		expect(elsewhere.happened).toMatchObject([{ cause: 'unknown' }]);
		expect(elsewhere.tracker.note('2')).toContain('<!-- nightjar:cause unknown -->');
	});

	it('says the same Next step of a fault in the comment, the Status note, the event and the terminal', async () => {
		const w = world();
		w.failWith(new Error('the disk is full'));
		const line: string[] = [];
		await queue({ ...w.deps, say: (l) => line.push(l) }, true);
		const next = [
			'Fix what that names, in the repo or on the machine that ran Nightjar.',
			'Swap the label `needs-info` for `factory-go`. Nightjar then continues where it stopped.'
		];
		const [comment = ''] = w.tracker.said('2');
		expect(comment).toContain(next.map((l, i) => `${String(i + 1)}. ${l}`).join('\n'));
		expect(waitingOfNote(w.tracker.note('2') ?? '', '')?.next).toEqual(next);
		expect(w.happened[0]).toMatchObject({ kind: 'failed', next });
		expect(line).toEqual(
			expect.arrayContaining(
				['Fix what stopped Nightjar', ...next].map((said) => `#2: ${said.replaceAll('`', '')}`)
			)
		);
	});

	it('names where in the build the fault happened, from the BuildFault the build throws', async () => {
		const w = world();
		w.failWith(
			new BuildFault(new Error('the disk is full'), {
				place: { kind: 'review' },
				tickets: [],
				session: 'session-4',
				pull: null
			})
		);
		await queue({ ...w.deps, signals: DEFAULT_SIGNAL_NAMES }, true);
		const [comment = ''] = w.tracker.said('2');
		expect(comment).toContain('Nightjar stopped in the Review: the disk is full.');
		expect(comment).not.toContain('Logbook:');
		expect(comment).not.toContain('session-4');
		expect(w.tracker.said('2')).toHaveLength(1);
	});

	it('hands back a failed setup rerun with a Next step naming the worktree and the command, and setup’s output beside the pull request', async () => {
		const w = world();
		w.failWith(
			new BuildFault(
				new SetupFailure(
					'the setup command `npm ci` could not run again\nnpm ERR! network is unreachable',
					{ command: 'npm ci', folder: '/w/app/factory/2-a' }
				),
				{
					place: { kind: 'ticket', ticket: '3' },
					tickets: [],
					session: 'session-4',
					pull: 'https://example.test/pull/9'
				}
			)
		);
		await queue({ ...w.deps, signals: DEFAULT_SIGNAL_NAMES }, true);
		const [comment = ''] = w.tracker.said('2');
		expect(w.happened).toMatchObject([{ kind: 'failed', cause: 'machine' }]);
		expect(comment).toContain(
			'1. Run `npm ci` in `/w/app/factory/2-a`, with the network up, until it ends cleanly.'
		);
		expect(comment).toContain('```\nnpm ERR! network is unreachable\n```');
	});
});

describe('a build stopped on a passing fault (docs/adr/0038)', () => {
	const START = new Date(2026, 9, 30, 9);
	const minutes = (n: number) => n * 60_000;

	// one Feature with the Go, #2, over a Logbook; each build takes it as the build loop does, writing working to the Logbook, then ends as `ends` says, in turn: on a passing fault, or well
	function retrying(logbook: Logbook = memoryLogbook()) {
		const w = world();
		void w.tracker.removeSignal('4', 'go');
		const clock = { now: START };
		const ends: ('passing' | 'built')[] = [];
		const build: QueueDeps['build'] = async ({ id }) => {
			w.built.push(id);
			const note = noteFor(logbook, id, () => clock.now);
			await w.tracker.addSignal(id, 'working');
			note({ kind: 'signal', signal: 'working', on: true, pid: 1 });
			await w.tracker.removeSignal(id, 'go');
			if (ends.shift() === 'built') {
				await w.tracker.removeSignal(id, 'working');
				note({ kind: 'signal', signal: 'working', on: false });
				return { kind: 'nothing', waiting: [] };
			}
			throw new BuildFault(
				new Error('dial tcp 4.225.11.201:443: connect: network is unreachable'),
				{
					place: { kind: 'review' },
					tickets: [],
					session: 'session-4',
					pull: null,
					commit: 'd7c8d4c9f0a1'
				}
			);
		};
		const deps = (): QueueDeps => ({
			...w.deps,
			logbook,
			build,
			now: () => clock.now,
			signals: DEFAULT_SIGNAL_NAMES
		});
		// one --once run, `after` minutes after the start
		const runAt = async (after: number, end: 'passing' | 'built' = 'passing') => {
			clock.now = new Date(START.getTime() + minutes(after));
			ends.push(end);
			return queue(deps(), true);
		};
		const retries = () => (logbook.read('2') ?? []).filter((e) => e.kind === 'retry');
		return { w, clock, deps, runAt, retries, logbook };
	}

	it('puts the Go back on with no needs info and no comment, and its Status note says Paused until the next try, why, and that Nightjar goes on by itself', async () => {
		const r = retrying();
		await r.runAt(0);
		const until = new Date(START.getTime() + minutes(5)).toISOString();
		expect(r.w.tracker.signalsOf('2')).toEqual(['go']);
		const note = r.w.tracker.note('2') ?? '';
		const headline = `**Paused until ${untilText(until)}:** Nightjar stopped on a passing fault in the Review (try 1 of 3): dial tcp 4.225.11.201:443: connect: network is unreachable. ${RETRY_NOTE}`;
		expect(note.split('\n')[1]).toBe(headline);
		expect(note).toContain('<!-- nightjar:cause passing -->');
		expect(r.w.tracker.said('2')).toEqual([]);
		// nothing was handed back, so Your move has nothing new
		expect(r.w.happened).toEqual([]);
		expect(r.retries()).toMatchObject([{ attempt: 1, of: 3, until }]);
	});

	it('does not take the Feature again before its next try, and takes it once that time has passed', async () => {
		const r = retrying();
		await r.runAt(0);
		await r.runAt(4);
		expect(r.w.built).toEqual(['2']);
		expect(r.w.lines).toContain(
			`#2 Older waits for its next try at ${new Date(START.getTime() + minutes(5)).toTimeString().slice(0, 5)}, after a passing fault`
		);
		await r.runAt(5);
		expect(r.w.built).toEqual(['2', '2']);
	});

	it('waits longer after each passing fault in a row', async () => {
		const r = retrying();
		await r.runAt(0);
		await r.runAt(5);
		expect(r.retries()).toMatchObject([
			{ attempt: 1, until: new Date(START.getTime() + minutes(5)).toISOString() },
			{ attempt: 2, until: new Date(START.getTime() + minutes(5 + 15)).toISOString() }
		]);
		expect(r.w.tracker.note('2')).toContain('(try 2 of 3)');
		// the second try posts no comment either
		expect(r.w.tracker.said('2')).toEqual([]);
		await r.runAt(19);
		expect(r.w.built).toEqual(['2', '2']);
	});

	it('hands the Feature back with needs info, the Cause passing fault and one comment on the third in a row, saying the tries ran out', async () => {
		const r = retrying();
		await r.runAt(0);
		await r.runAt(5);
		await r.runAt(20);
		expect(r.w.tracker.signalsOf('2')).toEqual(['needsInfo']);
		expect(r.retries()).toHaveLength(2);
		expect(r.w.happened).toMatchObject([{ kind: 'failed', feature: '2', cause: 'passing' }]);
		const note = r.w.tracker.note('2') ?? '';
		expect(waitingOfNote(note, '')?.why).toMatch(/^Nightjar stopped on a fault/);
		expect(note).toContain('<!-- nightjar:cause passing -->');
		const comments = r.w.tracker.said('2');
		expect(comments).toHaveLength(1);
		expect(comments[0]).toContain('**Restart this when the network is back**');
		expect(comments[0]).toContain(
			'3 tries in a row failed. Nothing is wrong with the Feature, and the work so far is saved.'
		);
	});

	it('names the commit the build ended on in the Paused note of a try, and in the Waiting on you note once the tries ran out', async () => {
		const r = retrying();
		const written = '\n\nWritten for `d7c8d4c`. ';
		await r.runAt(0);
		expect(r.w.tracker.note('2')).toMatch(/\n\*\*Paused(?: until [^*\n]+)?:\*\* /);
		expect(r.w.tracker.note('2')).toContain(written);
		await r.runAt(5);
		await r.runAt(20);
		expect(r.w.tracker.note('2')).toContain('**Waiting on you:**');
		expect(r.w.tracker.note('2')).toContain(written);
	});

	it('starts the count again after a build that ends any other way', async () => {
		const r = retrying();
		await r.runAt(0);
		await r.runAt(5, 'built');
		await r.w.tracker.addSignal('2', 'go');
		await r.runAt(6);
		expect(r.w.tracker.signalsOf('2')).toEqual(['go']);
		expect(r.retries().map((e) => e.attempt)).toEqual([1, 1]);
		expect(r.w.tracker.note('2')).toContain('(try 1 of 3)');
	});

	it('keeps the count and the time of the next try for a restarted run on the same machine', async () => {
		const root = mkdtempSync(join(tmpdir(), 'nightjar-retry-'));
		try {
			const first = retrying(fileLogbook(root));
			await first.runAt(0);
			// a new run, with a Logbook read afresh from the same folder
			const again = retrying(fileLogbook(root));
			await again.runAt(4);
			expect(again.w.built).toEqual([]);
			await again.runAt(5);
			expect(again.w.built).toEqual(['2']);
			expect(again.retries().map((e) => e.attempt)).toEqual([1, 2]);
		} finally {
			rmSync(root, { recursive: true, force: true });
		}
	});

	it('hands a passing fault back at once when the run keeps no Logbook', async () => {
		const w = world();
		w.failWith(new Error('the network went away'));
		await queue(w.deps, true);
		expect(w.tracker.signalsOf('2')).toEqual(['needsInfo']);
	});
});

describe('a Feature with the Go that is still owed its Signal (docs/adr/0024)', () => {
	// Feature #2, the oldest with the Go, which a run let go of owing `signal`; the Tracker refuses to put the Go on it (`+go`) or take it off (`-go`) while `gate.refuses`
	function owing(signal: 'human' | 'go', refuse: '+go' | '-go') {
		const w = world();
		const logbook = memoryLogbook();
		noteFor(logbook, '2', w.deps.now)({ kind: 'owed', what: 'signal', why: 'HTTP 502', signal });
		const gate = { refuses: true };
		const { addSignal, removeSignal } = w.tracker;
		const made = (id: string, write: string, make: () => Promise<void>) =>
			gate.refuses && id === '2' && write === refuse
				? Promise.reject(new Error('HTTP 502'))
				: make();
		w.tracker.addSignal = (id, s) => made(id, `+${s}`, () => addSignal(id, s));
		w.tracker.removeSignal = (id, s) => made(id, `-${s}`, () => removeSignal(id, s));
		return { ...w, gate, deps: { ...w.deps, logbook } };
	}

	it('is not built while the Go that needs a person takes off stays on: it keeps its place, and the next Feature is taken', async () => {
		const w = owing('human', '-go');
		await w.tracker.addSignal('2', 'working');
		expect(await queue(w.deps, true)).toBe(0);
		expect(w.built).toEqual(['4']);
		expect(w.trail[0]).toBe('refresh 2');
		expect(w.tracker.signalsOf('2')).toEqual(['go', 'working', 'human']);

		// once the Tracker takes the Go off, no later tick builds it
		w.gate.refuses = false;
		expect(await queue(w.deps, true)).toBe(0);
		expect(w.built).toEqual(['4']);
		expect(w.tracker.signalsOf('2')).toEqual(['human']);
	});

	it('is built while it is owed the Go, which hands it to no person', async () => {
		const w = owing('go', '+go');
		expect(await queue(w.deps, true)).toBe(0);
		expect(w.built).toEqual(['2']);
	});
});

describe("the Queue's Standing mirrored to the Tracker's own status, with issueStatus on (docs/adr/0043)", () => {
	const queued = (w: ReturnType<typeof world>) =>
		w.tracker.mirrored.map((m) => `${m.id} ${m.standing}`);

	it('writes queue to each Feature it lists in the Queue under --once, the one it builds too', async () => {
		const w = world();
		expect(await queue({ ...w.deps, issueStatus: true }, true)).toBe(0);
		expect(w.built).toEqual(['2']);
		expect(queued(w).toSorted()).toEqual(['2 queue', '4 queue']);
	});

	it('writes it before the build claims the Feature', async () => {
		const w = world();
		const seen: string[] = [];
		await queue(
			{
				...w.deps,
				issueStatus: true,
				build: (feature, say, portEnv) => {
					seen.push(...queued(w));
					return w.deps.build(feature, say, portEnv);
				}
			},
			true
		);
		expect(seen.toSorted()).toEqual(['2 queue', '4 queue']);
	});

	it('writes it once for each run, not once for each poll, under --watch', async () => {
		const w = world();
		await queue({ ...w.deps, issueStatus: true }, false);
		// '4' was listed by the first poll and by the second, '2' by the first alone
		expect(w.built).toEqual(['2', '4']);
		expect(queued(w).toSorted()).toEqual(['2 queue', '4 queue']);
	});

	it('writes it to a Feature given the Go during the run, when it first lists it', async () => {
		const w = world();
		await w.tracker.removeSignal('2', 'go');
		await w.tracker.removeSignal('4', 'go');
		const ticks: string[][] = [];
		await queue(
			{
				...w.deps,
				issueStatus: true,
				sleep: async (ms) => {
					w.sleeps.push(ms);
					ticks.push(queued(w));
					if (w.sleeps.length === 1) await w.tracker.addSignal('4', 'go');
					else w.stop.abort();
				}
			},
			false
		);
		expect(ticks).toEqual([[], ['4 queue']]);
	});

	it('writes nothing with issueStatus off', async () => {
		const w = world();
		await queue(w.deps, false);
		expect(w.tracker.mirrored).toEqual([]);
	});

	it('writes nothing on a Tracker that has no mirrorStanding, and builds as before', async () => {
		const w = world();
		const { mirrorStanding: _gone, ...older } = w.tracker;
		await queue({ ...w.deps, tracker: older, issueStatus: true }, true);
		expect(w.built).toEqual(['2']);
		expect(w.tracker.mirrored).toEqual([]);
	});

	it('says a refused write and records it, and the run builds as it would have', async () => {
		const w = world();
		const logbook = memoryLogbook();
		w.tracker.mirrorStanding = () => Promise.reject(new Error('Not Found'));
		expect(await queue({ ...w.deps, issueStatus: true, logbook }, false)).toBe(130);
		expect(w.built).toEqual(['2', '4']);
		expect(w.lines).toContain('#2: could not write its status, Queue, to the Tracker: Not Found');
		expect(logbook.all().filter((e) => e.kind === 'mirrorFailed')).toMatchObject([
			{ feature: '2', standing: 'queue', why: 'Not Found' },
			{ feature: '4', standing: 'queue', why: 'Not Found' }
		]);
	});
});

describe('queue --watch', () => {
	it('builds each Feature in turn, then waits and looks again until stopped', async () => {
		const w = world();
		expect(await queue(w.deps, false)).toBe(130);
		expect(w.built).toEqual(['2', '4']);
		expect(w.sleeps).toEqual([120_000, 120_000]);
		expect(w.doing.at(-1)).toEqual({
			kind: 'idle',
			nextPollAt: new Date(2026, 9, 30, 9, 2).toISOString()
		});
	});

	it('waits the poll interval the person set', async () => {
		const w = world();
		await queue({ ...w.deps, pollMs: 45_000 }, false);
		expect(w.sleeps).toEqual([45_000, 45_000]);
	});

	describe('a wake from the page', () => {
		it('ends the idle wait, and several wakes cause one poll', async () => {
			const w = world();
			const wake = wakeSource();
			await queue(
				{
					...w.deps,
					wake,
					// a sleep that ends only on its signal: the first is woken twice, the second stops the run
					sleep: (ms, signal) => {
						w.sleeps.push(ms);
						return new Promise<void>((done) => {
							signal?.addEventListener('abort', () => done());
							if (w.sleeps.length === 1) {
								wake.fire();
								wake.fire();
							} else w.stop.abort();
						});
					}
				},
				false
			);
			expect(w.sleeps).toEqual([120_000, 120_000]);
		});

		it('polls at once on a wake taken between polls, after that poll read the Tracker, and only once', async () => {
			const w = world();
			await w.tracker.removeSignal('2', 'go');
			await w.tracker.removeSignal('4', 'go');
			const wake = wakeSource();
			let looks = 0;
			await queue(
				{
					...w.deps,
					wake,
					// the Go given on the page while the run checks for newer code, after its poll found no work: the wake comes with no sleep to end
					newer: async () => {
						looks += 1;
						if (looks === 1) {
							await w.tracker.addSignal('4', 'go');
							wake.fire();
							wake.fire();
						}
						return null;
					},
					sleep: (ms) => {
						w.sleeps.push(ms);
						w.trail.push('sleep');
						if (w.sleeps.length >= 2) w.stop.abort();
						return Promise.resolve();
					}
				},
				false
			);
			// the Feature is built before any sleep, and the next idle wait sleeps its full length
			expect(w.trail.filter((t) => !t.startsWith('refresh'))).toEqual([
				'build 4',
				'sleep',
				'sleep'
			]);
			expect(w.sleeps).toEqual([120_000, 120_000]);
		});

		it.each(['the daily limit was reached', 'the plan usage limit was reached'])(
			'leaves a pause at its full length: %s',
			async (why) => {
				const w = world();
				const wake = wakeSource();
				// whether a wake fired during each sleep ended it
				const cut: boolean[] = [];
				await queue(
					{
						...w.deps,
						wake,
						build: async ({ id }) => {
							w.built.push(id);
							await w.tracker.removeSignal(id, 'go');
							await w.tracker.addSignal(id, 'go');
							return {
								kind: 'pull',
								pull: { id: 1, url: 'https://example.test/pull/1' },
								built: [],
								waiting: [],
								pause: { why }
							};
						},
						sleep: (ms, signal) => {
							w.sleeps.push(ms);
							wake.fire();
							cut.push(signal?.aborted === true);
							if (w.sleeps.length >= 2) w.stop.abort();
							return Promise.resolve();
						}
					},
					false
				);
				expect(w.sleeps).toEqual([30 * 60_000, 30 * 60_000]);
				expect(cut).toEqual([false, false]);
			}
		);
	});

	// a paused build that had commits to push ends as a pull request, with the pause beside it
	describe('when a build that opened a pull request paused', () => {
		const pausedPull = (w: ReturnType<typeof world>): QueueDeps => ({
			...w.deps,
			build: async ({ id }) => {
				w.built.push(id);
				// a run that never waits would build for ever
				if (w.built.length >= 5) w.stop.abort();
				await w.tracker.removeSignal(id, 'go');
				await w.tracker.addSignal(id, 'go');
				return {
					kind: 'pull',
					pull: { id: 1, url: 'https://example.test/pull/1' },
					built: [],
					waiting: [],
					pause: { why: 'the plan usage limit was reached' }
				};
			}
		});

		it('waits out the pause before it builds again', async () => {
			const w = world();
			await queue(pausedPull(w), false);
			expect(w.sleeps).toEqual([30 * 60_000, 30 * 60_000]);
			expect(w.doing[0]).toMatchObject({
				kind: 'paused',
				why: 'the plan usage limit was reached'
			});
			expect(w.built).toEqual(['2', '2']);
		});

		it("posts no comment on a Tracker that keeps a Status note, which the build's note says it on", async () => {
			const w = world();
			await queue(pausedPull(w), false);
			expect(w.tracker.said('2')).toEqual([]);
		});

		it('tells a Tracker without a Status note once why it paused, so a person can see it', async () => {
			const w = world();
			const { statusNote: _gone, ...older } = w.tracker;
			await queue({ ...pausedPull(w), tracker: older }, false);
			const said = w.tracker.said('2').filter((c) => c.startsWith('Nightjar paused'));
			expect(said).toHaveLength(1);
			expect(said[0]).toContain('the plan usage limit was reached');
		});
	});
});

describe('queue --watch with Explorations', () => {
	const issue = (id: string, more: Partial<NewItem> = {}): NewItem => ({
		id,
		title: `Issue ${id}`,
		assignees: ['ann'],
		signals: ['explore'],
		...more
	});

	// an Exploration that takes the explore Signal off, as a write-up does; `explored` is the ids it was asked for
	function exploring(w: ReturnType<typeof world>, end: () => ExploreEnd = () => ({ code: 0 })) {
		const explored: string[] = [];
		w.deps = {
			...w.deps,
			explore: async (id) => {
				explored.push(id);
				w.trail.push(`explore ${id}`);
				const got = end();
				if (got.code === 0) await w.tracker.removeSignal(id, 'explore');
				return got;
			}
		};
		return explored;
	}

	const order = (w: ReturnType<typeof world>) =>
		w.trail.filter((t) => t.startsWith('explore ') || t.startsWith('build '));

	it('explores a waiting issue before it builds a Feature with the Go, the oldest first', async () => {
		const w = world();
		w.tracker.add(issue('10', { at: '2026-10-30T09:00:00.000Z' }));
		w.tracker.add(issue('11', { at: '2026-10-30T08:00:00.000Z' }));
		const explored = exploring(w);
		expect(await queue(w.deps, false)).toBe(130);
		expect(explored).toEqual(['11', '10']);
		expect(order(w)).toEqual(['explore 11', 'explore 10', 'build 2', 'build 4']);
	});

	it('keeps the Features it did not build in the Queue while it explores', async () => {
		const w = world();
		w.tracker.add(issue('10'));
		exploring(w);
		await queue(w.deps, false);
		const first = w.trail.findIndex((t) => t.startsWith('refresh'));
		expect(w.trail[first]).toBe('refresh 2,4');
		expect(w.trail.indexOf('explore 10')).toBeGreaterThan(first);
	});

	it('leaves out an issue that carries the working Signal, is assigned to someone else or is closed', async () => {
		const w = world();
		w.tracker.add(issue('10'));
		w.tracker.add(issue('12', { signals: ['explore', 'working'] }));
		w.tracker.add(issue('13', { assignees: ['bob'] }));
		w.tracker.add(issue('14', { assignees: [] }));
		w.tracker.add(issue('15', { open: false }));
		w.tracker.add(issue('16', { signals: [] }));
		const explored = exploring(w);
		await queue(w.deps, false);
		expect(explored).toEqual(['10']);
	});

	it('explores nothing under --once, which builds as it did', async () => {
		const w = world();
		w.tracker.add(issue('10'));
		const explored = exploring(w);
		expect(await queue(w.deps, true)).toBe(0);
		expect(explored).toEqual([]);
		expect(w.built).toEqual(['2']);
	});

	it('goes on with Features on a Tracker that cannot find Explorations', async () => {
		const w = world();
		w.tracker.add(issue('10'));
		const explored = exploring(w);
		const { explorations: _gone, ...older } = w.tracker;
		await queue({ ...w.deps, tracker: older }, false);
		expect(explored).toEqual([]);
		expect(w.built).toEqual(['2', '4']);
	});

	it('takes no Exploration when the run has no way to explore', async () => {
		const w = world();
		w.tracker.add(issue('10'));
		await queue(w.deps, false);
		expect(w.built).toEqual(['2', '4']);
		expect(w.tracker.signalsOf('10')).toEqual(['explore']);
	});

	it('does not take an issue again while it carries the Signal after an Exploration that gave no write-up', async () => {
		const w = world();
		w.tracker.add(issue('10'));
		const explored = exploring(w, () => ({ code: 2 }));
		await queue(w.deps, false);
		expect(explored).toEqual(['10']);
		expect(w.built).toEqual(['2', '4']);
	});

	it('explores an issue again when a person adds the Signal again', async () => {
		const w = world();
		w.tracker.add(issue('10'));
		const explored: string[] = [];
		w.deps = {
			...w.deps,
			// an Exploration that gave no answer still takes the Signal off, as its comment is its answer
			explore: async (id) => {
				explored.push(id);
				await w.tracker.removeSignal(id, 'explore');
				return { code: 1 };
			}
		};
		const sleep = w.deps.sleep;
		let slept = 0;
		w.deps = {
			...w.deps,
			sleep: async (ms, signal) => {
				slept += 1;
				if (slept === 1) await w.tracker.addSignal('10', 'explore');
				return sleep(ms, signal);
			}
		};
		await queue(w.deps, false);
		expect(explored).toEqual(['10', '10']);
	});

	it('goes on with the other work when an Exploration stops on a fault, and does not take it again', async () => {
		const w = world();
		w.tracker.add(issue('10'));
		const explored: string[] = [];
		w.deps = {
			...w.deps,
			explore: (id) => {
				explored.push(id);
				return Promise.reject(new Error('the Tracker is down'));
			}
		};
		expect(await queue(w.deps, false)).toBe(130);
		expect(explored).toEqual(['10']);
		expect(w.built).toEqual(['2', '4']);
		expect(w.lines).toContain('#10: the Exploration stopped on a fault: the Tracker is down');
	});

	it('ends --watch on an Exploration whose login failed, which no wait mends', async () => {
		const w = world();
		w.tracker.add(issue('10'));
		const explored = exploring(w, () => ({ code: 1, paused: 'the login failed', signedOut: true }));
		expect(await queue(w.deps, false)).toBe(1);
		expect(explored).toEqual(['10']);
		expect(w.built).toEqual([]);
		expect(w.lines).toContain('stopped: the login failed');
	});

	it("waits out a pause the day's limit asks, and explores the issue after it, with no comment on the issue", async () => {
		const w = world();
		w.tracker.add(issue('10'));
		const explored = exploring(w, () => ({ code: 1, paused: 'the daily limit was reached' }));
		await queue(w.deps, false);
		expect(w.sleeps).toEqual([PAUSE_MS, PAUSE_MS]);
		expect(w.doing[0]).toMatchObject({ kind: 'paused', why: 'the daily limit was reached' });
		expect(explored).toEqual(['10', '10']);
		expect(w.built).toEqual([]);
		expect(w.tracker.said('10')).toEqual([]);
	});

	it("waits until the plan's usage limit resets when an Exploration's Session met it, and explores the issue after it", async () => {
		const w = world();
		w.tracker.add(issue('10'));
		const resetsAt = Math.floor(new Date(2026, 9, 30, 9, 45).getTime() / 1000);
		const explored = exploring(w, () => ({
			code: 1,
			paused: "the plan's usage limit was reached",
			resetsAt
		}));
		await queue(w.deps, false);
		expect(w.sleeps[0]).toBe(45 * 60_000);
		expect(w.doing[0]).toMatchObject({
			kind: 'paused',
			why: "the plan's usage limit was reached"
		});
		expect(explored).toEqual(['10', '10']);
		expect(w.tracker.said('10')).toEqual([]);
	});

	it('says a read of the waiting issues that failed, and builds on', async () => {
		const w = world();
		exploring(w);
		const { explorations: _gone, ...rest } = w.tracker;
		w.deps = {
			...w.deps,
			tracker: { ...rest, explorations: () => Promise.reject(new Error('rate limited')) }
		};
		await queue(w.deps, false);
		expect(w.lines).toContain('could not read what waits to be explored: rate limited');
		expect(w.built).toEqual(['2', '4']);
	});

	it('gives the Exploration the block of ports its Slot claimed and says its lines under its own id', async () => {
		const w = world();
		w.tracker.add(issue('10'));
		const seen: (PortEnv | undefined)[] = [];
		w.deps = {
			...w.deps,
			slots: 2,
			claimPorts: () =>
				Promise.resolve({ ports: '4000-4001', env: { PORT: '4000' }, release: () => undefined }),
			explore: async (id, say, portEnv) => {
				seen.push(portEnv);
				say(`#${id}: exploring`);
				await w.tracker.removeSignal(id, 'explore');
				return { code: 0 };
			}
		};
		await queue(w.deps, false);
		expect(seen[0]).toEqual({ PORT: '4000' });
		expect(w.lines).toContain('#10: exploring');
	});
});

describe('queue --watch with newer Nightjar code', () => {
	it('says so once per version while idle, in the output and the status file', async () => {
		const w = world();
		w.deps = { ...w.deps, newer: () => Promise.resolve('0.3.0') };
		await queue(w.deps, false);
		// the sleep stops the second idle: one say for two checks
		expect(w.lines.filter((l) => l.includes('0.3.0'))).toHaveLength(1);
		expect(w.lines.find((l) => l.includes('0.3.0'))).toMatch(/newer Nightjar/);
		expect(w.happened.filter((h) => h.kind === 'stale')).toEqual([
			{ kind: 'stale', commit: '0.3.0' }
		]);
		expect(w.moved).toEqual(['0.3.0']);
	});

	it('says again for a still newer version', async () => {
		const w = world();
		const versions = ['0.3.0', '0.4.0'];
		w.deps = { ...w.deps, newer: () => Promise.resolve(versions.shift() ?? null) };
		await queue(w.deps, false);
		expect(w.moved).toEqual(['0.3.0', '0.4.0']);
	});

	it('does not check outside --watch', async () => {
		const w = world();
		let checked = 0;
		w.deps = { ...w.deps, newer: () => ((checked += 1), Promise.resolve('0.3.0')) };
		await queue(w.deps, true);
		expect(checked).toBe(0);
	});
});

const FAILURE = {
	check: 'CI / test',
	job: 'test',
	step: 'Run npm test',
	logTail: 'Error: expected 1 to be 2'
};

// The world, with draft pull requests on a fake Code host and the Pull-check fix round scripted.
function withDrafts(w: ReturnType<typeof world>) {
	const host = new FakeCodeHost();
	const fixed: string[] = [];
	let outcome: (red: RedDraft) => Promise<PullFixOutcome> = async (red) => {
		// as a green round does, a new commit is pushed and its Pull checks start
		await host.push(`/work/${red.feature}`, red.draft.branch);
		return { kind: 'fixed', pull: red.draft.pull, round: 1, summary: 'Fixed.', usd: 1 };
	};
	// a draft on Nightjar's branch for `feature`, its body naming it unless null
	const open = async (
		feature: string | null,
		checks: PullChecks = { pending: false, failed: [FAILURE] }
	) => {
		const branch = `factory/${feature ?? 'x'}-done`;
		await host.push(`/work/${branch}`, branch);
		const marker = feature === null ? '' : `\n\n${featureMarker(feature)}`;
		const body = `Nightjar built all of it.${marker}`;
		const pull = await host.createDraft({ title: 'Done', head: branch, base: 'main', body });
		host.setChecks(pull, checks);
		return pull;
	};
	// a Feature assigned to ann, built and holding no Signal
	const done = (id: string, over: Partial<NewItem> = {}) => {
		w.tracker.add({ id, title: `Done ${id}`, assignees: ['ann'], ...over });
	};
	w.deps = {
		...w.deps,
		pullChecks: {
			drafts: host.nightjarDrafts,
			fix: (red) => {
				fixed.push(red.feature);
				w.trail.push(`fix ${red.feature}`);
				return outcome(red);
			}
		}
	};
	return {
		host,
		open,
		done,
		fixed,
		fixWith: (o: (red: RedDraft) => Promise<PullFixOutcome>) => {
			outcome = o;
		}
	};
}

const work = (trail: readonly string[]) => trail.filter((t) => !t.startsWith('refresh'));

describe('queue --watch with the Pull-check pass', () => {
	it("fixes a red draft before it takes the next Feature, handing it the draft and the body's Feature", async () => {
		const w = world();
		const d = withDrafts(w);
		d.done('20');
		const pull = await d.open('20');
		const handed: RedDraft[] = [];
		const fix = w.deps.pullChecks?.fix;
		w.deps = {
			...w.deps,
			pullChecks: {
				drafts: d.host.nightjarDrafts,
				fix: (red, say) => {
					handed.push(red);
					return fix ? fix(red, say) : Promise.reject(new Error('no fix'));
				}
			}
		};
		expect(await queue(w.deps, false)).toBe(130);
		expect(work(w.trail)).toEqual(['fix 20', 'build 2', 'build 4']);
		expect(handed).toMatchObject([
			{
				feature: '20',
				draft: {
					pull,
					branch: 'factory/20-done',
					checks: { pending: false, failed: [FAILURE] },
					personEngaged: false
				}
			}
		]);
	});

	it('takes the oldest red draft first, and the next before any Feature', async () => {
		const w = world();
		const d = withDrafts(w);
		d.done('20');
		d.done('22');
		await d.open('20');
		await d.open('22');
		await queue(w.deps, false);
		expect(work(w.trail)).toEqual(['fix 20', 'fix 22', 'build 2', 'build 4']);
	});

	it('fixes a red draft whose Feature carries only a stray ready, and leaves one that carries another Signal too', async () => {
		const w = world();
		const d = withDrafts(w);
		d.done('20', { signals: ['ready'] });
		await d.open('20');
		d.done('22', { signals: ['ready', 'needsInfo'] });
		await d.open('22');
		await queue(w.deps, false);
		expect(d.fixed).toEqual(['20']);
	});

	it("leaves alone a draft that is pending, green, engaged, unmarked, on another person's Feature or on one holding a Signal", async () => {
		const w = world();
		const d = withDrafts(w);
		d.done('20');
		await d.open('20', { pending: true, failed: [FAILURE] });
		d.done('22');
		await d.open('22', { pending: false, failed: [] });
		d.done('24');
		d.host.engage(await d.open('24'));
		await d.open(null);
		d.done('26', { assignees: ['bob'] });
		await d.open('26');
		d.done('28', { signals: ['needsInfo'] });
		await d.open('28');
		d.done('30', { signals: ['human'] });
		await d.open('30');
		await queue(w.deps, false);
		expect(d.fixed).toEqual([]);
		expect(w.built).toEqual(['2', '4']);
	});

	it('leaves alone a draft the pass handed to a person, after the Signal comes off too', async () => {
		const w = world();
		const d = withDrafts(w);
		d.done('20');
		const pull = await d.open('20');
		const body = d.host.pulls.find((p) => p.id === pull.id)?.body ?? '';
		await d.host.editBody(pull, markHandedOver(body));
		await queue(w.deps, false);
		expect(d.fixed).toEqual([]);
		expect(w.built).toEqual(['2', '4']);
	});

	it('takes a draft once at its head commit, so a round that pushed nothing does not hold up the Queue', async () => {
		const w = world();
		const d = withDrafts(w);
		d.done('20');
		const pull = await d.open('20');
		d.fixWith(() => Promise.resolve({ kind: 'gaveUp', pull, round: 1, why: 'still red', usd: 1 }));
		await queue(w.deps, false);
		expect(work(w.trail)).toEqual(['fix 20', 'build 2', 'build 4']);
	});

	it('hands the Feature back with needs info when a round ends on a push that failed, and goes on to the Queue', async () => {
		const w = world();
		const d = withDrafts(w);
		d.done('20');
		const pull = await d.open('20');
		d.fixWith(() =>
			Promise.resolve({
				kind: 'faulted',
				pull,
				round: 1,
				fault: new Error('the connection was reset'),
				title: 'Done',
				usd: 1
			})
		);
		await queue(w.deps, false);
		expect(w.tracker.signalsOf('20')).toEqual(['needsInfo']);
		expect(w.tracker.said('20').at(-1)).toContain(
			'**Fix what stopped Nightjar**\n\nNightjar stopped: the connection was reset.'
		);
		expect(w.built).toEqual(['2', '4']);
	});

	it('goes on to the Queue when a round stops on a fault, saying so', async () => {
		const w = world();
		const d = withDrafts(w);
		d.done('20');
		await d.open('20');
		d.fixWith(() => Promise.reject(new Error('the network went away')));
		await queue(w.deps, false);
		expect(w.built).toEqual(['2', '4']);
		expect(w.lines.some((l) => l.includes('stopped on a fault: the network went away'))).toBe(true);
	});

	it('hands the Feature of a round that stops on a fault to a person, naming the Pull-check fix', async () => {
		const w = world();
		const d = withDrafts(w);
		d.done('20');
		const pull = await d.open('20');
		d.fixWith(() => Promise.reject(new Error('the disk is full')));
		await queue({ ...w.deps, signals: DEFAULT_SIGNAL_NAMES }, false);
		expect(w.tracker.signalsOf('20')).toEqual(['needsInfo']);
		const [comment = ''] = w.tracker.said('20');
		expect(comment).toContain('Nightjar stopped while fixing failing CI jobs: the disk is full.');
		expect(comment).toContain('Nightjar then tries the fix again, the next time it runs.');
		expect(w.tracker.note('20')).toContain(`[Pull request #${String(pull.id)}](${pull.url})`);
		expect(w.tracker.note('20')).toContain('in a Pull-check fix: the disk is full.');
	});

	it('goes on to the Queue when the Code host cannot list the drafts, saying so', async () => {
		const w = world();
		w.deps = {
			...w.deps,
			pullChecks: {
				drafts: () => Promise.reject(new Error('the Code host is down')),
				fix: () => Promise.reject(new Error('never'))
			}
		};
		await queue(w.deps, false);
		expect(w.built).toEqual(['2', '4']);
		expect(w.lines.some((l) => l.includes('the Code host is down'))).toBe(true);
	});

	it('looks again on each idle tick, so a draft that turns red while nothing is queued is fixed', async () => {
		const w = world();
		await w.tracker.removeSignal('2', 'go');
		await w.tracker.removeSignal('4', 'go');
		const d = withDrafts(w);
		d.done('20');
		const pull = await d.open('20', { pending: true, failed: [] });
		const { sleep } = w.deps;
		w.deps = {
			...w.deps,
			sleep: (ms, signal) => {
				d.host.setChecks(pull, { pending: false, failed: [FAILURE] });
				return sleep(ms, signal);
			}
		};
		await queue(w.deps, false);
		expect(d.fixed).toEqual(['20']);
	});

	it('pauses as a build does when the round pauses, and takes the draft again after', async () => {
		const w = world();
		const d = withDrafts(w);
		d.done('20');
		await d.open('20');
		d.fixWith(() => Promise.resolve({ kind: 'paused', why: 'the daily limit was reached' }));
		await queue(w.deps, false);
		expect(w.sleeps).toEqual([30 * 60_000, 30 * 60_000]);
		expect(d.fixed).toEqual(['20', '20']);
		expect(w.doing[0]).toMatchObject({ kind: 'paused', why: 'the daily limit was reached' });
	});
});

// The world with drafts, and the Conflict fix pass over the same Code host, its fix scripted.
function withConflicts(w: ReturnType<typeof world>) {
	const d = withDrafts(w);
	const resolved: string[] = [];
	let outcome: (c: ConflictingDraft) => Promise<ConflictFixOutcome> = async (c) => {
		// as a Conflict fix that pushed does, a new commit is on the branch and the conflict is gone
		await d.host.push(`/work/${c.feature}`, c.draft.branch);
		d.host.setConflict(c.draft.pull, 'no');
		return {
			kind: 'fixed',
			pull: c.draft.pull,
			round: 1,
			summary: 'Kept both.',
			files: ['a.ts'],
			usd: 2
		};
	};
	// what git says of the drafts beside the Code host's word: each is clean until a spec says otherwise
	const merges = new FakeTestMerges();
	const pass = conflictsPass(
		{ enabled: true },
		d.host,
		(c) => {
			resolved.push(c.feature);
			w.trail.push(`resolve ${c.feature}`);
			return outcome(c);
		},
		{ name: 'o/app', testMerges: merges.of }
	);
	if (pass === null) throw new Error('the fake Code host cannot list drafts');
	w.deps = { ...w.deps, conflicts: pass };
	// a draft whose Pull checks passed, that the Code host says is in `conflict` with its base
	const conflicting = async (feature: string | null, conflict: ConflictState = 'yes') => {
		const pull = await d.open(feature, { pending: false, failed: [] });
		d.host.setConflict(pull, conflict);
		return pull;
	};
	// the Conflict fix pass gave up on it before this run, and handed it to a person
	const handOver = async (pull: Pull) => {
		const body = d.host.pulls.find((p) => p.id === pull.id)?.body ?? '';
		await d.host.editBody(pull, markConflictsHandedOver(body));
	};
	return {
		...d,
		pass,
		merges,
		conflicting,
		handOver,
		resolved,
		resolveWith: (o: (c: ConflictingDraft) => Promise<ConflictFixOutcome>) => {
			outcome = o;
		}
	};
}

describe('a merged pull request in the Queue (docs/adr/0048)', () => {
	// Feature #2's pull request, merged by a person while it still holds the Go
	async function mergedWorld() {
		const w = world();
		const host = new FakeCodeHost();
		const pull = await host.createDraft({
			title: 'Older',
			head: 'factory/2-older',
			base: 'main',
			body: `What was built.\n\n${featureMarker('2')}`
		});
		host.merge(pull);
		const merges = mergesPass(host);
		if (merges === null) throw new Error('the fake Code host lists its merges');
		return { ...w, host, pull, merges };
	}

	it('makes the Feature Merged and takes its Go off before any Slot takes work, so --once does not build it', async () => {
		const w = await mergedWorld();
		expect(await queue({ ...w.deps, merges: w.merges }, true)).toBe(0);
		expect(w.built).toEqual(['4']);
		expect(w.tracker.signalsOf('2')).toEqual([]);
		expect(w.tracker.note('2')).toContain('**Merged on ');
		expect(w.tracker.note('2')).toContain(`[Pull request #${String(w.pull.id)}](${w.pull.url})`);
	});

	it('looks on each --watch poll, and writes nothing more for the same merge', async () => {
		const w = await mergedWorld();
		await w.tracker.removeSignal('4', 'go');
		await w.tracker.addSignal('4', 'human');
		// Feature #4's pull request merges while the run waits for its next poll
		const later = await w.host.createDraft({
			title: 'Later',
			head: 'factory/4-later',
			base: 'main',
			body: `What was built.\n\n${featureMarker('4')}`
		});
		const sleep = w.deps.sleep;
		const deps: QueueDeps = {
			...w.deps,
			merges: w.merges,
			sleep: (ms) => {
				if (w.sleeps.length === 0) w.host.merge(later);
				return sleep(ms);
			}
		};
		await queue(deps, false);
		expect(w.tracker.signalsOf('4')).toEqual([]);
		expect(w.tracker.note('4')).toContain(`[Pull request #${String(later.id)}](${later.url})`);
		expect(w.lines.filter((l) => l.includes('#2') && l.includes('was merged'))).toHaveLength(1);
		expect(w.built).toEqual([]);
	});

	it('pauses --watch on a Rate limit while it looks, and looks again once the pause ends', async () => {
		const w = await mergedWorld();
		let refused = 1;
		const merges: MergesPass = {
			merged: (since) =>
				refused-- > 0
					? Promise.reject(new RateLimit('GitHub’s rate limit'))
					: w.merges.merged(since)
		};
		await queue({ ...w.deps, merges }, false);
		expect(w.doing[0]).toMatchObject({ kind: 'paused' });
		expect(w.tracker.signalsOf('2')).toEqual([]);
	});

	it('leaves the Feature as it is with no pass, as for a Code host that cannot list its merges', async () => {
		const w = await mergedWorld();
		expect(await queue(w.deps, true)).toBe(0);
		expect(w.built).toEqual(['2']);
		expect(w.tracker.note('2') ?? '').not.toContain('**Merged**');
	});
});

describe('queue --watch with the Conflict fix pass', () => {
	it('resolves the conflicting draft whose turn it is before any red draft, both before Publish and the next Feature', async () => {
		const w = world();
		const c = withConflicts(w);
		c.done('20');
		c.done('22');
		c.done('26');
		// the pass leaves these two to a person, and they still conflict, so neither is one to merge first
		const red = await c.conflicting('20');
		await c.handOver(red);
		c.host.setChecks(red, { pending: false, failed: [FAILURE] });
		await c.conflicting('22');
		const ready = await c.conflicting('26');
		await c.handOver(ready);
		const body = c.host.pulls.find((p) => p.id === ready.id)?.body ?? '';
		await c.host.editBody(
			ready,
			`${body}\n${publishMark({ complete: true, approved: true, tripwire: false })}`
		);
		const pass = publishPass(true, c.host);
		if (pass === null) throw new Error('the fake Code host cannot publish');
		w.deps = {
			...w.deps,
			publish: {
				...pass,
				publish: async (draft) => {
					w.trail.push(`publish ${featureOfBody(draft.body) ?? ''}`);
					await pass.publish(draft);
				}
			}
		};
		await queue(w.deps, false);
		expect(work(w.trail)).toEqual(['resolve 22', 'fix 20', 'publish 26', 'build 2', 'build 4']);
	});

	it('publishes no draft the Code host says conflicts, though it is ready otherwise', async () => {
		const w = world();
		const c = withConflicts(w);
		c.done('20');
		const pull = await c.conflicting('20');
		const body = c.host.pulls.find((p) => p.id === pull.id)?.body ?? '';
		await c.host.editBody(
			pull,
			`${body}\n${publishMark({ complete: true, approved: true, tripwire: false })}`
		);
		const pass = publishPass(true, c.host, { enabled: true });
		if (pass === null) throw new Error('the fake Code host cannot publish');
		const published: string[] = [];
		w.deps = {
			...w.deps,
			publish: {
				...pass,
				publish: async (draft) => {
					published.push(draft.pull.url);
					await pass.publish(draft);
				}
			}
		};
		c.resolveWith((d) =>
			Promise.resolve({
				kind: 'gaveUp',
				pull: d.draft.pull,
				round: 1,
				why: 'a spec',
				usd: 0,
				side: null,
				conflicting: ['a.ts']
			})
		);
		await queue(w.deps, false);
		expect(c.resolved).toEqual(['20']);
		expect(published).toEqual([]);
	});

	it('hands the fix the draft and the Feature its body names', async () => {
		const w = world();
		const c = withConflicts(w);
		c.done('20');
		const pull = await c.conflicting('20');
		const handed: ConflictingDraft[] = [];
		c.resolveWith((got) => {
			handed.push(got);
			return Promise.resolve({ kind: 'skipped', why: 'a spec' });
		});
		await queue(w.deps, false);
		expect(handed).toMatchObject([
			{ feature: '20', draft: { pull, branch: 'factory/20-done', conflicts: 'yes' } }
		]);
	});

	it('resolves a draft whose Feature carries only a stray ready, and leaves one that carries another Signal too', async () => {
		const w = world();
		const c = withConflicts(w);
		c.done('20', { signals: ['ready'] });
		await c.conflicting('20');
		c.done('22', { signals: ['ready', 'human'] });
		await c.conflicting('22');
		await queue(w.deps, false);
		expect(c.resolved).toEqual(['20']);
	});

	it("leaves alone a draft that does not conflict, or whose state is unknown, and one engaged, unmarked, on another person's Feature or on one holding a Signal", async () => {
		const w = world();
		const c = withConflicts(w);
		c.done('20');
		await c.conflicting('20', 'no');
		c.done('22');
		await c.conflicting('22', 'unknown');
		c.done('24');
		c.host.engage(await c.conflicting('24'));
		await c.conflicting(null);
		c.done('26', { assignees: ['bob'] });
		await c.conflicting('26');
		c.done('28', { signals: ['needsInfo'] });
		await c.conflicting('28');
		c.done('30', { signals: ['human'] });
		await c.conflicting('30');
		await queue(w.deps, false);
		expect(c.resolved).toEqual([]);
		expect(w.built).toEqual(['2', '4']);
	});

	it('leaves alone a draft whose body carries the Conflict fix give-up mark, and still fixes it for its Pull checks', async () => {
		const w = world();
		const c = withConflicts(w);
		c.done('20');
		const pull = await c.conflicting('20');
		const body = c.host.pulls.find((p) => p.id === pull.id)?.body ?? '';
		await c.host.editBody(pull, markConflictsHandedOver(body));
		c.host.setChecks(pull, { pending: false, failed: [FAILURE] });
		await queue(w.deps, false);
		expect(c.resolved).toEqual([]);
		expect(c.fixed).toEqual(['20']);
	});

	it('still resolves a draft whose body carries the Pull-check give-up mark, which keeps only the Pull-check pass off', async () => {
		const w = world();
		const c = withConflicts(w);
		c.done('20');
		const pull = await c.conflicting('20');
		const body = c.host.pulls.find((p) => p.id === pull.id)?.body ?? '';
		await c.host.editBody(pull, markHandedOver(body));
		c.host.setChecks(pull, { pending: false, failed: [FAILURE] });
		await queue(w.deps, false);
		expect(c.resolved).toEqual(['20']);
		expect(c.fixed).toEqual([]);
	});

	it('leaves alone a draft the Code host lists with no conflict state', async () => {
		const w = world();
		const c = withConflicts(w);
		c.done('20');
		await c.conflicting('20');
		const listed = c.host.nightjarDrafts;
		w.deps = {
			...w.deps,
			conflicts: {
				...c.pass,
				drafts: async () => (await listed()).map(({ conflicts: _unsaid, ...draft }) => draft),
				fix: () => Promise.reject(new Error('never'))
			}
		};
		await queue(w.deps, false);
		expect(w.built).toEqual(['2', '4']);
	});

	it('takes a draft once at its head commit in a run, so a fix that pushed nothing does not hold up the Queue', async () => {
		const w = world();
		const c = withConflicts(w);
		c.done('20');
		const pull = await c.conflicting('20');
		c.resolveWith(() =>
			Promise.resolve({
				kind: 'gaveUp',
				pull,
				round: 1,
				why: 'still red',
				usd: 1,
				side: null,
				conflicting: []
			})
		);
		await queue(w.deps, false);
		expect(work(w.trail)).toEqual(['resolve 20', 'build 2', 'build 4']);
	});

	it('takes the draft again once its head commit moved', async () => {
		const w = world();
		await w.tracker.removeSignal('2', 'go');
		await w.tracker.removeSignal('4', 'go');
		const c = withConflicts(w);
		c.done('20');
		const pull = await c.conflicting('20');
		c.resolveWith(() =>
			Promise.resolve({
				kind: 'gaveUp',
				pull,
				round: 1,
				why: 'still red',
				usd: 1,
				side: null,
				conflicting: []
			})
		);
		const { sleep } = w.deps;
		w.deps = {
			...w.deps,
			sleep: async (ms, signal) => {
				await c.host.push('/work/again', 'factory/20-done');
				return sleep(ms, signal);
			}
		};
		await queue(w.deps, false);
		expect(c.resolved).toEqual(['20', '20']);
	});

	it('hands the Feature of a fix that stops on a fault to a person, naming the Conflict fix, and goes on to the Queue', async () => {
		const w = world();
		const c = withConflicts(w);
		c.done('20');
		const pull = await c.conflicting('20');
		c.resolveWith(() => Promise.reject(new Error('the disk is full')));
		await queue({ ...w.deps, signals: DEFAULT_SIGNAL_NAMES }, false);
		expect(w.tracker.signalsOf('20')).toEqual(['needsInfo']);
		const [comment = ''] = w.tracker.said('20');
		expect(comment).toContain(
			'Nightjar stopped while resolving a merge conflict: the disk is full.'
		);
		expect(comment).toContain('Nightjar then tries the fix again, the next time it runs.');
		expect(w.tracker.note('20')).toContain(`[Pull request #${String(pull.id)}](${pull.url})`);
		expect(w.built).toEqual(['2', '4']);
	});

	it('goes on to the Queue when the Code host cannot list the drafts, saying so', async () => {
		const w = world();
		const c = withConflicts(w);
		w.deps = {
			...w.deps,
			conflicts: {
				...c.pass,
				drafts: () => Promise.reject(new Error('the Code host is down')),
				fix: () => Promise.reject(new Error('never'))
			}
		};
		await queue(w.deps, false);
		expect(w.built).toEqual(['2', '4']);
		expect(w.lines.some((l) => l.includes('the Code host is down'))).toBe(true);
	});

	it('pauses as a build does when the fix pauses, and takes the draft again after', async () => {
		const w = world();
		const c = withConflicts(w);
		c.done('20');
		await c.conflicting('20');
		c.resolveWith(() => Promise.resolve({ kind: 'paused', why: 'the daily limit was reached' }));
		await queue(w.deps, false);
		expect(w.sleeps).toEqual([30 * 60_000, 30 * 60_000]);
		expect(c.resolved).toEqual(['20', '20']);
	});

	it('resolves nothing under --once, which builds the next Feature', async () => {
		const w = world();
		const c = withConflicts(w);
		c.done('20');
		await c.conflicting('20');
		expect(await queue(w.deps, true)).toBe(0);
		expect(c.resolved).toEqual([]);
		expect(w.built).toEqual(['2']);
	});
});

describe('the Conflict fix of a draft that was handed back (docs/adr/1601)', () => {
	const steps = (...causes: readonly Cause[]): Decision[] => [
		{
			kind: 'handed',
			to: 'human',
			why: 'w',
			cause: causes[0] ?? 'unknown',
			steps: causes.map((cause) => ({ cause }))
		}
	];
	const BUILT: Decision = {
		kind: 'buildStarted',
		by: 'go',
		branch: 'factory/20-done',
		workflow: null
	};
	const PUSHED: Decision & Place = {
		kind: 'conflictFix',
		round: 1,
		rounds: 6,
		conflicting: ['a.ts'],
		end: 'pushed',
		whileHandedBack: true
	};
	const setUp = () => {
		const w = world();
		const c = withConflicts(w);
		const logbook = memoryLogbook();
		w.deps = { ...w.deps, logbook };
		// a Feature that carries `signals`, whose build here wrote `entries` before its draft came to conflict
		const handed = (
			id: string,
			entries: readonly (Decision & Place)[],
			signals: readonly Signal[] = ['human']
		) => {
			c.done(id, { signals });
			for (const e of [BUILT, ...entries])
				logbook.write({ at: '2026-12-03T14:00:00.000Z', feature: id, ...e });
			return c.conflicting(id);
		};
		return { w, c, handed };
	};

	it.each(['review', 'tripwire', 'question', 'pullChecks'] as const)(
		'fixes one handed back for the Cause %s, with no draft in line at all',
		async (cause) => {
			const { w, c, handed } = setUp();
			await handed('20', steps(cause));
			await queue(w.deps, false);
			expect(c.resolved).toEqual(['20']);
			expect(w.tracker.signalsOf('20')).toEqual(['human']);
			// one draft has no order to find
			expect(c.merges.asked).toEqual([]);
		}
	);

	it('fixes one that waits on several steps, each of which counts, with needs info on it', async () => {
		const { w, c, handed } = setUp();
		await handed('20', steps('review', 'question', 'tripwire'), ['needsInfo']);
		await queue(w.deps, false);
		expect(c.resolved).toEqual(['20']);
	});

	const LEFT: [string, readonly (Decision & Place)[], (readonly Signal[])?][] = [
		['a merge conflict, or a branch that moved', steps('conflict')],
		['a failed check', steps('check')],
		['a secret found', steps('secretFound')],
		['a machine problem', steps('machine')],
		['requested changes', steps('changes')],
		['a Ticket that fails its contract', steps('contract')],
		['its Review and a failed check together', steps('review', 'check')],
		['nothing on record', []],
		[
			'a Review whose hand-back a later Pull-check fix ended',
			[
				...steps('review'),
				{ kind: 'pullFix', round: 1, rounds: 2, failing: [], end: 'pushed', commit: 'c' }
			]
		],
		['a build the person stopped', [{ kind: 'stopped' }]],
		[
			'the person who took it over while it was queued again after its Review',
			[...steps('review'), { kind: 'takenOver', by: 'ann' }]
		],
		[
			'a fault',
			[{ kind: 'fault', place: 'in the Review', why: 'w', passing: false, cause: 'machine' }]
		],
		['its Review, with the Go on again', steps('review'), ['human', 'go']],
		['its Review, with working on', steps('review'), ['human', 'working']]
	];
	it.each(LEFT)('leaves one alone that waits for %s', async (_what, entries, signals) => {
		const { w, c, handed } = setUp();
		await handed('20', entries, signals);
		await dryRun(w.deps);
		expect(w.lines.filter((l) => l.startsWith('would resolve conflicts'))).toEqual([]);
		if (signals?.includes('go') !== true) await queue(w.deps, false);
		expect(c.resolved).toEqual([]);
		expect(c.merges.asked).toEqual([]);
	});

	it('leaves one alone that a person engaged with', async () => {
		const { w, c, handed } = setUp();
		c.host.engage(await handed('20', steps('review')));
		await queue(w.deps, false);
		expect(c.resolved).toEqual([]);
	});

	it('waits while a draft in line is clean, and says so once', async () => {
		const { w, c, handed } = setUp();
		const pull = await handed('20', steps('review'));
		c.done('22');
		const free = await c.conflicting('22', 'no');
		await queue(w.deps, false);
		expect(c.resolved).toEqual([]);
		expect(w.lines.filter((l) => l.includes('Conflict fix waits'))).toEqual([
			`#20: ${pull.url} conflicts with its base, and its Conflict fix waits until ${free.url} is merged`
		]);
	});

	it('comes after a draft in line that can be fixed, whatever its number, and holds no draft back', async () => {
		const { w, c, handed } = setUp();
		await handed('20', steps('review'));
		c.done('22');
		const inLine = await c.conflicting('22');
		c.resolveWith(async ({ draft, feature }) => {
			// the fixed draft is merged at once, so the turn goes on
			await c.host.push(`/work/${feature}`, draft.branch);
			c.host.setConflict(draft.pull, 'no');
			if (draft.pull.id === inLine.id) c.host.merge(inLine);
			return {
				kind: 'fixed',
				pull: draft.pull,
				round: 1,
				summary: 'Kept both.',
				files: ['a.ts'],
				usd: 2
			};
		});
		await queue(w.deps, false);
		expect(c.resolved).toEqual(['22', '20']);
	});

	it('has its turn once the draft in line that conflicts cannot be fixed', async () => {
		const { w, c, handed } = setUp();
		await handed('20', steps('review'));
		c.done('22');
		await c.handOver(await c.conflicting('22'));
		await queue(w.deps, false);
		expect(c.resolved).toEqual(['20']);
	});

	it('takes two one at a time, in the Merge order among them', async () => {
		const { w, c, handed } = setUp();
		const a = await handed('20', steps('review'));
		const b = await handed('22', steps('tripwire'));
		const d = await handed('24', steps('question'));
		// the oldest clashes with both others, so one of them goes first; of the two left, the lowest number does
		c.merges.clashes.push([a.id, b.id], [a.id, d.id]);
		await queue(w.deps, false);
		expect(c.resolved).toEqual(['22', '20', '24']);
	});

	it('gets another once it conflicts again, as its own fix ended no hand-back', async () => {
		const { w, c, handed } = setUp();
		await handed('20', [...steps('review'), PUSHED]);
		await queue(w.deps, false);
		expect(c.resolved).toEqual(['20']);
	});

	it('hands the fix the hand-back it is to leave as it was', async () => {
		const { w, c, handed } = setUp();
		await handed('20', steps('review', 'tripwire'));
		let got: ConflictingDraft | undefined;
		c.resolveWith((taken) => {
			got = taken;
			return Promise.resolve({ kind: 'skipped', why: 'w' });
		});
		await queue(w.deps, false);
		expect(got?.handedBack).toMatchObject({
			signal: 'human',
			steps: [{ cause: 'review' }, { cause: 'tripwire' }]
		});
	});

	it('keeps its hand-back, with no new one, when its fix stops on a fault', async () => {
		const { w, c, handed } = setUp();
		await handed('20', steps('review'));
		c.resolveWith(async () => {
			await w.tracker.addSignal('20', 'working');
			throw new Error('no space left');
		});
		await queue(w.deps, false);
		expect(w.tracker.signalsOf('20')).toEqual(['human']);
		expect(w.tracker.said('20')).toEqual([]);
		expect(w.happened.filter((e) => e.kind === 'needs-info')).toEqual([]);
		expect(w.lines.some((l) => l.includes('stopped on a fault: no space left'))).toBe(true);
	});

	it("goes by the Logbook of the repo its draft is in, not the run's own", async () => {
		const { w, c, handed } = setUp();
		// this repo's Logbook holds a hand-back that would count; the draft's own repo says it failed its check
		await handed('20', steps('review'));
		c.done('22', { signals: ['human'] });
		await c.conflicting('22');
		const own = memoryLogbook();
		const at = '2026-12-03T14:00:00.000Z';
		for (const [feature, cause] of [
			['20', 'check'],
			['22', 'review']
		] as const)
			for (const e of [BUILT, ...steps(cause)]) own.write({ at, feature, ...e });
		const elsewhere = conflictsPass({ enabled: true }, c.host, c.pass.fix, {
			name: 'o/other',
			testMerges: c.merges.of,
			logbook: own
		});
		if (elsewhere === null) throw new Error('no Conflict fix pass');
		w.deps = { ...w.deps, conflicts: elsewhere };
		await dryRun(w.deps);
		expect(w.lines.filter((l) => l.includes('resolve conflicts on'))).toEqual([
			expect.stringMatching(/^would resolve conflicts on #22 /),
			expect.stringMatching(/^would not resolve conflicts on #20 .*Check failed$/)
		]);
		await queue(w.deps, false);
		expect(c.resolved).toEqual(['22']);
	});

	it('is listed by doctor when it is its turn, or with why it waits or is left alone', async () => {
		const { w, c, handed } = setUp();
		const first = await handed('20', steps('review'));
		const second = await handed('22', steps('tripwire'));
		const both = await handed('24', steps('review', 'check'));
		const unknown = await handed('26', []);
		const theirs = await handed('28', steps('review'));
		c.host.engage(theirs);
		const gaveUp = await handed('30', steps('review'));
		await c.handOver(gaveUp);
		await dryRun(w.deps);
		expect(w.lines.filter((l) => l.includes('resolve conflicts'))).toEqual([
			`would resolve conflicts on #20 Done 20, on ${first.url}`,
			`would wait to resolve conflicts on #22 Done 22, on ${second.url}, until ${first.url} has had its Conflict fix`,
			`would not resolve conflicts on #24 Done 24, on ${both.url}: it was handed back for Review not satisfied and Check failed`,
			`would not resolve conflicts on #26 Done 26, on ${unknown.url}: no hand-back on record in this machine's Logbook says why it waits`,
			`would not resolve conflicts on #28 Done 28, on ${theirs.url}: a person engaged with it`,
			`would not resolve conflicts on #30 Done 30, on ${gaveUp.url}: a Conflict fix already handed it to a person`
		]);
	});
});

// Every wait and fault is over several looks: the world looks after each piece of work, and on two idle ticks.
describe('whose turn a Conflict fix is (docs/adr/0079)', () => {
	const setUp = (...features: readonly string[]) => {
		const w = world();
		const c = withConflicts(w);
		for (const id of features) c.done(id);
		return { w, c };
	};
	const clean = (c: ReturnType<typeof withConflicts>, feature: string) =>
		c.conflicting(feature, 'no');
	const waits = (feature: string, pull: Pull, until: Pull) =>
		`#${feature}: ${pull.url} conflicts with its base, and its Conflict fix waits until ${until.url} is merged`;
	const waitsOf = (w: ReturnType<typeof world>) =>
		w.lines.filter((l) => l.includes('Conflict fix waits'));
	// runs `then` once, on the first idle tick
	const onFirstTick = (w: ReturnType<typeof world>, then: () => void) => {
		const { sleep } = w.deps;
		w.deps = {
			...w.deps,
			sleep: (ms, signal) => {
				if (w.sleeps.length === 0) then();
				return sleep(ms, signal);
			}
		};
	};
	const gaveUp = ({ draft }: ConflictingDraft): Promise<ConflictFixOutcome> =>
		Promise.resolve({
			kind: 'gaveUp',
			pull: draft.pull,
			round: 1,
			why: 'still red',
			usd: 1,
			side: null,
			conflicting: ['a.ts']
		});

	it('starts none while a clean pull request is in line, and says once for each draft which to merge first', async () => {
		const { w, c } = setUp('20', '22', '24');
		const first = await c.conflicting('20');
		const second = await c.conflicting('22');
		const free = await clean(c, '24');
		await queue(w.deps, false);
		expect(c.resolved).toEqual([]);
		expect(c.merges.asked.length).toBeGreaterThan(1);
		expect(waitsOf(w)).toEqual([waits('20', first, free), waits('22', second, free)]);
		// the Queue goes on meanwhile
		expect(w.built).toEqual(['2', '4']);
	});

	it('says it again for a new head commit', async () => {
		const { w, c } = setUp('20', '24');
		const pull = await c.conflicting('20');
		const free = await clean(c, '24');
		onFirstTick(w, () => c.host.pushedByPerson(pull));
		await queue(w.deps, false);
		expect(waitsOf(w)).toEqual([waits('20', pull, free), waits('20', pull, free)]);
	});

	it('gives only the first a fix once the clean one has merged, and the second waits while the first is clean', async () => {
		const { w, c } = setUp('20', '22', '24');
		const first = await c.conflicting('20');
		const second = await c.conflicting('22');
		const free = await clean(c, '24');
		onFirstTick(w, () => c.host.merge(free));
		await queue(w.deps, false);
		expect(c.resolved).toEqual(['20']);
		expect(waitsOf(w).at(-1)).toBe(waits('22', second, first));
	});

	it('takes the first in the Merge order, not the lowest number', async () => {
		const { w, c } = setUp('20', '22', '24');
		const a = await c.conflicting('20');
		const b = await c.conflicting('22');
		const d = await c.conflicting('24');
		// the oldest clashes with both others, so either of them goes before it
		c.merges.clashes.push([a.id, b.id], [a.id, d.id]);
		await queue(w.deps, false);
		expect(c.resolved).toEqual(['22']);
	});

	it('fixes the one draft there is, as it conflicts', async () => {
		const { w, c } = setUp('20');
		await c.conflicting('20');
		await queue(w.deps, false);
		expect(c.resolved).toEqual(['20']);
		expect(waitsOf(w)).toEqual([]);
	});

	it.each([
		['published', (c: ReturnType<typeof withConflicts>, pull: Pull) => c.host.markReady(pull)],
		['commented on', (c: ReturnType<typeof withConflicts>, pull: Pull) => c.host.engage(pull)]
	])('waits for a clean pull request a person %s', async (_what, act) => {
		const { w, c } = setUp('20', '22');
		const pull = await c.conflicting('20');
		const theirs = await clean(c, '22');
		act(c, theirs);
		await queue(w.deps, false);
		expect(c.resolved).toEqual([]);
		expect(waitsOf(w)).toEqual([waits('20', pull, theirs)]);
	});

	it('does not wait for one a person published that the Code host says conflicts too', async () => {
		const { w, c } = setUp('20', '22');
		await c.conflicting('20');
		c.host.markReady(await c.conflicting('22'));
		await queue(w.deps, false);
		expect(c.resolved).toEqual(['20']);
	});

	it('does not wait for one that conflicts by the test merge, though the Code host cannot say yet', async () => {
		const { w, c } = setUp('20', '22');
		await c.conflicting('20');
		const unsaid = await c.conflicting('22', 'unknown');
		c.merges.conflicts.set(unsaid.id, ['a.ts']);
		await queue(w.deps, false);
		expect(c.resolved).toEqual(['20']);
	});

	it('passes over a conflicting draft a person engaged with, one handed over, and one tried at its head commit', async () => {
		const { w, c } = setUp('20', '22', '24', '26');
		c.host.engage(await c.conflicting('20'));
		await c.handOver(await c.conflicting('22'));
		await c.conflicting('24');
		await c.conflicting('26');
		c.resolveWith(gaveUp);
		await queue(w.deps, false);
		expect(c.resolved).toEqual(['24', '26']);
	});

	it('does not wait for a clean draft whose Feature is not in line', async () => {
		const { w, c } = setUp('20', '32');
		await c.conflicting('20');
		c.done('22', { signals: ['needsInfo'] });
		c.done('24', { signals: ['human'] });
		c.done('26', { signals: ['working'] });
		c.done('28', { assignees: ['bob'] });
		for (const id of ['22', '24', '26', '28', '32']) await clean(c, id);
		await c.conflicting(null, 'no');
		await w.tracker.closeFeature('32');
		await queue(w.deps, false);
		expect(c.resolved).toEqual(['20']);
		// the test merges compare what is in line alone
		expect(c.merges.asked[0]?.numbers).toHaveLength(1);
	});

	it('leaves the Pull-check fix of a red draft to go on while a conflicting one waits', async () => {
		const { w, c } = setUp('20', '22');
		await c.conflicting('20');
		await c.open('22');
		await queue(w.deps, false);
		expect(c.fixed).toEqual(['22']);
		expect(c.resolved).toEqual([]);
	});

	it('runs no test merge, lists no pull request and reads no more standings than without the pass while no draft conflicts', async () => {
		const standingsRead = async (on: boolean) => {
			const { w, c } = setUp('20', '22', '24');
			await clean(c, '20');
			await c.open('22');
			await c.handOver(await c.conflicting('24'));
			let listings = 0;
			const list = c.host.openPulls;
			c.host.openPulls = (prefix) => ((listings += 1), list(prefix));
			let reads = 0;
			const read = w.tracker.standing;
			w.tracker.standing = (id) => ((reads += 1), read(id));
			const { conflicts, ...without } = w.deps;
			const own = conflictsPass({ enabled: true }, c.host, c.pass.fix, {
				name: 'o/app',
				testMerges: c.merges.of
			});
			if (conflicts === undefined || own === null) throw new Error('no Conflict fix pass');
			await queue(on ? { ...without, conflicts: own } : without, false);
			expect(listings).toBe(0);
			expect(c.merges.asked).toEqual([]);
			return reads;
		};
		expect(await standingsRead(true)).toBe(await standingsRead(false));
	});

	it('goes by the Code host with the lowest number first when git cannot answer, and says why once', async () => {
		const { w, c } = setUp('20', '22');
		const first = await c.conflicting('20');
		const second = await c.conflicting('22');
		c.merges.fault = 'git merge-tree failed: usage: git merge-tree';
		await queue(w.deps, false);
		expect(c.resolved).toEqual(['20']);
		expect(c.merges.asked.length).toBeGreaterThan(1);
		expect(w.lines.filter((l) => l.includes('test-merge'))).toEqual([
			'could not test-merge the open pull requests of o/app, so its Conflict fixes go by what the Code host says: git merge-tree failed: usage: git merge-tree'
		]);
		expect(waitsOf(w)).toEqual([waits('22', second, first)]);
	});

	it('gives the test merges their last answer back on the next look', async () => {
		const { w, c } = setUp('20', '22');
		await c.conflicting('20');
		await clean(c, '22');
		await queue(w.deps, false);
		const [one, two] = c.merges.asked;
		expect(one?.before).toBeUndefined();
		expect(two?.before).toMatchObject({
			kind: 'merges',
			pulls: [{ number: 100 }, { number: 101 }]
		});
	});

	it('goes by the drafts alone over a Code host that cannot list its open pull requests', async () => {
		const { w, c } = setUp('20', '22');
		await c.conflicting('20');
		c.host.markReady(await clean(c, '22'));
		const { openPulls: _gone, ...older } = c.host;
		const pass = conflictsPass({ enabled: true }, older, c.pass.fix, {
			name: 'o/app',
			testMerges: c.merges.of
		});
		if (pass === null) throw new Error('the Code host still lists its drafts');
		await queue({ ...w.deps, conflicts: pass }, false);
		expect(c.resolved).toEqual(['20']);
	});

	it('counts one whose conflict cannot be read as clean by the Code host, and says so', async () => {
		const { w, c } = setUp('20', '22');
		await c.conflicting('20');
		c.host.markReady(await clean(c, '22'));
		c.host.conflicts = () => Promise.reject(new Error('HTTP 502'));
		const pass = conflictsPass({ enabled: true }, c.host, c.pass.fix, {
			name: 'o/app',
			testMerges: c.merges.of
		});
		if (pass === null) throw new Error('no Conflict fix pass');
		await queue({ ...w.deps, conflicts: pass }, false);
		expect(c.resolved).toEqual([]);
		expect(w.lines.some((l) => l.includes('conflicts with its base: HTTP 502'))).toBe(true);
	});

	describe('with two Slots', () => {
		// each Conflict fix held until the spec ends it, its draft carrying working meanwhile, as a real one's does
		const heldFixes = (w: ReturnType<typeof world>, c: ReturnType<typeof withConflicts>) => {
			const s = slotted(w, 2);
			c.resolveWith(async ({ draft, feature }) => {
				await w.tracker.addSignal(feature, 'working');
				await s.hold(feature);
				await w.tracker.removeSignal(feature, 'working');
				return gaveUp({ draft, feature });
			});
			return s;
		};

		it('runs one Conflict fix at a time in a repo, and the free Slot takes other work', async () => {
			const { w, c } = setUp('20', '22');
			await c.conflicting('20');
			await c.conflicting('22');
			const s = heldFixes(w, c);
			const run = queue(w.deps, false);
			await settle();
			expect(c.resolved).toEqual(['20']);
			expect(s.running()).toEqual(['20', '2']);
			await s.end('2');
			await s.end('4');
			await s.tick();
			expect(c.resolved).toEqual(['20']);
			await s.end('20');
			expect(c.resolved).toEqual(['20', '22']);
			s.stop.abort();
			await s.end('22');
			await run;
		});

		it('runs one in each of two repos', async () => {
			const { w, c } = setUp('20', '22', '30', '32');
			await c.conflicting('20');
			await c.conflicting('22');
			// another repo of the run, with a line of its own
			const other = withConflicts(w);
			await other.conflicting('30');
			await other.conflicting('32');
			const s = heldFixes(w, c);
			const mine = new WeakSet<object>();
			const elsewhere = conflictsPass({ enabled: true }, other.host, c.pass.fix, {
				name: 'o/other',
				testMerges: other.merges.of
			});
			if (elsewhere === null) throw new Error('no Conflict fix pass');
			w.deps = {
				...w.deps,
				conflicts: {
					drafts: async () => {
						const here = await c.pass.drafts();
						for (const draft of here) mine.add(draft);
						return [...here, ...(await elsewhere.drafts())];
					},
					fix: c.pass.fix,
					line: (draft) => (mine.has(draft) ? c.pass : elsewhere).line(draft)
				}
			};
			const run = queue(w.deps, false);
			await settle();
			expect(s.running()).toEqual(['20', '30']);
			expect(c.merges.asked[0]?.numbers).toEqual([100, 101]);
			expect(other.merges.asked[0]?.numbers).toEqual([100, 101]);
			s.stop.abort();
			await s.end('20');
			await s.end('30');
			await run;
			expect(c.resolved).toEqual(['20', '30']);
		});
	});
});

describe('conflictsPass', () => {
	const fix = () => Promise.resolve<ConflictFixOutcome>({ kind: 'stopped' });
	const repo = { name: 'o/app', testMerges: new FakeTestMerges().of };

	it('is there when factory.json turns conflicts on and the Code host lists its drafts', () => {
		expect(conflictsPass({ enabled: true }, new FakeCodeHost(), fix, repo)).not.toBeNull();
	});

	it('is off when factory.json leaves it out or off', () => {
		expect(conflictsPass(undefined, new FakeCodeHost(), fix, repo)).toBeNull();
		expect(conflictsPass({}, new FakeCodeHost(), fix, repo)).toBeNull();
		expect(conflictsPass({ enabled: false }, new FakeCodeHost(), fix, repo)).toBeNull();
	});

	it('is off over a Code host without nightjarDrafts', () => {
		const { nightjarDrafts: _gone, ...without } = new FakeCodeHost();
		expect(conflictsPass({ enabled: true }, without, fix, repo)).toBeNull();
	});
});

describe('queue --once with the Pull-check pass', () => {
	it('fixes the oldest red draft as its one piece of work, builds no Feature and exits', async () => {
		const w = world();
		const d = withDrafts(w);
		d.done('20');
		d.done('22');
		await d.open('20');
		await d.open('22');
		expect(await queue(w.deps, true)).toBe(0);
		expect(d.fixed).toEqual(['20']);
		expect(w.built).toEqual([]);
		expect(w.sleeps).toEqual([]);
	});

	it('builds the next Feature when no draft is red', async () => {
		const w = world();
		const d = withDrafts(w);
		d.done('20');
		await d.open('20', { pending: false, failed: [] });
		expect(await queue(w.deps, true)).toBe(0);
		expect(d.fixed).toEqual([]);
		expect(w.built).toEqual(['2']);
	});

	it('builds the next Feature when the draft is not Nightjar to fix after all', async () => {
		const w = world();
		const d = withDrafts(w);
		d.done('20');
		await d.open('20');
		d.fixWith(() => Promise.resolve({ kind: 'skipped', why: 'its head commit is not Nightjar' }));
		expect(await queue(w.deps, true)).toBe(0);
		expect(d.fixed).toEqual(['20']);
		expect(w.built).toEqual(['2']);
	});

	it('exits 0 when the round gave up and handed the Feature to a person', async () => {
		const w = world();
		const d = withDrafts(w);
		d.done('20');
		const pull = await d.open('20');
		d.fixWith(() => Promise.resolve({ kind: 'gaveUp', pull, round: 1, why: 'still red', usd: 1 }));
		expect(await queue(w.deps, true)).toBe(0);
		expect(w.built).toEqual([]);
	});

	it('exits 1, saying why, when the daily limit holds the round back, and builds nothing', async () => {
		const w = world();
		const d = withDrafts(w);
		d.done('20');
		await d.open('20');
		d.fixWith(() => Promise.resolve({ kind: 'paused', why: 'the daily limit was reached' }));
		expect(await queue(w.deps, true)).toBe(1);
		expect(w.lines).toContain('the daily limit was reached');
		expect(w.built).toEqual([]);
	});

	it('builds the next Feature when the Code host cannot list the drafts, saying so', async () => {
		const w = world();
		w.deps = {
			...w.deps,
			pullChecks: {
				drafts: () => Promise.reject(new Error('the Code host is down')),
				fix: () => Promise.reject(new Error('never'))
			}
		};
		expect(await queue(w.deps, true)).toBe(0);
		expect(w.built).toEqual(['2']);
		expect(w.lines.some((l) => l.includes('the Code host is down'))).toBe(true);
	});

	it('takes no draft when the pass is off', async () => {
		const w = world();
		const d = withDrafts(w);
		d.done('20');
		await d.open('20');
		const { pullChecks: _off, ...off } = w.deps;
		expect(await queue(off, true)).toBe(0);
		expect(d.fixed).toEqual([]);
		expect(w.built).toEqual(['2']);
	});
});

// every promise the fakes chain settles before the next macrotask
const settle = () => new Promise<void>((done) => setImmediate(done));

// The world with `slots` Slots: each build, fix and Feedback round held until the spec ends it, and each sleep until the spec wakes it or the run stops.
function slotted(w: ReturnType<typeof world>, slots: number) {
	const stop = new AbortController();
	const held = new Map<string, (end: FeatureOutcome) => void>();
	const naps: { ms: number; wake: () => void }[] = [];
	const hold = (id: string) => new Promise<FeatureOutcome>((end) => held.set(id, end));
	w.deps = {
		...w.deps,
		slots,
		signal: stop.signal,
		build: async ({ id }, say) => {
			w.built.push(id);
			w.trail.push(`build ${id}`);
			await w.tracker.removeSignal(id, 'go');
			say('building');
			return hold(id);
		},
		sleep: (ms, signal) =>
			new Promise<void>((wake) => {
				naps.push({ ms, wake });
				signal?.addEventListener('abort', () => wake(), { once: true });
			})
	};
	return {
		stop,
		naps,
		hold,
		running: () => [...held.keys()],
		end: async (id: string, outcome: FeatureOutcome = { kind: 'nothing', waiting: [] }) => {
			const end = held.get(id);
			held.delete(id);
			end?.(outcome);
			await settle();
		},
		// the last sleep ends, as the next tick would
		tick: async () => {
			naps.at(-1)?.wake();
			await settle();
		}
	};
}

// A Feedback pass over one open pull request on Feature 30's branch, whose newest request for changes is `request`; each round held.
function asking(w: ReturnType<typeof world>, s: ReturnType<typeof slotted>) {
	w.tracker.add({ id: '30', title: 'Asked', assignees: ['ann'], children: ['31'] });
	w.tracker.add({ id: '31', title: 'Ticket 31' });
	let request = 'review:1';
	const answered: string[] = [];
	const open = (): OpenPull => ({
		pull: { id: 30, url: 'https://example.test/o/app/pull/30' },
		branch: branchFor('30', 'Asked'),
		body: `Nightjar built it.\n\n${featureMarker('30')}`,
		commits: [],
		changesRequested: [{ id: request, author: 'rae', at: '2026-10-30T08:00:00Z', trusted: true }]
	});
	w.deps = {
		...w.deps,
		feedback: {
			pulls: () => Promise.resolve([open()]),
			answer: ({ id }, _asked, say) => {
				answered.push(id);
				w.trail.push(`answer ${id}`);
				say('answering');
				return s.hold(id);
			}
		}
	};
	return {
		answered,
		askAgain: (id: string) => {
			request = id;
		}
	};
}

describe('queue with several Slots', () => {
	function three() {
		const w = world();
		w.tracker.add({
			id: '10',
			title: 'Third',
			assignees: ['ann'],
			signals: ['go'],
			children: ['11']
		});
		w.tracker.add({ id: '11', title: 'Ticket 11' });
		return w;
	}

	it('builds two Features at once with two Slots, and starts the third when one ends', async () => {
		const w = three();
		const s = slotted(w, 2);
		const run = queue(w.deps, false);
		await settle();
		expect(s.running()).toEqual(['2', '4']);
		await s.end('4');
		expect(s.running()).toEqual(['2', '10']);
		expect(w.built).toEqual(['2', '4', '10']);
		s.stop.abort();
		await s.end('2');
		await s.end('10');
		expect(await run).toBe(130);
	});

	it('keeps a Feature with no Repo line waiting while a Feature that names another repo is in a Slot, and builds it once that ends', async () => {
		const w = world();
		await w.tracker.removeSignal('2', 'go');
		await w.tracker.removeSignal('4', 'go');
		w.deps = { ...w.deps, reach: () => ({ own: 'contoso/Fabrikam/app', others: true }) };
		const s = slotted(w, 2);
		w.tracker.add({
			id: '20',
			title: 'Elsewhere',
			assignees: ['ann'],
			signals: ['go'],
			body: '**Repo:** other'
		});
		const run = queue(w.deps, false);
		await settle();
		expect(s.running()).toEqual(['20']);
		// the claim took the Go off 20, so the Queue no longer lists it; the run still holds it
		w.tracker.add({
			id: '21',
			title: 'No line',
			assignees: ['ann'],
			signals: ['go'],
			body: 'Words.'
		});
		await s.tick();
		expect(s.running()).toEqual(['20']);
		expect(w.lines.some((l) => l.includes('skipped #21'))).toBe(true);
		await s.end('20');
		expect(s.running()).toEqual(['21']);
		s.stop.abort();
		await s.end('21');
		await run;
	});

	it('looks again at once on a wake while a Slot is free beside a running one, not after the poll', async () => {
		const w = world();
		await w.tracker.removeSignal('4', 'go');
		const s = slotted(w, 2);
		const wake = wakeSource();
		w.deps = { ...w.deps, wake };
		const run = queue(w.deps, false);
		await settle();
		expect(s.running()).toEqual(['2']);
		expect(s.naps.map((n) => n.ms)).toEqual([120_000]);
		// the Go given on the page, then its wake: the free Slot's sleep ends without its tick
		await w.tracker.addSignal('4', 'go');
		wake.fire();
		await settle();
		expect(s.running()).toEqual(['2', '4']);
		s.stop.abort();
		await s.end('2');
		await s.end('4');
		expect(await run).toBe(130);
	});

	it('never takes a red draft of a Feature being built in another Slot', async () => {
		const w = world();
		const s = slotted(w, 2);
		const d = withDrafts(w);
		// red from the start, and left alone while Feature 2 holds the Go
		await d.open('2');
		const run = queue(w.deps, false);
		await settle();
		expect(d.fixed).toEqual([]);
		expect(s.running()).toEqual(['2', '4']);
		await s.end('2');
		expect(d.fixed).toEqual(['2']);
		s.stop.abort();
		await s.end('4');
		await run;
	});

	it('never starts a Feedback round on a Feature in a Slot, even on a newer request for changes', async () => {
		const w = world();
		await w.tracker.removeSignal('2', 'go');
		await w.tracker.removeSignal('4', 'go');
		const s = slotted(w, 2);
		const f = asking(w, s);
		const run = queue(w.deps, false);
		await settle();
		expect(f.answered).toEqual(['30']);
		f.askAgain('review:2');
		await s.tick();
		expect(f.answered).toEqual(['30']);
		s.stop.abort();
		await s.end('30');
		await run;
	});

	it('fills a free Slot with a red draft first, then a Feature with the Go, then a Feedback round', async () => {
		const w = world();
		const s = slotted(w, 2);
		const d = withDrafts(w);
		d.done('20');
		const pull = await d.open('20');
		d.fixWith(async () => {
			await s.hold('20');
			return { kind: 'fixed', pull, round: 1, summary: 'Fixed.', usd: 1 };
		});
		const f = asking(w, s);
		const run = queue(w.deps, false);
		await settle();
		expect(work(w.trail)).toEqual(['fix 20', 'build 2']);
		await s.end('2');
		expect(work(w.trail)).toEqual(['fix 20', 'build 2', 'build 4']);
		await s.end('20');
		expect(work(w.trail)).toEqual(['fix 20', 'build 2', 'build 4', 'answer 30']);
		expect(f.answered).toEqual(['30']);
		s.stop.abort();
		await s.end('4');
		await s.end('30');
		await run;
	});

	it('--once takes up to its Slots and returns once every one has ended', async () => {
		const w = world();
		const s = slotted(w, 3);
		let returned: number | null = null;
		const run = queue(w.deps, true).then((code) => (returned = code));
		await settle();
		expect(s.running()).toEqual(['2', '4']);
		await s.end('2');
		expect(returned).toBeNull();
		await s.end('4');
		await run;
		expect(returned).toBe(0);
		expect(w.built).toEqual(['2', '4']);
		expect(s.naps).toEqual([]);
	});

	it('--once exits 1 when any of its Slots does not end well', async () => {
		const w = world();
		const s = slotted(w, 2);
		const run = queue(w.deps, true);
		await settle();
		await s.end('2');
		expect(s.running()).toEqual(['4']);
		await s.end('4', { kind: 'paused', why: 'the daily limit was reached' });
		expect(await run).toBe(1);
	});

	it('looks again on each tick while a Slot is free, and checks for newer code only once every Slot is empty', async () => {
		const w = world();
		await w.tracker.removeSignal('4', 'go');
		const s = slotted(w, 2);
		let checked = 0;
		w.deps = { ...w.deps, newer: () => ((checked += 1), Promise.resolve(null)) };
		const run = queue(w.deps, false);
		await settle();
		expect(s.naps.map((n) => n.ms)).toEqual([120_000]);
		await w.tracker.addSignal('4', 'go');
		await s.tick();
		expect(s.running()).toEqual(['2', '4']);
		expect(checked).toBe(0);
		await s.end('2');
		await s.end('4');
		expect(checked).toBe(1);
		expect(w.doing.at(-1)).toMatchObject({ kind: 'idle' });
		s.stop.abort();
		await run;
	});

	it('pauses every Slot when one pauses: none takes work until the pause ends, and the running ones finish', async () => {
		const w = three();
		const s = slotted(w, 2);
		const run = queue(w.deps, false);
		await settle();
		await s.end('2', { kind: 'paused', why: 'the daily limit was reached' });
		expect(s.running()).toEqual(['4']);
		expect(w.doing.at(-1)).toMatchObject({ kind: 'paused', why: 'the daily limit was reached' });
		expect(s.naps.map((n) => n.ms)).toEqual([30 * 60_000]);
		await s.end('4');
		expect(w.built).toEqual(['2', '4']);
		await s.tick();
		expect(s.running()).toEqual(['10']);
		s.stop.abort();
		await s.end('10');
		await run;
	});

	describe("on the plan's usage limit", () => {
		const LIMIT = "the plan's usage limit was reached";
		// the world's clock reads 2026-10-30 09:00 local
		const at = (minutes: number) => new Date(2026, 9, 30, 9, minutes);
		const epoch = (minutes: number) => Math.floor(at(minutes).getTime() / 1000);
		// four Features with the Go, so that two Slots have work after a pause
		function four() {
			const w = three();
			w.tracker.add({
				id: '12',
				title: 'Fourth',
				assignees: ['ann'],
				signals: ['go'],
				children: ['13']
			});
			w.tracker.add({ id: '13', title: 'Ticket 13' });
			return w;
		}

		it('resumes every Slot together at the time the limit gave, and both take work again', async () => {
			const w = four();
			const s = slotted(w, 2);
			const run = queue(w.deps, false);
			await settle();
			await s.end('2', { kind: 'paused', why: LIMIT, resetsAt: epoch(45) });
			// no claim in either Slot while the pause lasts, though one is free
			await settle();
			expect(s.running()).toEqual(['4']);
			expect(s.naps.map((n) => n.ms)).toEqual([45 * 60_000]);
			expect(w.doing.at(-1)).toEqual({
				kind: 'paused',
				why: LIMIT,
				until: at(45).toISOString()
			});
			await s.end('4');
			expect(s.running()).toEqual([]);
			expect(w.built).toEqual(['2', '4']);
			s.naps[0]?.wake();
			await settle();
			expect(s.running()).toEqual(['10', '12']);
			s.stop.abort();
			await s.end('10');
			await s.end('12');
			await run;
		});

		it("writes the limit's facts and the work in flight with the pause, and the reset as its until", async () => {
			const w = four();
			const s = slotted(w, 2);
			const run = queue(w.deps, false);
			await settle();
			const limit = { limit: 'usage', window: 'weekly', fill: 100 } as const;
			const work = { feature: '2', ticket: '3', kept: false };
			await s.end('2', { kind: 'paused', why: LIMIT, resetsAt: epoch(45), limit, work });
			expect(w.doing.at(-1)).toEqual({
				kind: 'paused',
				why: LIMIT,
				until: at(45).toISOString(),
				...limit,
				reset: at(45).toISOString(),
				work
			});
			await s.end('4');
			s.naps[0]?.wake();
			await settle();
			s.stop.abort();
			await s.end('10');
			await s.end('12');
			await run;
		});

		it('ends --watch, once its Slots are empty, on a Session whose login failed, which no wait mends', async () => {
			const w = four();
			const s = slotted(w, 2);
			const run = queue(w.deps, false);
			await settle();
			const why =
				"the Sessions' Claude Code login failed to authenticate; sign in again with `claude auth login`";
			await s.end('2', { kind: 'paused', why, signedOut: true });
			// no wait, and no claim in the free Slot; the running one finishes
			await settle();
			expect(s.naps).toEqual([]);
			expect(s.running()).toEqual(['4']);
			await s.end('4');
			expect(await run).toBe(1);
			expect(w.built).toEqual(['2', '4']);
			expect(w.lines).toContain(`stopped: ${why}`);
			expect(w.tracker.said('2').filter((c) => c.startsWith('Nightjar paused'))).toEqual([]);
		});

		it('resumes after PAUSE_MS when the limit gave no reset time, or one already past', async () => {
			for (const resetsAt of [undefined, epoch(-5)]) {
				const w = four();
				const s = slotted(w, 2);
				const run = queue(w.deps, false);
				await settle();
				await s.end('2', {
					kind: 'paused',
					why: LIMIT,
					...(resetsAt === undefined ? {} : { resetsAt })
				});
				expect(s.naps.map((n) => n.ms)).toEqual([PAUSE_MS]);
				expect(w.doing.at(-1)).toMatchObject({ kind: 'paused', until: at(30).toISOString() });
				await s.end('4');
				s.naps[0]?.wake();
				await settle();
				expect(s.running()).toEqual(['10', '12']);
				s.stop.abort();
				await s.end('10');
				await s.end('12');
				await run;
			}
		});

		it("waits the person's own pauseMinutes instead of PAUSE_MS when config.json sets it", async () => {
			const w = four();
			const s = slotted(w, 2);
			const run = queue({ ...w.deps, pauseMs: 5 * 60_000 }, false);
			await settle();
			await s.end('2', { kind: 'paused', why: LIMIT });
			expect(s.naps.map((n) => n.ms)).toEqual([5 * 60_000]);
			expect(w.doing.at(-1)).toMatchObject({ kind: 'paused', until: at(5).toISOString() });
			await s.end('4');
			s.naps[0]?.wake();
			await settle();
			s.stop.abort();
			for (const id of s.running()) await s.end(id);
			await run;
		});

		it("waits out the window's full length on a Pause on the Usage reserve that gave no reset, starting no Session to look sooner", async () => {
			const w = four();
			const s = slotted(w, 2);
			const run = queue(w.deps, false);
			await settle();
			const limit = { limit: 'reserve', window: 'fiveHour', fill: 80, reserve: 20 } as const;
			await s.end('2', { kind: 'paused', why: LIMIT, limit });
			expect(s.naps.map((n) => n.ms)).toEqual([5 * 60 * 60_000]);
			expect(w.doing.at(-1)).toMatchObject({ kind: 'paused', until: at(5 * 60).toISOString() });
			await s.end('4');
			s.stop.abort();
			s.naps[0]?.wake();
			await run;
		});

		it('pauses the run when a Session ends on the limit after its pull request was opened', async () => {
			const w = three();
			const s = slotted(w, 2);
			const run = queue(w.deps, false);
			await settle();
			const pull = { id: 7, url: 'https://example.test/o/app/pull/7' };
			await s.end('2', {
				kind: 'pull',
				pull,
				built: ['3'],
				waiting: [],
				pause: { why: LIMIT, resetsAt: epoch(45) }
			});
			expect(s.running()).toEqual(['4']);
			expect(s.naps.map((n) => n.ms)).toEqual([45 * 60_000]);
			await settle();
			expect(s.running()).toEqual(['4']);
			s.stop.abort();
			await s.end('4');
			await run;
		});

		it('keeps the first pause when a second Session ends on the limit during it', async () => {
			const w = three();
			const s = slotted(w, 2);
			const run = queue(w.deps, false);
			await settle();
			await s.end('2', { kind: 'paused', why: LIMIT, resetsAt: epoch(45) });
			await s.end('4', { kind: 'paused', why: LIMIT, resetsAt: epoch(90) });
			expect(s.naps.map((n) => n.ms)).toEqual([45 * 60_000]);
			s.stop.abort();
			await run;
		});

		it('--once ends on the pause and takes no more work', async () => {
			const w = three();
			const s = slotted(w, 2);
			const run = queue(w.deps, true);
			await settle();
			await s.end('2', { kind: 'paused', why: LIMIT, resetsAt: epoch(45) });
			await s.end('4');
			expect(await run).toBe(1);
			expect(w.built).toEqual(['2', '4']);
			expect(s.naps).toEqual([]);
		});

		describe('stored per Claude login, across repos (docs/adr/0019)', () => {
			const FIVE_HOUR = { limit: 'usage', window: 'fiveHour', fill: 100 } as const;
			const folders: string[] = [];
			afterEach(() => {
				for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true });
			});
			// one login's folder, and a clock each run reads that a spec moves
			function login() {
				const folder = mkdtempSync(join(tmpdir(), 'nightjar-login-'));
				folders.push(folder);
				const file = join(folder, 'nightjar-pause.json');
				return { file, store: fileLoginPauses(file) };
			}
			const clock = (start: Date) => {
				const time = { at: start };
				return { time, now: () => time.at };
			};

			it('stores a usage-limit Pause, and a second run on the login in another repo waits on it without starting a Session', async () => {
				const { file, store } = login();
				const first = world();
				const one = clock(at(0));
				const a = slotted(first, 1);
				first.deps = { ...first.deps, login: store, now: one.now };
				const runA = queue(first.deps, false);
				await settle();
				await a.end('2', { kind: 'paused', why: LIMIT, resetsAt: epoch(45), limit: FIVE_HOUR });
				expect(existsSync(file)).toBe(true);

				// the other repo's run starts before the reset
				const second = world();
				const two = clock(at(10));
				const b = slotted(second, 1);
				second.deps = { ...second.deps, login: store, now: two.now };
				const runB = queue(second.deps, false);
				await settle();
				expect(second.built).toEqual([]);
				expect(b.running()).toEqual([]);
				expect(second.lines).toEqual([
					"paused: Claude's five-hour usage limit was reached. It is your Claude login's, so your own use of Claude spends against it too. It resets at 09:45 (in 35 min), and the run goes on then."
				]);
				expect(second.doing.at(-1)).toMatchObject({
					kind: 'paused',
					...FIVE_HOUR,
					reset: at(45).toISOString(),
					until: at(45).toISOString()
				});
				expect(b.naps.map((n) => n.ms)).toEqual([35 * 60_000]);

				// the reset passes: the Pause is forgotten and the run goes on
				two.time.at = at(46);
				b.naps[0]?.wake();
				await settle();
				expect(existsSync(file)).toBe(false);
				expect(second.built).toEqual(['2']);
				b.stop.abort();
				await b.end('2');
				await runB;
				one.time.at = at(46);
				a.stop.abort();
				await runA;
			});

			describe('on a Login pool (docs/adr/0076)', () => {
				const ends = (minutes: number): LoginPause => ({
					...FIVE_HOUR,
					reset: at(minutes).toISOString(),
					until: at(minutes).toISOString(),
					at: at(0).toISOString()
				});
				const onPool = (signedOut: readonly string[] = []) => {
					const [work, home] = [login().store, login().store];
					const w = four();
					const c = clock(at(10));
					const s = slotted(w, 2);
					const asked: (LoginPause | null)[] = [];
					w.deps = {
						...w.deps,
						login: poolPauses(
							[
								{ name: 'work', pauses: work },
								{ name: 'default', pauses: home }
							],
							() => false,
							(name) => signedOut.includes(name)
						),
						pausedOn: (held) => {
							asked.push(held);
							return Promise.resolve([]);
						},
						now: c.now
					};
					return { w, c, s, work, home, asked };
				};
				const cut = { kind: 'paused', why: LIMIT, resetsAt: epoch(45), limit: FIVE_HOUR } as const;

				it('takes work while one login is free, pauses once all are held, and goes on when the first frees', async () => {
					const { w, c, s, work, home, asked } = onPool();
					work.write(ends(300), at(0));
					const run = queue(w.deps, false);
					await settle();
					expect(s.running()).toEqual(['2', '4']);
					home.write(ends(45), at(10));
					await s.end('2', cut);
					expect(s.naps.map((n) => n.ms)).toEqual([35 * 60_000]);
					expect(w.doing.at(-1)).toMatchObject({
						kind: 'paused',
						until: at(45).toISOString(),
						logins: [
							{ name: 'work', until: at(300).toISOString() },
							{ name: 'default', until: at(45).toISOString() }
						]
					});
					expect(asked.map((held) => held?.logins?.length)).toEqual([2]);
					// the other Slot's work finishes
					await s.end('4');
					c.time.at = at(46);
					s.naps[0]?.wake();
					await settle();
					expect(s.running()).toEqual(['10', '12']);
					expect(work.read(at(46))).toEqual(ends(300));
					s.stop.abort();
					await s.end('10');
					await s.end('12');
					await run;
				});

				it('pauses, and does not end, while a login is signed out and the others are held, until the first of those frees', async () => {
					const { w, c, s, home } = onPool(['work']);
					const run = queue(w.deps, false);
					await settle();
					home.write(ends(45), at(10));
					await s.end('2', { ...cut, limit: { ...FIVE_HOUR, cutOff: true } });
					expect(s.naps.map((n) => n.ms)).toEqual([35 * 60_000]);
					expect(w.doing.at(-1)).toMatchObject({
						kind: 'paused',
						logins: [{ name: 'default', until: at(45).toISOString() }]
					});
					await s.end('4');
					c.time.at = at(46);
					s.naps[0]?.wake();
					await settle();
					expect(s.running()).toEqual(['10', '12']);
					s.stop.abort();
					await s.end('10');
					await s.end('12');
					expect(await run).toBe(130);
				});

				it('does not pause on work that ends on a limit once a login is free again', async () => {
					const { w, s, asked } = onPool();
					const run = queue(w.deps, false);
					await settle();
					await s.end('2', cut);
					await settle();
					expect(s.running()).toHaveLength(2);
					expect(w.doing.filter((d) => d.kind === 'paused')).toEqual([]);
					expect(asked).toEqual([]);
					s.stop.abort();
					for (const id of s.running()) await s.end(id);
					await run;
				});

				it('still pauses on the Daily limit while its logins are free', async () => {
					const { w, s } = onPool();
					const run = queue(w.deps, false);
					await settle();
					await s.end('2', {
						kind: 'paused',
						why: 'the Daily limit',
						resetsAt: epoch(600),
						limit: DAILY_LIMIT
					});
					expect(s.naps.map((n) => n.ms)).toEqual([590 * 60_000]);
					expect(w.doing.at(-1)).toMatchObject({ kind: 'paused', limit: 'daily' });
					s.stop.abort();
					await s.end('4');
					await run;
				});
			});

			it('--once says it is paused, takes no work and ends with 1', async () => {
				const { store } = login();
				store.write(
					{
						...FIVE_HOUR,
						reset: at(45).toISOString(),
						until: at(45).toISOString(),
						at: at(0).toISOString()
					},
					at(0)
				);
				const w = world();
				w.deps = { ...w.deps, login: store };
				expect(await queue(w.deps, true)).toBe(1);
				expect(w.built).toEqual([]);
				expect(w.lines.map((l) => l.slice(0, 40))).toEqual([
					"paused: Claude's five-hour usage limit w"
				]);
			});

			it("takes no work while the login's Usage reserve Pause holds, says it is the reserve with the day and time it goes on, and goes on once that window has reset", async () => {
				const { store } = login();
				store.write(
					{
						limit: 'reserve',
						window: 'weekly',
						fill: 80,
						reserve: 20,
						reset: at(3000).toISOString(),
						until: at(3000).toISOString(),
						at: at(0).toISOString()
					},
					at(0)
				);
				const w = world();
				const c = clock(at(10));
				const s = slotted(w, 1);
				w.deps = { ...w.deps, login: store, now: c.now };
				const run = queue(w.deps, false);
				await settle();
				expect(w.built).toEqual([]);
				expect(s.running()).toEqual([]);
				expect(w.lines).toHaveLength(1);
				expect(w.lines[0]).toContain(
					'paused: Your weekly usage is at 80%, you keep 20%: that is your Usage reserve.'
				);
				expect(w.lines[0]).toContain('It resets at Sun 1 Nov 11:00');
				// the status keeps the reserve, so a client's words say "you keep 20%", not "you keep the rest"
				expect(w.doing.at(-1)).toMatchObject({
					kind: 'paused',
					limit: 'reserve',
					window: 'weekly',
					fill: 80,
					reserve: 20,
					until: at(3000).toISOString()
				});
				const held = w.doing.at(-1);
				if (held?.kind !== 'paused') throw new Error('not paused');
				const data = {
					limit: held.limit ?? 'reserve',
					window: held.window ?? null,
					fill: held.fill ?? null,
					reserve: held.reserve ?? null,
					reset: held.reset ?? null,
					work: null
				};
				expect(pauseWords(data, c.now())).toContain('you keep 20%');
				// the whole wait, with no Session started to look again
				expect(s.naps.map((n) => n.ms)).toEqual([at(3000).getTime() - at(10).getTime()]);

				c.time.at = at(3001);
				s.naps[0]?.wake();
				await settle();
				expect(w.built).toEqual(['2']);
				s.stop.abort();
				await s.end('2');
				await run;
			});

			it('forgets a Pause whose reset has passed, and builds', async () => {
				const { store } = login();
				store.write(
					{
						...FIVE_HOUR,
						reset: at(-5).toISOString(),
						until: at(-5).toISOString(),
						at: at(-60).toISOString()
					},
					at(-60)
				);
				const w = world();
				w.deps = { ...w.deps, login: store };
				expect(await queue(w.deps, true)).toBe(0);
				expect(w.built).toEqual(['2']);
			});

			it("takes work past another account's Pause and leaves its file, until a limit of its own takes its place", async () => {
				const { file } = login();
				const owner = (email: string) => ({ kind: 'account', email, organization: null }) as const;
				const ends = (minutes: number) => ({
					...FIVE_HOUR,
					reset: at(minutes).toISOString(),
					until: at(minutes).toISOString(),
					at: at(0).toISOString()
				});
				fileLoginPauses(file, owner('ann@x.io')).write(ends(5000), at(0));
				const stored = readFileSync(file, 'utf8');
				const w = world();
				const s = slotted(w, 1);
				const store = fileLoginPauses(file, owner('bob@x.io'));
				w.deps = { ...w.deps, login: store };
				const run = queue(w.deps, false);
				await settle();
				expect(s.running()).toEqual(['2']);
				expect(readFileSync(file, 'utf8')).toBe(stored);
				// its own limit ends sooner, and is stored all the same
				await s.end('2', {
					kind: 'paused',
					why: LIMIT,
					resetsAt: epoch(45),
					limit: FIVE_HOUR
				});
				expect(store.read(at(1))).toMatchObject({
					owner: owner('bob@x.io'),
					until: at(45).toISOString()
				});
				s.stop.abort();
				await run;
			});

			describe('whose limit it is, said beside the Pause', () => {
				// a run that says a line, and notes each Pause it is asked about
				const teller = (w: { deps: QueueDeps }) => {
					const asked: (LoginPause | null)[] = [];
					w.deps = {
						...w.deps,
						pausedOn: (held) => {
							asked.push(held);
							return Promise.resolve(["This is ann's limit."]);
						}
					};
					return asked;
				};
				const stored = {
					...FIVE_HOUR,
					reset: at(45).toISOString(),
					until: at(45).toISOString(),
					at: at(0).toISOString()
				};

				it.each([
					['--once', true],
					['--watch', false]
				])('is said by %s after a stored Pause that holds the run', async (_flag, once) => {
					const { store } = login();
					store.write(stored, at(0));
					const w = world();
					const s = slotted(w, 1);
					w.deps = { ...w.deps, login: store };
					const asked = teller(w);
					const run = queue(w.deps, once);
					await settle();
					expect(asked).toEqual([stored]);
					expect(w.lines).toHaveLength(2);
					expect(w.lines[0]).toContain("paused: Claude's five-hour usage limit was reached");
					expect(w.lines[1]).toBe("This is ann's limit.");
					s.stop.abort();
					await run;
				});

				it('is said once for a limit two Slots reach, and never put in what the Tracker is told', async () => {
					const { store } = login();
					const w = world();
					const s = slotted(w, 2);
					w.deps = { ...w.deps, login: store };
					const asked = teller(w);
					const run = queue(w.deps, false);
					await settle();
					const paused = {
						kind: 'paused',
						why: LIMIT,
						resetsAt: epoch(45),
						limit: FIVE_HOUR
					} as const;
					await s.end('2', paused);
					await s.end('4', paused);
					expect(asked).toEqual([null]);
					expect(w.lines.filter((l) => l === "This is ann's limit.")).toHaveLength(1);
					expect(JSON.stringify(w.doing)).not.toContain('ann');
					s.stop.abort();
					await run;
				});

				it.each([
					['--once', true],
					['--watch', false]
				])(
					"is a saved token's when its Pause on the Usage reserve refuses a Session of a known account's build, with %s, and its file stays as it is",
					async (_flag, once) => {
						const { file } = login();
						// no reset, so a Pause stored again would last longer and take its place
						const RESERVE = { limit: 'reserve', window: 'weekly', fill: 85, reserve: 20 } as const;
						const w = world();
						const s = slotted(w, 1);
						w.deps = {
							...w.deps,
							now: () => at(10),
							login: fileLoginPauses(file, {
								kind: 'account',
								email: 'ann@x.io',
								organization: null
							})
						};
						const asked = teller(w);
						const run = queue(w.deps, once);
						await settle();
						expect(s.running()).toEqual(['2']);
						const token = { kind: 'token', fingerprint: '0123456789ab' } as const;
						const until = at(3000).toISOString();
						const pause = { ...RESERVE, reset: null, until, at: at(5).toISOString() };
						fileLoginPauses(file, token).write(pause, at(5));
						const kept = readFileSync(file, 'utf8');
						await s.end('2', { kind: 'paused', why: LIMIT, limit: RESERVE });
						expect(asked).toEqual([{ ...pause, owner: token }]);
						expect(readFileSync(file, 'utf8')).toBe(kept);
						s.stop.abort();
						await run;
					}
				);

				it('is not said of a Pause on the Daily limit', async () => {
					const w = world();
					const s = slotted(w, 1);
					const asked = teller(w);
					const run = queue(w.deps, false);
					await settle();
					await s.end('2', {
						kind: 'paused',
						why: 'the daily limit was reached',
						resetsAt: epoch(45),
						limit: { limit: 'daily', window: null, fill: null }
					});
					expect(asked).toEqual([]);
					s.stop.abort();
					await run;
				});

				it('leaves the run going when it cannot be found', async () => {
					const { store } = login();
					store.write(stored, at(0));
					const w = world();
					w.deps = {
						...w.deps,
						login: store,
						pausedOn: () => Promise.reject(new Error('disk full'))
					};
					expect(await queue(w.deps, true)).toBe(1);
					expect(w.lines.at(-1)).toBe('could not say whose limit the pause is on: disk full');
				});
			});

			it("stores the daily limit's Pause nowhere: it is the repo's", async () => {
				const { file, store } = login();
				const w = world();
				const s = slotted(w, 1);
				w.deps = { ...w.deps, login: store };
				const run = queue(w.deps, false);
				await settle();
				await s.end('2', {
					kind: 'paused',
					why: 'the daily limit was reached',
					resetsAt: epoch(45),
					limit: { limit: 'daily', window: null, fill: null }
				});
				expect(existsSync(file)).toBe(false);
				s.stop.abort();
				await run;
			});

			it('keeps the longer of two Pauses', () => {
				const { store } = login();
				const week = {
					limit: 'usage',
					window: 'weekly',
					fill: 100,
					reset: at(5000).toISOString(),
					until: at(5000).toISOString(),
					at: at(0).toISOString()
				} as const;
				store.write(week, at(0));
				store.write(
					{
						...FIVE_HOUR,
						reset: at(45).toISOString(),
						until: at(45).toISOString(),
						at: at(1).toISOString()
					},
					at(1)
				);
				expect(store.read(at(2))).toEqual(week);
			});
		});
	});

	describe('on a Rate limit', () => {
		const LIMIT = "GitHub's rate limit";
		const at = (minutes: number) => new Date(2026, 9, 30, 9, minutes);
		const epoch = (minutes: number) => Math.floor(at(minutes).getTime() / 1000);
		const pull = 'https://example.test/o/app/pull/7';
		// a build the limit stopped: it wrote nothing, and claimed the Feature before it was refused
		const limited = (minutes = 45): FeatureOutcome => ({
			kind: 'paused',
			why: LIMIT,
			resetsAt: epoch(minutes),
			rateLimit: true,
			owed: {
				tickets: [{ id: '3', title: 'Ticket 3', state: 'built' }],
				session: 'session-1',
				pull
			}
		});
		const claimed = async (w: ReturnType<typeof world>, id: string) => {
			await w.tracker.addSignal(id, 'working');
		};
		function four() {
			const w = world();
			for (const [id, title] of [
				['10', 'Third'],
				['12', 'Fourth']
			] as const) {
				w.tracker.add({ id, title, assignees: ['ann'], signals: ['go'], children: [`${id}1`] });
				w.tracker.add({ id: `${id}1`, title: `Ticket ${id}1` });
			}
			return w;
		}

		it('pauses every Slot until the reset, says so, and writes nothing until it ends', async () => {
			const w = four();
			const s = slotted(w, 2);
			const run = queue(w.deps, false);
			await settle();
			await claimed(w, '2');
			await s.end('2', limited());
			await settle();
			expect(s.running()).toEqual(['4']);
			expect(s.naps.map((n) => n.ms)).toEqual([45 * 60_000]);
			expect(w.lines).toContain(`paused until 09:45: ${LIMIT}`);
			expect(w.doing.at(-1)).toEqual({ kind: 'paused', why: LIMIT, until: at(45).toISOString() });
			// nothing written: the Feature keeps the claim it had, and has no note or comment
			expect(w.tracker.signalsOf('2')).toEqual(['working']);
			expect(w.tracker.note('2')).toBeUndefined();
			expect(w.tracker.said('2')).toEqual([]);
			await s.end('4');
			expect(s.running()).toEqual([]);
			s.naps[0]?.wake();
			await settle();
			// paid before any Slot took work: working off and the Go back, so Feature 2 is the oldest with the Go again
			expect(w.tracker.signalsOf('2')).not.toContain('working');
			expect(w.built).toEqual(['2', '4', '2', '10']);
			expect(s.running()).toEqual(['2', '10']);
			s.stop.abort();
			await s.end('2');
			await s.end('10');
			await run;
		});

		it('sets the Status note to Paused with the reason, its Tickets and its pull request, and posts no comment', async () => {
			const w = three();
			const s = slotted(w, 1);
			const run = queue(w.deps, false);
			await settle();
			await claimed(w, '2');
			await s.end('2', limited());
			s.naps[0]?.wake();
			await settle();
			const note = w.tracker.note('2') ?? '';
			expect(note).toContain(`**Paused until ${untilText(at(45).toISOString())}:** ${LIMIT}.`);
			expect(note).toContain('- #3 Ticket 3: built');
			expect(note).toContain(`[Pull request #7](${pull})`);
			expect(note).toContain(pausedNote(true));
			expect(w.tracker.said('2')).toEqual([]);
			s.stop.abort();
			await s.end('2');
			await run;
		});

		it('posts no comment on a Tracker with no Status note either', async () => {
			const w = three();
			const s = slotted(w, 1);
			const { statusNote: _gone, ...older } = w.tracker;
			const run = queue({ ...w.deps, tracker: older }, false);
			await settle();
			await s.end('2', limited());
			s.naps[0]?.wake();
			await settle();
			expect(w.tracker.said('2')).toEqual([]);
			expect(w.built).toEqual(['2', '2']);
			s.stop.abort();
			await s.end('2');
			await run;
		});

		it('joins a second Rate limit to the pause under way, and pays both Features when it ends', async () => {
			const w = four();
			const s = slotted(w, 2);
			const run = queue(w.deps, false);
			await settle();
			await s.end('2', limited(45));
			await s.end('4', limited(50));
			expect(s.naps.map((n) => n.ms)).toEqual([45 * 60_000]);
			s.naps[0]?.wake();
			await settle();
			// both have the Go back, so both are built again
			expect(w.built).toEqual(['2', '4', '2', '4']);
			s.stop.abort();
			for (const id of s.running()) await s.end(id);
			await run;
		});

		it('pauses again when the Tracker refuses the writes the pause owes, and keeps owing them', async () => {
			const w = three();
			const s = slotted(w, 1);
			const run = queue(w.deps, false);
			await settle();
			await s.end('2', limited(45));
			const add = w.tracker.addSignal;
			w.tracker.addSignal = () => Promise.reject(new RateLimit(LIMIT, at(50).getTime()));
			s.naps[0]?.wake();
			await settle();
			expect(s.naps.map((n) => n.ms)).toEqual([45 * 60_000, 50 * 60_000]);
			expect(s.running()).toEqual([]);
			w.tracker.addSignal = add;
			s.naps[1]?.wake();
			await settle();
			expect(w.built).toEqual(['2', '2']);
			s.stop.abort();
			for (const id of s.running()) await s.end(id);
			await run;
		});

		it('--once waits the limit out, puts the Go back, then exits 1', async () => {
			const w = three();
			const s = slotted(w, 2);
			let returned: number | null = null;
			const run = queue(w.deps, true).then((code) => (returned = code));
			await settle();
			await claimed(w, '2');
			await s.end('2', limited());
			await s.end('4');
			expect(returned).toBeNull();
			expect(s.naps.map((n) => n.ms)).toEqual([45 * 60_000]);
			s.naps[0]?.wake();
			await run;
			expect(returned).toBe(1);
			expect(w.tracker.signalsOf('2')).toEqual(['go']);
			expect(w.built).toEqual(['2', '4']);
		});

		describe('with no reset time', () => {
			const SECONDARY = "GitHub's secondary rate limit";
			// a build GitHub's secondary limit stopped: it gives no reset time
			const secondary = (): FeatureOutcome => ({
				kind: 'paused',
				why: SECONDARY,
				rateLimit: true,
				owed: {
					tickets: [{ id: '3', title: 'Ticket 3', state: 'built' }],
					session: 'session-1',
					pull
				}
			});

			it('pauses for a minute, says until when, and writes nothing until it ends', async () => {
				const w = three();
				const s = slotted(w, 1);
				const run = queue(w.deps, false);
				await settle();
				await claimed(w, '2');
				await s.end('2', secondary());
				expect(s.naps.map((n) => n.ms)).toEqual([60_000]);
				expect(w.lines).toContain(`paused until 09:01: ${SECONDARY}`);
				expect(w.doing.at(-1)).toEqual({
					kind: 'paused',
					why: SECONDARY,
					until: at(1).toISOString()
				});
				expect(w.tracker.signalsOf('2')).toEqual(['working']);
				expect(w.tracker.said('2')).toEqual([]);
				s.naps[0]?.wake();
				await settle();
				expect(w.tracker.signalsOf('2')).not.toContain('working');
				expect(w.built).toEqual(['2', '2']);
				s.stop.abort();
				await s.end('2');
				await run;
			});

			it('doubles the pause on each such limit within the run, never past PAUSE_MS', async () => {
				const w = three();
				const s = slotted(w, 1);
				const run = queue(w.deps, false);
				await settle();
				for (let n = 0; n < 7; n += 1) {
					await s.end('2', secondary());
					s.naps[n]?.wake();
					await settle();
				}
				expect(s.naps.map((n) => n.ms / 60_000)).toEqual([1, 2, 4, 8, 16, 30, 30]);
				s.stop.abort();
				await s.end('2');
				await run;
			});

			it('backs off for a limit whose reset time is already behind the clock, doubling on a repeat', async () => {
				const w = three();
				const s = slotted(w, 1);
				const run = queue(w.deps, false);
				await settle();
				await s.end('2', limited(0));
				s.naps[0]?.wake();
				await settle();
				await s.end('2', limited(-5));
				expect(s.naps.map((n) => n.ms)).toEqual([BACKOFF_MS, BACKOFF_MS * 2]);
				s.naps[1]?.wake();
				await settle();
				s.stop.abort();
				await s.end('2');
				await run;
			});

			it('leaves the backoff alone for a limit that gave a reset time, which pauses until it', async () => {
				const w = three();
				const s = slotted(w, 1);
				const run = queue(w.deps, false);
				await settle();
				await s.end('2', limited(45));
				s.naps[0]?.wake();
				await settle();
				await s.end('2', secondary());
				expect(s.naps.map((n) => n.ms)).toEqual([45 * 60_000, 60_000]);
				s.naps[1]?.wake();
				await settle();
				s.stop.abort();
				await s.end('2');
				await run;
			});

			it('counts a second limit that joins the pause under way once, not twice', async () => {
				const w = four();
				const s = slotted(w, 2);
				const run = queue(w.deps, false);
				await settle();
				await s.end('2', secondary());
				await s.end('4', secondary());
				expect(s.naps.map((n) => n.ms)).toEqual([60_000]);
				s.naps[0]?.wake();
				await settle();
				for (const id of s.running()) await s.end(id, secondary());
				expect(s.naps.map((n) => n.ms)).toEqual([60_000, 120_000]);
				s.stop.abort();
				for (const id of s.running()) await s.end(id);
				await run;
			});

			it('does not back off a pause that is not a Rate limit', async () => {
				const w = three();
				const s = slotted(w, 1);
				const run = queue(w.deps, false);
				await settle();
				await s.end('2', { kind: 'paused', why: 'the plan limit' });
				expect(s.naps.map((n) => n.ms)).toEqual([PAUSE_MS]);
				s.stop.abort();
				await run;
			});
		});

		it('ends a build that throws one as a pause, never a hand-back', async () => {
			const w = three();
			const s = slotted(w, 1);
			w.deps = { ...w.deps, build: () => Promise.reject(new RateLimit(LIMIT, at(45).getTime())) };
			const run = queue(w.deps, false);
			await settle();
			expect(s.naps.map((n) => n.ms)).toEqual([45 * 60_000]);
			expect(w.tracker.signalsOf('2')).toEqual(['go']);
			expect(w.happened.filter((h) => h.kind === 'failed')).toEqual([]);
			expect(w.tracker.said('2')).toEqual([]);
			s.stop.abort();
			await run;
		});
	});

	it('on abort takes no more work, and returns 130 once every running Slot has ended', async () => {
		const w = three();
		const s = slotted(w, 2);
		let returned: number | null = null;
		const run = queue(w.deps, false).then((code) => (returned = code));
		await settle();
		s.stop.abort();
		await s.end('2', { kind: 'stopped' });
		expect(returned).toBeNull();
		expect(s.running()).toEqual(['4']);
		await s.end('4', { kind: 'stopped' });
		await run;
		expect(returned).toBe(130);
		expect(w.built).toEqual(['2', '4']);
	});

	it("starts each line a Slot's work says with its Feature's id", async () => {
		const w = world();
		const s = slotted(w, 2);
		const run = queue(w.deps, false);
		await settle();
		expect(w.lines).toEqual(['#2: building', '#4: building']);
		s.stop.abort();
		await s.end('2');
		await s.end('4');
		await run;
	});

	it('leaves the lines as they are with one Slot', async () => {
		const w = world();
		const s = slotted(w, 1);
		const run = queue(w.deps, false);
		await settle();
		expect(w.lines).toEqual(['building']);
		s.stop.abort();
		await s.end('2');
		await run;
	});
});

describe("queue --watch following the person's settings (docs/adr/0067)", () => {
	const DAILY = { limit: 'daily', window: null, fill: null } as const;
	const RESERVE = { limit: 'reserve', window: 'weekly', fill: 85, reserve: 20 } as const;
	const USAGE = { limit: 'usage', window: 'weekly', fill: 100 } as const;

	// Three Features with the Go, over settings the spec changes: the Slots, the pace, and the limits they leave room past.
	function following(slots: number) {
		const w = world();
		w.tracker.add({ id: '10', title: 'Third', assignees: ['ann'], signals: ['go'] });
		const s = slotted(w, slots);
		const now = { slots, pollMs: 60_000, backoffMs: 1000, room: new Set<string>() };
		const listeners = new Set<() => void>();
		const seen = { looks: 0, unpaused: 0 };
		w.deps = {
			...w.deps,
			status: { ...w.deps.status, unpaused: () => (seen.unpaused += 1) },
			get slots() {
				return now.slots;
			},
			get pollMs() {
				return now.pollMs;
			},
			get backoffMs() {
				return now.backoffMs;
			},
			settings: {
				reread: () => (seen.looks += 1),
				onChange: (listener) => {
					listeners.add(listener);
					return () => listeners.delete(listener);
				},
				leavesRoom: ({ limit }) => now.room.has(limit)
			}
		};
		const change = async (next: Partial<typeof now>) => {
			Object.assign(now, next);
			for (const listener of [...listeners]) listener();
			await settle();
		};
		const stop = async (run: Promise<number>) => {
			s.stop.abort();
			for (const id of s.running()) await s.end(id);
			await run;
		};
		return { w, s, seen, listeners, change, stop };
	}

	it('ends a Pause on the Daily limit once the new one leaves room, and takes the next Feature', async () => {
		const { w, s, seen, change, stop } = following(1);
		const run = queue(w.deps, false);
		await settle();
		await s.end('2', { kind: 'paused', why: 'the day is over', limit: DAILY });
		expect(s.running()).toEqual([]);
		// raised, and still not enough
		await change({});
		expect(s.running()).toEqual([]);
		expect(seen.unpaused).toBe(0);
		await change({ room: new Set(['daily']) });
		expect(s.running()).toEqual(['4']);
		expect(seen.unpaused).toBe(1);
		expect(w.lines).toContain('your settings leave room again, so the run goes on');
		await stop(run);
	});

	it('ends a Pause on the Usage reserve once the new one leaves room, and never one on Claude’s own usage limit', async () => {
		for (const [limit, ends] of [
			[RESERVE, true],
			[USAGE, false]
		] as const) {
			const { w, s, change, stop } = following(1);
			const run = queue(w.deps, false);
			await settle();
			await s.end('2', { kind: 'paused', why: 'a limit', limit });
			await change({ room: new Set(['daily', 'reserve']) });
			expect(s.running(), limit.limit).toEqual(ends ? ['4'] : []);
			await stop(run);
		}
	});

	it('does not start a Pause the settings already leave room past, changed since the work that paused read them', async () => {
		const { w, s, change, stop } = following(1);
		const run = queue(w.deps, false);
		await settle();
		await change({ room: new Set(['daily']) });
		await s.end('2', { kind: 'paused', why: 'the day is over', limit: DAILY });
		expect(s.running()).toEqual(['4']);
		expect(w.doing.map((d) => d.kind)).not.toContain('paused');
		await stop(run);
	});

	it('with fewer Slots ends no work, and takes the next Feature only once the work in progress fits', async () => {
		const { w, s, change, stop } = following(2);
		const run = queue(w.deps, false);
		await settle();
		expect(s.running()).toEqual(['2', '4']);
		await change({ slots: 1 });
		expect(s.running()).toEqual(['2', '4']);
		await s.end('2');
		expect(s.running()).toEqual(['4']);
		expect(w.built).toEqual(['2', '4']);
		await s.end('4');
		expect(s.running()).toEqual(['10']);
		await stop(run);
	});

	it('with one more Slot fills it at once, though the only one was busy', async () => {
		const { w, s, change, stop } = following(1);
		const run = queue(w.deps, false);
		await settle();
		expect(s.running()).toEqual(['2']);
		await change({ slots: 2 });
		expect(s.running()).toEqual(['2', '4']);
		await stop(run);
	});

	it('reads the settings before each look for work, and a changed pollSeconds counts from the sleep under way', async () => {
		const { w, s, seen, listeners, change, stop } = following(1);
		for (const id of ['2', '4', '10']) await w.tracker.removeSignal(id, 'go');
		const run = queue(w.deps, false);
		await settle();
		expect(s.naps.map((n) => n.ms)).toEqual([60_000]);
		expect(seen.looks).toBe(1);
		await change({ pollMs: 30_000 });
		expect(s.naps.map((n) => n.ms)).toEqual([60_000, 30_000]);
		expect(seen.looks).toBe(2);
		// one listener for the sleep under way, none left behind by the one it ended
		expect(listeners.size).toBe(1);
		await stop(run);
		expect(listeners.size).toBe(0);
	});

	it('starts the doubling of a Rate limit’s wait anew at a changed backoffSeconds', async () => {
		const { w, s, change, stop } = following(1);
		const run = queue(w.deps, false);
		await settle();
		const limited = { kind: 'paused', why: 'a Rate limit', rateLimit: true } as const;
		await s.end('2', limited);
		await s.tick();
		await s.end(s.running()[0] ?? '', limited);
		expect(s.naps.map((n) => n.ms)).toEqual([1000, 2000]);
		await s.tick();
		await change({ backoffMs: 5000 });
		await s.end(s.running()[0] ?? '', limited);
		expect(s.naps.at(-1)?.ms).toBe(5000);
		await stop(run);
	});
});

describe('queue with reserved ports', () => {
	// A pool of `blocks` blocks of ports on the slotted world's deps: each claim takes one, each release gives it back, and each build's portEnv is kept.
	function pooled(w: ReturnType<typeof world>, blocks: number) {
		const free = Array.from({ length: blocks }, (_, i) => 4500 + 2 * i);
		const seen = new Map<string, PortEnv | undefined>();
		const inner = w.deps.build;
		w.deps = {
			...w.deps,
			claimPorts: () => {
				const first = free.shift();
				return Promise.resolve(
					first === undefined
						? null
						: {
								env: { WEB_PORT: String(first), DB_PORT: String(first + 1) },
								ports: `${String(first)} to ${String(first + 1)}`,
								release: () => void free.push(first)
							}
				);
			},
			build: (feature, say, portEnv) => {
				seen.set(feature.id, portEnv);
				return inner(feature, say, portEnv);
			}
		};
		return { seen, free };
	}

	function three() {
		const w = world();
		w.tracker.add({
			id: '10',
			title: 'Third',
			assignees: ['ann'],
			signals: ['go'],
			children: ['11']
		});
		w.tracker.add({ id: '11', title: 'Ticket 11' });
		return w;
	}

	it('gives two Slots building at once two blocks that do not overlap', async () => {
		const w = world();
		const s = slotted(w, 2);
		const p = pooled(w, 2);
		const run = queue(w.deps, false);
		await settle();
		expect(s.running()).toEqual(['2', '4']);
		expect(p.seen.get('2')).toEqual({ WEB_PORT: '4500', DB_PORT: '4501' });
		expect(p.seen.get('4')).toEqual({ WEB_PORT: '4502', DB_PORT: '4503' });
		expect(w.lines).toContain('#2: ports 4500 to 4501');
		expect(w.lines).toContain('#4: ports 4502 to 4503');
		s.stop.abort();
		await s.end('2');
		await s.end('4');
		await run;
	});

	it("gives a block back when its Slot's work ends, and the next work claims it", async () => {
		const w = three();
		const s = slotted(w, 2);
		const p = pooled(w, 2);
		const run = queue(w.deps, false);
		await settle();
		await s.end('4');
		expect(s.running()).toEqual(['2', '10']);
		expect(p.seen.get('10')).toEqual({ WEB_PORT: '4502', DB_PORT: '4503' });
		s.stop.abort();
		await s.end('2');
		await s.end('10');
		await run;
		expect(p.free.sort()).toEqual([4500, 4502]);
	});

	it('gives a block back when the work ends on a fault', async () => {
		const w = world();
		const p = pooled(w, 1);
		w.failWith(new Error('the network went away'));
		await queue(w.deps, true);
		expect(p.free).toEqual([4500]);
	});

	it('takes no work for a Slot with no block free, says why once, and goes on', async () => {
		const w = world();
		const s = slotted(w, 2);
		const p = pooled(w, 1);
		const run = queue(w.deps, false);
		await settle();
		expect(s.running()).toEqual(['2']);
		expect(w.built).toEqual(['2']);
		const waits = () => w.lines.filter((l) => l.startsWith('#4 waits: no block of reserved ports'));
		expect(waits()).toHaveLength(1);
		// the next tick looks again and says nothing more
		await s.tick();
		expect(s.running()).toEqual(['2']);
		expect(waits()).toHaveLength(1);
		// the other Slot's block comes back, and the Slot takes the work at once
		await s.end('2');
		expect(s.running()).toEqual(['4']);
		expect(p.seen.get('4')).toEqual({ WEB_PORT: '4500', DB_PORT: '4501' });
		s.stop.abort();
		await s.end('4');
		await run;
	});

	it('puts a Feedback round back when no block is free, so a later tick starts it', async () => {
		const w = world();
		await w.tracker.removeSignal('2', 'go');
		await w.tracker.removeSignal('4', 'go');
		const s = slotted(w, 1);
		const f = asking(w, s);
		const p = pooled(w, 0);
		const run = queue(w.deps, false);
		await settle();
		expect(f.answered).toEqual([]);
		p.free.push(4500);
		await s.tick();
		expect(f.answered).toEqual(['30']);
		s.stop.abort();
		await s.end('30');
		await run;
	});

	it('--once exits 2 when no block is free for the one Feature it would take', async () => {
		const w = world();
		pooled(w, 0);
		expect(await queue(w.deps, true)).toBe(2);
		expect(w.built).toEqual([]);
		expect(w.lines.some((l) => l.startsWith('#2 waits: no block of reserved ports'))).toBe(true);
	});

	it('claims the block of the repo each piece of work runs in, and none where that repo reserves none', async () => {
		const w = world();
		const d = withDrafts(w);
		d.done('20');
		await d.open('20');
		const seen = new Map<string, PortEnv | undefined>();
		const inner = w.deps.build;
		w.deps = {
			...w.deps,
			slots: 3,
			// the repo Feature 4 builds in reserves no ports; every other repo does
			claimPorts: (place) => {
				if (place.kind === 'feature' && place.feature === '4') return Promise.resolve('none');
				return Promise.resolve({
					env: { WEB_PORT: '4500' },
					ports: '4500 to 4500',
					release: () => undefined
				});
			},
			build: (feature, say, portEnv) => {
				seen.set(feature.id, portEnv);
				return inner(feature, say, portEnv);
			}
		};
		await queue(w.deps, true);
		expect(d.fixed).toEqual(['20']);
		expect(seen.get('2')).toEqual({ WEB_PORT: '4500' });
		expect([...seen.keys()]).toContain('4');
		expect(seen.get('4')).toBeUndefined();
		expect(w.lines).toContain('#2: ports 4500 to 4500');
		expect(w.lines.some((l) => l.startsWith('#4: ports'))).toBe(false);
		expect(w.lines.some((l) => l.includes('waits'))).toBe(false);
	});

	it('runs a Conflict fix on a draft with its repo block, and gives the block back', async () => {
		const w = world();
		const c = withConflicts(w);
		c.done('22');
		await c.conflicting('22');
		const pass = w.deps.conflicts;
		if (pass === undefined) throw new Error('no Conflict fix pass');
		const given: (PortEnv | undefined)[] = [];
		let held = 0;
		w.deps = {
			...w.deps,
			claimPorts: () => {
				held += 1;
				return Promise.resolve({
					env: { WEB_PORT: '4500' },
					ports: '4500 to 4500',
					release: () => void (held -= 1)
				});
			},
			conflicts: {
				...pass,
				fix: (conflicting, say, portEnv) => {
					given.push(portEnv);
					return pass.fix(conflicting, say, portEnv);
				}
			}
		};
		await queue(w.deps, false);
		expect(c.resolved).toEqual(['22']);
		expect(given).toEqual([{ WEB_PORT: '4500' }]);
		expect(held).toBe(0);
	});

	it('leaves a conflicting draft unresolved while no block is free for its repo', async () => {
		const w = world();
		const c = withConflicts(w);
		c.done('22');
		await c.conflicting('22');
		w.deps = { ...w.deps, claimPorts: () => Promise.resolve(null) };
		await queue(w.deps, false);
		expect(c.resolved).toEqual([]);
	});

	it('claims none when the repo reserves no ports, as before', async () => {
		const w = world();
		const seen: (PortEnv | undefined)[] = [];
		const inner = w.deps.build;
		w.deps = {
			...w.deps,
			build: (feature, say, portEnv) => (seen.push(portEnv), inner(feature, say, portEnv))
		};
		await queue(w.deps, true);
		expect(seen).toEqual([undefined]);
		expect(w.lines.some((l) => l.includes('ports'))).toBe(false);
	});
});

describe('slotSay', () => {
	it("leaves a line that starts with the Feature's id, and marks every other", () => {
		const lines: string[] = [];
		const say = slotSay('2', (l) => lines.push(l));
		say('#2 Older: building on factory/2-older');
		say('#2: draft pull request https://example.test/o/app/pull/1');
		say('#20 Ticket: session s-1');
		say('paused: the daily limit was reached');
		expect(lines).toEqual([
			'#2 Older: building on factory/2-older',
			'#2: draft pull request https://example.test/o/app/pull/1',
			'#2: #20 Ticket: session s-1',
			'#2: paused: the daily limit was reached'
		]);
	});

	it('marks a Feature of another repo by its own id, with no second #', () => {
		const lines: string[] = [];
		const say = slotSay('o/other#2', (l) => lines.push(l));
		say('o/other#2 Older: building on factory/o-other-2-older');
		say('paused: the daily limit was reached');
		expect(lines).toEqual([
			'o/other#2 Older: building on factory/o-other-2-older',
			'o/other#2: paused: the daily limit was reached'
		]);
	});
});

describe('pullChecksPass', () => {
	const fix = () => Promise.resolve<PullFixOutcome>({ kind: 'stopped' });

	it('is there when factory.json turns it on and the Code host lists its drafts', () => {
		expect(pullChecksPass({ enabled: true }, new FakeCodeHost(), fix)).not.toBeNull();
	});

	it('is off when factory.json leaves it out or off, so --watch is as before', () => {
		expect(pullChecksPass(undefined, new FakeCodeHost(), fix)).toBeNull();
		expect(pullChecksPass({}, new FakeCodeHost(), fix)).toBeNull();
		expect(pullChecksPass({ enabled: false }, new FakeCodeHost(), fix)).toBeNull();
	});

	it('is off over a Code host without nightjarDrafts', () => {
		const { nightjarDrafts: _gone, ...without } = new FakeCodeHost();
		expect(pullChecksPass({ enabled: true }, without, fix)).toBeNull();
	});
});

describe('the Queue in the status file', () => {
	it('is the Features after the one taken, written before it builds', async () => {
		const w = world();
		await queue(w.deps, true);
		expect(w.refreshes[0]?.queue).toEqual([
			{ id: '4', title: 'Later', ticketCounts: { total: 1, closed: 0 } }
		]);
		// and again once it ended, for what its Tickets left
		expect(w.trail).toEqual(['refresh 4', 'build 2', 'refresh 4']);
	});

	it('carries the Ticket counts of the Queue and of Waiting on you', async () => {
		const w = world();
		w.tracker.add({
			id: '10',
			title: 'Asks',
			assignees: ['ann'],
			signals: ['needsInfo'],
			children: ['11', '12']
		});
		w.tracker.add({ id: '11', title: 'Ticket 11', open: false });
		w.tracker.add({ id: '12', title: 'Ticket 12' });
		await queue(w.deps, true);
		expect(w.refreshes[0]?.waitingOnYou.items).toEqual([
			{
				kind: 'feature',
				id: '10',
				title: 'Asks',
				why: 'needs info',
				ticketCounts: { total: 2, closed: 1 }
			}
		]);
	});

	it('marks a Feature whose count fails and still refreshes', async () => {
		const w = world();
		w.tracker.ticketCounts = () => Promise.resolve(new Map([['4', null]]));
		await queue(w.deps, true);
		expect(w.refreshes[0]?.queue).toEqual([{ id: '4', title: 'Later', ticketCounts: null }]);
	});

	it('marks every Feature unread and still refreshes when counting throws', async () => {
		const w = world();
		w.tracker.ticketCounts = () => Promise.reject(new Error('the network went away'));
		expect(await queue(w.deps, true)).toBe(0);
		expect(w.refreshes[0]?.queue).toEqual([{ id: '4', title: 'Later', ticketCounts: null }]);
		expect(w.lines.some((l) => l.includes('could not count'))).toBe(true);
	});

	it('writes no count for a Tracker without ticketCounts', async () => {
		const w = world();
		Object.assign(w.tracker, { ticketCounts: undefined });
		await queue(w.deps, true);
		expect(w.refreshes[0]?.queue).toEqual([{ id: '4', title: 'Later' }]);
	});

	it('is refreshed between Features and on each idle poll, never mid-build', async () => {
		const w = world();
		await queue(w.deps, false);
		expect(w.trail).toEqual([
			'refresh 4',
			'build 2',
			'refresh 4',
			'refresh ',
			'build 4',
			'refresh ',
			'refresh ',
			'refresh '
		]);
	});

	it('leaves it as it was when the Tracker cannot be asked', async () => {
		const w = world();
		w.tracker.assignedFeatures = () => Promise.reject(new Error('the network went away'));
		await queue(w.deps, false);
		expect(w.refreshes).toEqual([]);
	});

	it('puts in Waiting on you the Tickets the last Feature left that need info or a person, and says the Tracker cannot list Features', async () => {
		const w = world();
		// a Tracker module written before waitingOn
		Object.assign(w.tracker, { waitingOn: undefined });
		w.buildWaiting([
			{ id: '3', title: 'Ticket 3', why: 'needs info' },
			{ id: '5', title: 'Ticket 5', why: 'not reached' },
			{ id: '9', title: 'Ticket 9', why: 'needs a person' },
			{ id: '7', title: 'Ticket 7', why: 'blocked by', blocker: '3' }
		]);
		await queue(w.deps, false);
		expect(w.refreshes[0]?.waitingOnYou).toEqual({ items: [], trackerCannotList: true });
		expect(w.refreshes[1]?.waitingOnYou).toEqual({
			items: [
				{ kind: 'ticket', id: '3', title: 'Ticket 3', why: 'needs info', feature: '2' },
				{ kind: 'ticket', id: '9', title: 'Ticket 9', why: 'needs a person', feature: '2' }
			],
			trackerCannotList: true
		});
	});
});

describe("the last Feature's Tickets in Waiting on you", () => {
	const left: Waiting[] = [{ id: '3', title: 'Ticket 3', why: 'needs info' }];
	const ticket = { kind: 'ticket', id: '3', title: 'Ticket 3', why: 'needs info', feature: '2' };

	// the first Feature leaves a Ticket for a person, the second ends as `second` says
	async function afterSecond(second: (id: string) => Promise<FeatureOutcome>) {
		const w = world();
		const build = ({ id }: { id: string }): Promise<FeatureOutcome> =>
			id === '2'
				? w.tracker.removeSignal(id, 'go').then(() => ({ kind: 'nothing', waiting: left }))
				: w.tracker.removeSignal(id, 'go').then(() => second(id));
		await queue({ ...w.deps, build }, false);
		return w.refreshes.map((r) => r.waitingOnYou.items.filter((i) => i.kind === 'ticket'));
	}

	it('shows them as soon as the Feature ends, and drops them at the next poll, when it is no longer current', async () => {
		const shown = await afterSecond(() => Promise.resolve({ kind: 'nothing', waiting: [] }));
		// before Feature 2, after it, before Feature 4, after it, then two idle polls
		expect(shown).toEqual([[], [ticket], [], [], [], []]);
	});

	it("drops them when the next Feature fails, since they are no longer the last one's", async () => {
		const shown = await afterSecond(() => Promise.reject(new Error('boom')));
		expect(shown[3]).toEqual([]);
	});

	it('drops them when the next Feature pauses', async () => {
		const shown = await afterSecond(() =>
			Promise.resolve({ kind: 'paused', why: 'daily limit reached' })
		);
		expect(shown[3]).toEqual([]);
	});
});

describe('Waiting on you from a Tracker that has waitingOn', () => {
	function withWaiting() {
		const w = world();
		w.tracker.add({
			id: '10',
			title: 'Asks',
			assignees: ['ann'],
			signals: ['needsInfo'],
			children: ['11']
		});
		w.tracker.add({
			id: '12',
			title: 'Stuck',
			assignees: ['ann'],
			signals: ['human'],
			children: ['13']
		});
		w.tracker.add({
			id: '14',
			title: 'Theirs',
			assignees: ['bob'],
			signals: ['needsInfo'],
			children: ['15']
		});
		for (const id of ['11', '13', '15']) w.tracker.add({ id, title: `Ticket ${id}` });
		return w;
	}

	const asks = { kind: 'feature', id: '10', title: 'Asks', why: 'needs info' } as const;
	const stuck = { kind: 'feature', id: '12', title: 'Stuck', why: 'needs a person' } as const;

	it('lists the Features assigned to the person that carry needs info or needs a person, and no longer says the Tracker cannot list', async () => {
		const w = withWaiting();
		await queue(w.deps, true);
		expect(w.refreshes[0]?.waitingOnYou).toEqual({
			items: [
				{ ...asks, ticketCounts: { total: 1, closed: 0 } },
				{ ...stuck, ticketCounts: { total: 1, closed: 0 } }
			],
			trackerCannotList: false
		});
	});

	it("puts the last Feature's waiting Tickets after the Features", async () => {
		const w = withWaiting();
		w.buildWaiting([{ id: '3', title: 'Ticket 3', why: 'needs info' }]);
		await queue(w.deps, false);
		expect(w.refreshes[1]?.waitingOnYou).toEqual({
			items: [
				{ ...asks, ticketCounts: { total: 1, closed: 0 } },
				{ ...stuck, ticketCounts: { total: 1, closed: 0 } },
				{ kind: 'ticket', id: '3', title: 'Ticket 3', why: 'needs info', feature: '2' }
			],
			trackerCannotList: false
		});
	});

	it("reads each Feature's Signal from waitingOn, with no Tracker call per Feature", async () => {
		const w = withWaiting();
		const asked: string[] = [];
		const standing = w.tracker.standing;
		w.tracker.standing = (id) => {
			asked.push(id);
			return standing(id);
		};
		w.deps = { ...w.deps, build: () => Promise.resolve({ kind: 'nothing', waiting: [] }) };
		await queue(w.deps, true);
		expect(asked).toEqual([]);
	});

	it('says what went wrong when it fails, and still builds', async () => {
		const w = withWaiting();
		w.tracker.waitingOn = () => Promise.reject(new Error('the network went away'));
		expect(await queue(w.deps, true)).toBe(0);
		expect(w.lines).toContain('could not read what waits on ann: the network went away');
		expect(w.built).toEqual(['2']);
	});
});

describe('cannotClaim', () => {
	it('lets the person take a Feature assigned to them with the Go', async () => {
		const w = world();
		expect(await cannotClaim(w.deps, '2')).toBeNull();
	});

	it('reads the person in any case, as a Tracker does', async () => {
		const w = world();
		expect(await cannotClaim({ ...w.deps, person: 'ANN' }, '2')).toBeNull();
	});

	it('refuses a Feature assigned to someone else', async () => {
		const w = world();
		expect(await cannotClaim(w.deps, '6')).toBe(
			'#6 is not assigned to ann, so Nightjar leaves it alone. Assign it to ann first.'
		);
	});

	it('refuses a Feature without the Go', async () => {
		const w = world();
		expect(await cannotClaim(w.deps, '8')).toBe(
			'#8 does not carry the Go, so Nightjar leaves it alone. Give it the Go first.'
		);
	});

	it('refuses a Feature already carrying working, whether or not the Go is back', async () => {
		const w = world();
		await w.tracker.addSignal('2', 'working');
		const refusal =
			'#2 already carries the working Signal: another run is building it, or one stopped without clearing it. If none is running, take the Signal off and run again.';
		expect(await cannotClaim(w.deps, '2')).toBe(refusal);
		await w.tracker.removeSignal('2', 'go');
		expect(await cannotClaim(w.deps, '2')).toBe(refusal);
	});
});

describe('cannotClaim where the run reaches the other repos of its project', () => {
	const reach = () => ({ own: 'contoso/Fabrikam/app', others: true });
	function reaching() {
		const w = world();
		w.tracker.add({
			id: '20',
			title: 'No line',
			assignees: ['ann'],
			signals: ['go'],
			body: 'Words.'
		});
		return { ...w, deps: { ...w.deps, reach } };
	}

	it('lets the person take a Feature with no Repo line while none the Tracker holds names another repo', async () => {
		const w = reaching();
		expect(await cannotClaim(w.deps, '20')).toBeNull();
	});

	it('refuses a Feature with no Repo line while a Feature the Tracker holds names another repo, and takes that one', async () => {
		const w = reaching();
		w.tracker.add({
			id: '21',
			title: 'Elsewhere',
			assignees: ['ann'],
			signals: ['go'],
			body: '**Repo:** other'
		});
		expect(await cannotClaim(w.deps, '20')).toBe(
			'#20 is skipped: it has no `**Repo:**` line, and this run builds in more than one repo, so it does not guess which. Add a `**Repo:**` line naming the repo it builds in.'
		);
		expect(await cannotClaim(w.deps, '21')).toBeNull();
		// once that Feature no longer carries the Go, nothing the run holds names another repo
		await w.tracker.removeSignal('21', 'go');
		expect(await cannotClaim(w.deps, '20')).toBeNull();
	});
});

describe('a lone issue', () => {
	function loneWorld() {
		const w = world();
		w.tracker.add({ id: '20', title: 'Fix a typo', assignees: ['ann'], signals: ['go'] });
		// a Ticket of Feature #2 that carries the Go: its Feature owns it
		w.tracker.add({ id: '3', title: 'Ticket 3', assignees: ['ann'], signals: ['go'] });
		return w;
	}

	it('is built by --once and --watch in its place in the Queue, and its parent-owned Ticket is not', async () => {
		const w = loneWorld();
		await queue(w.deps, true);
		await queue(w.deps, true);
		await queue(w.deps, true);
		expect(w.built).toEqual(['2', '4', '20']);
	});

	it('is refused by nightjar <id> when it is a Ticket of a Feature, naming the Feature', async () => {
		const w = loneWorld();
		expect(await cannotClaim(w.deps, '3')).toBe(
			'#3 is a Ticket of #2, so that Feature owns it and Nightjar leaves it alone. Build #2 instead.'
		);
		expect(await cannotClaim(w.deps, '20')).toBeNull();
	});

	it('is listed by doctor with the Features it would build, marked as a lone issue', async () => {
		const w = loneWorld();
		await dryRun(w.deps);
		expect(w.lines).toEqual([
			'would build #2 Older',
			'would build #4 Later',
			'would build #20 Fix a typo (a lone issue)',
			'Not building',
			'  #3 Ticket 3: the Go is on Ticket #3; put it on its Feature, #2 (a run does not move it: the Tracker keeps no record of who gave the Go)',
			'  #6 Not mine: carries the Go but is assigned to @bob; a run of theirs builds it'
		]);
	});
});

// every dryRun of the default world also names #6, which carries the Go and is bob's
const NOT_MINE = [
	'Not building',
	'  #6 Not mine: carries the Go but is assigned to @bob; a run of theirs builds it'
];

describe('dryRun', () => {
	it('lists what it would build, and builds nothing', async () => {
		const w = world();
		await dryRun(w.deps);
		expect(w.lines).toEqual(['would build #2 Older', 'would build #4 Later', ...NOT_MINE]);
		expect(w.built).toEqual([]);
	});

	describe('Not building', () => {
		it('names a Feature with the Go that is assigned to nobody, and one assigned to someone else, each with its fix', async () => {
			const w = world();
			w.tracker
				.add({ id: '31', title: 'Child of 30' })
				.add({ id: '30', title: 'Nobody’s', signals: ['go'], children: ['31'] });
			await dryRun(w.deps);
			expect(w.lines).toEqual([
				'would build #2 Older',
				'would build #4 Later',
				'Not building',
				'  #6 Not mine: carries the Go but is assigned to @bob; a run of theirs builds it',
				'  #30 Nobody’s: carries the Go but is assigned to nobody; assign it to yourself'
			]);
			expect(w.built).toEqual([]);
		});

		it('names the Go on a Ticket, with the Feature to put it on', async () => {
			const w = world();
			w.tracker.add({ id: '40', title: 'Ticket 40', assignees: ['ann'], signals: ['go'] });
			w.tracker.add({ id: '41', title: 'Feature 41', assignees: ['ann'], children: ['40'] });
			await dryRun(w.deps);
			expect(w.lines).toContain(
				'  #40 Ticket 40: the Go is on Ticket #40; put it on its Feature, #41 (a run does not move it: the Tracker keeps no record of who gave the Go)'
			);
		});

		it('says what it cannot see when the Tracker cannot list the items carrying the Go', async () => {
			const w = world();
			const { carryingGo: _gone, ...older } = w.tracker;
			await dryRun({ ...w.deps, tracker: older });
			expect(w.lines).toEqual([
				'would build #2 Older',
				'would build #4 Later',
				'Not building',
				'  this Tracker cannot list the items that carry the Go and are not assigned to ann, so none of those is named here'
			]);
		});

		it('says nothing when every item with the Go is built', async () => {
			const w = world();
			w.tracker.items.delete('6');
			await dryRun(w.deps);
			expect(w.lines).toEqual(['would build #2 Older', 'would build #4 Later']);
		});
	});

	describe('with Explorations', () => {
		const waiting = (w: ReturnType<typeof world>) => {
			w.tracker.add({
				id: '10',
				title: 'Slow page',
				assignees: ['ann'],
				signals: ['explore'],
				at: '2026-10-30T09:00:00.000Z'
			});
			w.tracker.add({
				id: '11',
				title: 'Flaky test',
				assignees: ['ann'],
				signals: ['explore'],
				at: '2026-10-30T08:00:00.000Z'
			});
			// never run: carries the working Signal
			w.tracker.add({
				id: '12',
				title: 'Being explored',
				assignees: ['ann'],
				signals: ['explore', 'working']
			});
			w.tracker.add({ id: '13', title: 'Not mine', assignees: ['bob'], signals: ['explore'] });
		};

		it('lists the issues it would explore, oldest first and ahead of the Features', async () => {
			const w = world();
			waiting(w);
			await dryRun(w.deps);
			expect(w.lines).toEqual([
				'would explore #11 Flaky test',
				'would explore #10 Slow page',
				'would build #2 Older',
				'would build #4 Later',
				...NOT_MINE
			]);
		});

		it('says it has nothing to do only when nothing waits to be explored either', async () => {
			const w = world();
			await w.tracker.removeSignal('2', 'go');
			await w.tracker.removeSignal('4', 'go');
			await dryRun(w.deps);
			expect(w.lines).toEqual(['no Feature with the Go is assigned to ann', ...NOT_MINE]);
			w.lines.length = 0;
			waiting(w);
			await dryRun(w.deps);
			expect(w.lines.some((l) => l.startsWith('no Feature'))).toBe(false);
			expect(w.lines).toContain('would explore #11 Flaky test');
		});

		it('says explore: not supported for a Tracker that cannot find Explorations, and lists the Features', async () => {
			const w = world();
			waiting(w);
			const { explorations: _gone, ...older } = w.tracker;
			await dryRun({ ...w.deps, tracker: older });
			expect(w.lines).toEqual([
				'would build #2 Older',
				'would build #4 Later',
				...NOT_MINE,
				'explore: not supported'
			]);
		});

		it('does not say it of a Tracker that can', async () => {
			const w = world();
			await dryRun(w.deps);
			expect(w.lines).not.toContain('explore: not supported');
		});
	});
});

describe('--once with picks on every person’s issue', () => {
	const pick = (id: string, at: string) => ({
		id,
		kind: 'comment' as const,
		author: 'bea',
		body: 'A',
		at,
		trusted: true
	});
	const choices = [
		{ letter: 'A', label: 'Accept', consequence: 'It stays.', recommended: true },
		{ letter: 'B', label: 'Write', consequence: 'It is written.', recommended: false }
	];

	// Feature 30 with an open pull request holding one question per entry of `picks` (null: no pick yet) and `commits`; with `ownersNote`, Nightjar acts through a Nightjar App, and ann's Status note from before it says that
	let w = world();
	async function run(
		picks: readonly ({ id: string; at: string } | null)[],
		commits: OpenPull['commits'] = [],
		human = false,
		ownersNote?: string,
		handed?: { readonly logbook: Logbook; readonly note: string; readonly localHead?: string },
		headCommit?: string
	) {
		w = ownersNote === undefined ? world() : world({ app: true });
		await w.tracker.removeSignal('2', 'go');
		await w.tracker.removeSignal('4', 'go');
		w.tracker.add({ id: '30', title: 'Asked', assignees: ['ann'], children: ['31'] });
		w.tracker.add({ id: '31', title: 'Ticket 31' });
		if (ownersNote !== undefined)
			w.tracker.say('30', { author: 'ann', body: ownersNote, trusted: true });
		// a Review that leaves a person's issue gives the Feature needs a person
		if (human) await w.tracker.addSignal('30', 'human');
		if (handed !== undefined) {
			await w.tracker.statusNote('30', handed.note);
			w.deps = {
				...w.deps,
				logbook: handed.logbook,
				branchHead: () => Promise.resolve(handed.localHead)
			};
		}
		const asked: { id: string; asked: string }[] = [];
		const open: OpenPull = {
			pull: { id: 30, url: 'https://example.test/o/app/pull/30' },
			branch: branchFor('30', 'Asked'),
			body: `Nightjar built it.\n\n${featureMarker('30')}`,
			...(headCommit === undefined ? {} : { headCommit }),
			commits,
			changesRequested: []
		};
		w.deps = {
			...w.deps,
			feedback: {
				pulls: () => Promise.resolve([open]),
				answer: ({ id }, by) => {
					asked.push({ id, asked: by });
					return Promise.resolve({ kind: 'nothing', waiting: [] });
				},
				questions: () =>
					Promise.resolve(
						picks.map((p, n) => ({
							id: `comment:${String(n)}`,
							problem: 'Which?',
							choices,
							...(p === null ? {} : { pick: pick(p.id, p.at) })
						}))
					)
			}
		};
		await queue(w.deps, true);
		return asked;
	}

	const early = '2026-10-30T08:00:00Z';
	const late = '2026-10-30T09:00:00Z';

	it('ticks the Review step in the Status note once it reads the picks back', async () => {
		const steps = [
			{ cause: 'review' as const, issues: [0] },
			{ cause: 'tripwire' as const, tripwires: [{ file: 'package.json', content: 'a' }] }
		];
		const open = [
			{
				axis: 'spec' as const,
				text: 'Which?',
				path: 'README.md',
				fix: 'person' as const,
				question: 'comment:0'
			}
		];
		const logbook = memoryLogbook();
		logbook.write({
			kind: 'handed',
			feature: '30',
			at: early,
			to: 'human',
			why: 'its Review left issues',
			steps,
			open
		});
		const note = statusNoteText({
			state: 'waiting',
			sentence: 'Its Review left 1 issue for a person to settle.',
			steps: noteStepsOf(steps, { feature: '30', pull: 'https://example.test/o/app/pull/30' }),
			tickets: [],
			pull: null,
			next: null,
			earlier: [],
			logbook: { feature: '30', session: null }
		});
		const asked = await run([{ id: 'comment:7', at: late }], [], true, undefined, {
			logbook,
			note
		});

		expect(asked).toHaveLength(1);
		expect((w.tracker.note('30') ?? '').match(/[☐☑]/g)).toEqual(['☑', '☐']);
	});

	it('starts a round once every question has a pick, naming the last pick', async () => {
		const asked = await run([
			{ id: 'comment:7', at: early },
			{ id: 'comment:8', at: late }
		]);
		expect(asked).toEqual([{ id: '30', asked: 'comment:8' }]);
	});

	it('starts nothing while a question has no pick', async () => {
		expect(await run([{ id: 'comment:7', at: early }, null])).toEqual([]);
	});

	it('starts nothing on picks a Feedback commit is later than', async () => {
		const commits = [{ message: 'Answer\n\nFactory-Feedback: comment:7', at: late }];
		expect(await run([{ id: 'comment:7', at: early }], commits)).toEqual([]);
	});

	it('at the limit, says so once on a Feature its Review gave needs a person', async () => {
		const commits = [1, 2, 3, 4, 5].map((n) => ({
			message: `Answer\n\nFactory-Feedback: comment:${String(n)}\nFactory-Feedback-Asked: comment:${String(n)}`,
			at: early
		}));
		const limit = () =>
			w.tracker.said('30').filter((c) => c.includes('already done 5 rounds of changes'));
		expect(await run([{ id: 'comment:7', at: late }], commits, true)).toEqual([]);
		expect(limit()).toHaveLength(1);
		expect(limit()[0]).toContain('**Say if Nightjar should act on your picks in ');
		expect(withoutTermLinks(w.tracker.note('30') ?? '')).toContain(
			'Nightjar did not act on the Choices bea picked'
		);

		await queue(w.deps, true);
		expect(limit()).toHaveLength(1);
	});

	it("at the limit, names the pull request's head in the Status note, never this machine's branch, and none when the Code host gives none", async () => {
		const commits = [1, 2, 3, 4, 5].map((n) => ({
			message: `Answer\n\nFactory-Feedback: comment:${String(n)}\nFactory-Feedback-Asked: comment:${String(n)}`,
			at: early
		}));
		// a Build on this machine, whose branch is behind what a person pushed
		const atLimit = async (headCommit?: string) => {
			const logbook = memoryLogbook();
			const branch = branchFor('30', 'Asked');
			const built = { by: 'go', branch, base: 'main', workflow: null } as const;
			noteFor(logbook, '30', w.deps.now)({ kind: 'buildStarted', ...built });
			const note = `${STATUS_MARKER}\nAn older note.`;
			const handed = { logbook, note, localHead: 'aaaaaaa00000' };
			await run([{ id: 'comment:7', at: late }], commits, true, undefined, handed, headCommit);
			return w.tracker.note('30') ?? '';
		};

		const named = await atLimit('d7c8d4c9f0a1');
		expect(named).toContain('**Waiting on you:**');
		expect(named).toContain('\n\nWritten for `d7c8d4c`. ');

		const none = await atLimit();
		expect(none).toContain('**Waiting on you:**');
		expect(none).not.toContain('Written for');
	});

	it("at the limit, under a Nightjar App, reads the owner's Status note from before the App as saying so already", async () => {
		const commits = [1, 2, 3, 4, 5].map((n) => ({
			message: `Answer\n\nFactory-Feedback: comment:${String(n)}\nFactory-Feedback-Asked: comment:${String(n)}`,
			at: early
		}));
		const ownersNote = `${STATUS_MARKER}\nNightjar did not act on the Choices bea picked on https://example.test/o/app/pull/30, as its pull request has had its 5 automatic Feedback rounds.${FOOTER}`;
		expect(await run([{ id: 'comment:7', at: late }], commits, true, ownersNote)).toEqual([]);
		expect(w.tracker.said('30')).toEqual([ownersNote]);
	});
});

describe('dryRun with Publish', () => {
	it('lists a draft it would publish as it lists feedback it would answer, and publishes nothing', async () => {
		const w = world();
		const p = withPublish(w);
		w.tracker.add({ id: '20', title: 'Done 20', assignees: ['ann'] });
		const ready = await p.open('20');
		p.host.setChecks(await p.open('22'), { pending: true, failed: [] });
		await dryRun({
			...w.deps,
			...(w.deps.publish === undefined ? {} : { publish: w.deps.publish })
		});
		expect(w.lines).toEqual([
			'would build #2 Older',
			'would build #4 Later',
			`would publish #20 Done 20, on ${ready.url}`,
			...NOT_MINE
		]);
		expect(p.published).toEqual([]);
		expect(p.draftOf(ready)).toBe(true);
	});

	it('says it has nothing to do only when it has no draft to publish either', async () => {
		const w = world();
		const p = withPublish(w);
		await w.tracker.removeSignal('2', 'go');
		await w.tracker.removeSignal('4', 'go');
		w.tracker.add({ id: '20', title: 'Done 20', assignees: ['ann'] });
		const ready = await p.open('20');
		await dryRun({
			...w.deps,
			...(w.deps.publish === undefined ? {} : { publish: w.deps.publish })
		});
		expect(w.lines).toEqual([`would publish #20 Done 20, on ${ready.url}`, ...NOT_MINE]);
	});

	it('lists nothing to publish when the pass is off', async () => {
		const w = world();
		await dryRun(w.deps);
		expect(w.lines.some((l) => l.startsWith('would publish'))).toBe(false);
	});
});

describe('dryRun with the Conflict fix', () => {
	const dry = (w: ReturnType<typeof world>) =>
		dryRun({
			...w.deps,
			...(w.deps.conflicts === undefined ? {} : { conflicts: w.deps.conflicts }),
			...(w.deps.publish === undefined ? {} : { publish: w.deps.publish })
		});

	it('lists the one draft whose turn it is, and names each other as waiting for it', async () => {
		const w = world();
		const c = withConflicts(w);
		c.done('20');
		c.done('22');
		const first = await c.conflicting('20');
		const second = await c.conflicting('22');
		await dry(w);
		expect(w.lines.filter((l) => l.includes('resolve conflicts'))).toEqual([
			`would resolve conflicts on #20 Done 20, on ${first.url}`,
			`would wait to resolve conflicts on #22 Done 22, on ${second.url}, until ${first.url} is merged`
		]);
	});

	it('lists none to resolve while a clean pull request is there to merge first', async () => {
		const w = world();
		await w.tracker.removeSignal('2', 'go');
		await w.tracker.removeSignal('4', 'go');
		const c = withConflicts(w);
		c.done('20');
		c.done('22');
		const conflicting = await c.conflicting('20');
		const clean = await c.conflicting('22', 'no');
		await dry(w);
		expect(w.lines).toEqual([
			`would wait to resolve conflicts on #20 Done 20, on ${conflicting.url}, until ${clean.url} is merged`,
			...NOT_MINE
		]);
	});

	it('lists a conflicting draft ahead of a draft it would publish, and resolves nothing', async () => {
		const w = world();
		const c = withConflicts(w);
		c.done('20');
		c.done('22');
		const conflicting = await c.conflicting('20');
		const pass = publishPass(true, c.host);
		if (pass === null) throw new Error('the fake Code host cannot publish');
		w.deps = { ...w.deps, publish: pass };
		const body = `Nightjar built all of it.\n\n${featureMarker('22')}\n${publishMark({ complete: true, approved: true, tripwire: false })}`;
		const ready = await c.host.createDraft({
			title: 'Done',
			head: 'factory/22-done',
			base: 'main',
			body
		});
		c.host.setChecks(ready, { pending: false, failed: [] });
		await dry(w);
		expect(w.lines).toEqual([
			'would build #2 Older',
			'would build #4 Later',
			`would wait to resolve conflicts on #20 Done 20, on ${conflicting.url}, until ${ready.url} is merged`,
			`would publish #22 Done 22, on ${ready.url}`,
			...NOT_MINE
		]);
		expect(c.resolved).toEqual([]);
	});

	it('says it has nothing to do only when no draft conflicts either', async () => {
		const w = world();
		await w.tracker.removeSignal('2', 'go');
		await w.tracker.removeSignal('4', 'go');
		const c = withConflicts(w);
		c.done('20');
		await dry(w);
		expect(w.lines).toEqual(['no Feature with the Go is assigned to ann', ...NOT_MINE]);
		w.lines.length = 0;
		const conflicting = await c.conflicting('20');
		await dry(w);
		expect(w.lines).toEqual([
			`would resolve conflicts on #20 Done 20, on ${conflicting.url}`,
			...NOT_MINE
		]);
	});

	it('lists a draft whose Feature carries only a stray ready as it would one with no Signal', async () => {
		const w = world();
		await w.tracker.removeSignal('2', 'go');
		await w.tracker.removeSignal('4', 'go');
		const c = withConflicts(w);
		c.done('20', { signals: ['ready'] });
		const conflicting = await c.conflicting('20');
		await dry(w);
		expect(w.lines).toEqual([
			`would resolve conflicts on #20 Done 20, on ${conflicting.url}`,
			...NOT_MINE
		]);
	});

	it('leaves out a draft whose body carries the Conflict fix give-up mark', async () => {
		const w = world();
		await w.tracker.removeSignal('2', 'go');
		await w.tracker.removeSignal('4', 'go');
		const c = withConflicts(w);
		c.done('20');
		c.done('22');
		const given = await c.conflicting('20');
		const body = c.host.pulls.find((p) => p.id === given.id)?.body ?? '';
		await c.host.editBody(given, markConflictsHandedOver(body));
		const conflicting = await c.conflicting('22');
		await dry(w);
		expect(w.lines).toEqual([
			`would resolve conflicts on #22 Done 22, on ${conflicting.url}`,
			...NOT_MINE
		]);
	});

	it('leaves out a draft that does not conflict, or whose state is unknown, and one a person engaged', async () => {
		const w = world();
		const c = withConflicts(w);
		for (const id of ['20', '22', '24']) c.done(id);
		await c.conflicting('20', 'no');
		await c.conflicting('22', 'unknown');
		c.host.engage(await c.conflicting('24'));
		await dry(w);
		expect(w.lines.some((l) => l.includes('would resolve'))).toBe(false);
	});

	it('lists nothing to resolve when the pass is off', async () => {
		const w = world();
		await dryRun(w.deps);
		expect(w.lines.some((l) => l.startsWith('would resolve'))).toBe(false);
	});
});

describe('nightjar <id>', () => {
	it('reads the Queue and Waiting on you before it builds, the named Feature not in the Queue', async () => {
		const w = world();
		expect(await buildNamed(w.deps, '4')).toEqual({ kind: 'nothing', waiting: [] });
		expect(w.trail).toEqual(['refresh 2', 'build 4', 'refresh 2']);
		expect(w.refreshes[0]?.waitingOnYou).toEqual({ items: [], trackerCannotList: false });
	});

	it('names the Feature in the failed event', async () => {
		const w = world();
		w.failWith(new Error('boom'));
		expect(await buildNamed(w.deps, '4')).toBeNull();
		expect(w.happened).toContainEqual({
			kind: 'failed',
			feature: '4',
			title: 'Later',
			why: 'boom',
			startedAt: new Date(2026, 9, 30, 9).toISOString(),
			next: [
				'Fix what that names, in the repo or on the machine that ran Nightjar.',
				'Swap the label `needs-info` for `factory-go`. Nightjar then continues where it stopped.'
			],
			// a fault from nowhere Nightjar can place, and no git command's
			cause: 'unknown'
		});
	});

	describe('on a Rate limit', () => {
		const LIMIT = "GitHub's rate limit";
		const at = (minutes: number) => new Date(2026, 9, 30, 9, minutes);
		const epoch = (minutes: number) => Math.floor(at(minutes).getTime() / 1000);
		const pull = 'https://example.test/o/app/pull/7';
		// a build the limit stopped: it claimed the Feature, wrote nothing more, and owes the pause's writes
		const limitedBuild = (w: ReturnType<typeof world>, minutes = 45) => {
			const outcome: FeatureOutcome = {
				kind: 'paused',
				why: LIMIT,
				resetsAt: epoch(minutes),
				rateLimit: true,
				owed: {
					tickets: [{ id: '5', title: 'Ticket 5', state: 'built' }],
					session: 'session-1',
					pull
				}
			};
			w.deps = {
				...w.deps,
				build: async ({ id }) => {
					w.built.push(id);
					await w.tracker.addSignal(id, 'working');
					await w.tracker.removeSignal(id, 'go');
					return outcome;
				}
			};
		};
		// every sleep held until the spec wakes it, or the run stops
		const napping = (w: ReturnType<typeof world>) => {
			const naps: { ms: number; wake: () => void }[] = [];
			w.deps = {
				...w.deps,
				sleep: (ms, signal) =>
					new Promise<void>((wake) => {
						naps.push({ ms, wake });
						signal?.addEventListener('abort', () => wake(), { once: true });
					})
			};
			return naps;
		};

		it('waits until the reset, puts the Go back and sets the Status note to Paused, then ends on the pause', async () => {
			const w = world();
			limitedBuild(w);
			const naps = napping(w);
			let ended = false;
			const run = buildNamed(w.deps, '4').then((got) => {
				ended = true;
				return got;
			});
			await settle();
			expect(ended).toBe(false);
			expect(naps.map((n) => n.ms)).toEqual([45 * 60_000]);
			expect(w.lines).toContain(`paused until 09:45: ${LIMIT}`);
			// nothing written while the limit holds
			expect(w.tracker.signalsOf('4')).toEqual(['working']);
			expect(w.tracker.note('4')).toBeUndefined();
			naps[0]?.wake();
			const got = await run;
			expect(got).toMatchObject({ kind: 'paused', why: LIMIT, rateLimit: true });
			expect(featureExit(got)).toBe(1);
			expect(w.tracker.signalsOf('4')).toEqual(['go']);
			const note = w.tracker.note('4') ?? '';
			expect(note).toContain(`**Paused until ${untilText(at(45).toISOString())}:** ${LIMIT}.`);
			expect(note).toContain('- #5 Ticket 5: built');
			expect(w.tracker.said('4')).toEqual([]);
		});

		it('backs off for a minute when the limit gave no reset time', async () => {
			const w = world();
			const naps = napping(w);
			const secondary: FeatureOutcome = {
				kind: 'paused',
				why: "GitHub's secondary rate limit",
				rateLimit: true
			};
			w.deps = { ...w.deps, build: () => Promise.resolve(secondary) };
			const run = buildNamed(w.deps, '4');
			await settle();
			expect(naps.map((n) => n.ms)).toEqual([60_000]);
			naps[0]?.wake();
			await run;
		});

		it('waits again when the Tracker refuses the writes the pause owes, and keeps them owed', async () => {
			const w = world();
			limitedBuild(w);
			const naps = napping(w);
			const add = w.tracker.addSignal;
			w.tracker.addSignal = (id, signal) =>
				signal === 'go' && naps.length === 1
					? Promise.reject(new RateLimit(LIMIT, at(50).getTime()))
					: add(id, signal);
			const run = buildNamed(w.deps, '4');
			await settle();
			naps[0]?.wake();
			await settle();
			expect(naps.map((n) => n.ms)).toEqual([45 * 60_000, 50 * 60_000]);
			naps[1]?.wake();
			await run;
			expect(w.tracker.signalsOf('4')).toEqual(['go']);
			expect(w.tracker.note('4')).toMatch(/\n\*\*Paused(?: until [^*\n]+)?:\*\* /);
		});

		it('ends the wait on a stop, and writes nothing', async () => {
			const w = world();
			limitedBuild(w);
			const naps = napping(w);
			const run = buildNamed(w.deps, '4');
			await settle();
			expect(naps).toHaveLength(1);
			w.stop.abort();
			const got = await run;
			expect(got).toMatchObject({ kind: 'paused', rateLimit: true });
			expect(w.tracker.signalsOf('4')).toEqual(['working']);
			expect(w.tracker.note('4')).toBeUndefined();
		});

		it('still ends at once on the daily limit, with no wait and no writes', async () => {
			const w = world();
			const naps = napping(w);
			const daily: FeatureOutcome = { kind: 'paused', why: 'the daily limit was reached' };
			w.deps = { ...w.deps, build: () => Promise.resolve(daily) };
			const got = await buildNamed(w.deps, '4');
			expect(got).toEqual(daily);
			expect(naps).toEqual([]);
			expect(w.tracker.note('4')).toBeUndefined();
		});

		it('ends a build that throws a Rate limit as a pause too, once the wait is over', async () => {
			const w = world();
			const naps = napping(w);
			w.deps = {
				...w.deps,
				build: () => Promise.reject(new RateLimit(LIMIT, at(45).getTime()))
			};
			const run = buildNamed(w.deps, '4');
			await settle();
			expect(naps.map((n) => n.ms)).toEqual([45 * 60_000]);
			naps[0]?.wake();
			expect(await run).toMatchObject({ kind: 'paused', rateLimit: true });
			expect(w.happened.filter((h) => h.kind === 'failed')).toEqual([]);
			expect(w.tracker.signalsOf('4')).toEqual(['go']);
		});
	});
});

describe('the exit code of nightjar <id>', () => {
	const pull = { id: 7, url: 'https://code.example/pull/7' };

	it('is 0 for a Feature handed to a person after a push a person beat', () => {
		expect(featureExit({ kind: 'diverged', side: 'factory/4-x-attempt-push' })).toBe(0);
		expect(
			revisitExit({ kind: 'diverged', pull, round: 1, side: 'factory/4-x-attempt-push', usd: 1 })
		).toBe(0);
	});

	it('is 0 for a pull request opened or nothing to build, and 1 for a run that went no further', () => {
		expect(featureExit({ kind: 'nothing', waiting: [] })).toBe(0);
		expect(featureExit({ kind: 'paused', why: 'the daily limit was reached' })).toBe(1);
		expect(featureExit({ kind: 'stopped' })).toBe(1);
		expect(featureExit(null)).toBe(1);
	});

	it('is 1 for a Pull-check fix whose push faulted', () => {
		const faulted: PullFixOutcome = {
			kind: 'faulted',
			pull,
			round: 1,
			fault: new Error('x'),
			title: 'T',
			usd: 1
		};
		expect(revisitExit(faulted)).toBe(1);
	});
});

describe('nightjar <id> with the Pull-check pass', () => {
	it("fixes that Feature's red draft, not another Feature's, even when an older one is red", async () => {
		const w = world();
		const d = withDrafts(w);
		d.done('20');
		d.done('22');
		await d.open('20');
		await d.open('22');
		const got = await fixNamed(w.deps, '22');
		expect(got).toMatchObject({ kind: 'fixed' });
		expect(d.fixed).toEqual(['22']);
		expect(w.built).toEqual([]);
		expect(got === null ? 1 : revisitExit(got)).toBe(0);
	});

	it('leaves the Feature to be built as today when it has no red draft', async () => {
		const w = world();
		const d = withDrafts(w);
		d.done('20');
		await d.open('20', { pending: false, failed: [] });
		d.done('22');
		await d.open('22');
		expect(await fixNamed(w.deps, '20')).toBeNull();
		expect(await fixNamed(w.deps, '4')).toBeNull();
		expect(d.fixed).toEqual([]);
	});

	it('leaves the Feature to be built when the round skipped its draft', async () => {
		const w = world();
		const d = withDrafts(w);
		d.done('20');
		await d.open('20');
		d.fixWith(() => Promise.resolve({ kind: 'skipped', why: 'nothing to resume' }));
		expect(await fixNamed(w.deps, '20')).toBeNull();
	});

	it('exits 1, saying why, when the daily limit holds the round back', async () => {
		const w = world();
		const d = withDrafts(w);
		d.done('20');
		await d.open('20');
		d.fixWith(() => Promise.resolve({ kind: 'paused', why: 'the daily limit was reached' }));
		const got = await fixNamed(w.deps, '20');
		expect(got === null ? 0 : revisitExit(got)).toBe(1);
		expect(w.lines).toContain('the daily limit was reached');
	});

	it('does nothing when the pass is off', async () => {
		const w = world();
		const d = withDrafts(w);
		d.done('20');
		await d.open('20');
		const { pullChecks: _off, ...off } = w.deps;
		expect(await fixNamed(off, '20')).toBeNull();
		expect(d.fixed).toEqual([]);
	});

	it('waits out a Rate limit on the round, takes working off, and exits 1', async () => {
		const w = world();
		const s = slotted(w, 1);
		const d = withDrafts(w);
		d.done('20');
		await d.open('20');
		d.fixWith(async () => {
			await w.tracker.addSignal('20', 'working');
			throw new RateLimit("GitHub's rate limit", new Date(2026, 9, 30, 9, 45).getTime());
		});
		let ended = false;
		const run = fixNamed(w.deps, '20').then((got) => {
			ended = true;
			return got;
		});
		await settle();
		expect(ended).toBe(false);
		expect(s.naps.map((n) => n.ms)).toEqual([45 * 60_000]);
		expect(w.tracker.signalsOf('20')).toEqual(['working']);
		s.naps[0]?.wake();
		const got = await run;
		expect(got).toMatchObject({ kind: 'paused', rateLimit: true });
		expect(got === null ? 0 : revisitExit(got)).toBe(1);
		expect(w.tracker.signalsOf('20')).toEqual([]);
		expect(w.tracker.said('20')).toEqual([]);
	});
});

describe('queue on a Rate limit in a revisit pass, Publish or a read of its own', () => {
	const LIMIT = "GitHub's rate limit";
	const at = (minutes: number) => new Date(2026, 9, 30, 9, minutes);
	const limit = () => new RateLimit(LIMIT, at(45).getTime());
	const bodyOf = (d: ReturnType<typeof withDrafts>, pull: { id: number }) =>
		d.host.pulls.find((p) => p.id === pull.id)?.body ?? '';
	// the Slots end once the run is stopped: what the run holds is let go
	const finish = async (
		w: ReturnType<typeof world>,
		s: ReturnType<typeof slotted>,
		run: Promise<number>
	) => {
		s.stop.abort();
		for (const id of s.running()) await s.end(id);
		await run;
		expect(w.lines.filter((l) => l.includes('stopped on a fault'))).toEqual([]);
	};

	it('pauses on a Rate limit in a Pull-check fix: no give-up mark, no Signal, and the fix runs again after the pause', async () => {
		const w = world();
		const s = slotted(w, 1);
		const d = withDrafts(w);
		d.done('20');
		const pull = await d.open('20');
		const before = bodyOf(d, pull);
		const pushed = d.host.pushes.length;
		const pass = w.deps.pullChecks;
		if (pass === undefined) throw new Error('no Pull-check pass');
		let refused = false;
		w.deps = {
			...w.deps,
			pullChecks: {
				...pass,
				fix: async (red, say, portEnv) => {
					if (refused) return pass.fix(red, say, portEnv);
					refused = true;
					// the round claimed the Feature before the limit refused it
					await w.tracker.addSignal('20', 'working');
					throw limit();
				}
			}
		};
		const run = queue(w.deps, false);
		await settle();
		expect(s.naps.map((n) => n.ms)).toEqual([45 * 60_000]);
		expect(w.lines).toContain(`paused until 09:45: ${LIMIT}`);
		expect(w.doing.at(-1)).toEqual({ kind: 'paused', why: LIMIT, until: at(45).toISOString() });
		// nothing written, and no Slot takes work: not the Feature's build either
		expect(w.tracker.signalsOf('20')).toEqual(['working']);
		expect(bodyOf(d, pull)).toBe(before);
		expect(handedOver(bodyOf(d, pull))).toBe(false);
		expect(s.running()).toEqual([]);
		expect(w.happened.filter((h) => h.kind === 'failed')).toEqual([]);
		s.naps[0]?.wake();
		await settle();
		// working is off before any Slot takes work, no Go is put on a Feature that was never given one, and the draft is fixed again
		expect(w.tracker.signalsOf('20')).toEqual([]);
		expect(w.tracker.note('20')).toBeUndefined();
		expect(w.tracker.said('20')).toEqual([]);
		expect(w.trail.filter((t) => t.startsWith('fix'))).toEqual(['fix 20']);
		expect(d.host.pushes.length).toBe(pushed + 1);
		expect(s.running()).toEqual(['2']);
		await finish(w, s, run);
	});

	it('pauses on a Pull-check fix that ended as a Rate limit pause, and takes the draft again', async () => {
		const w = world();
		const s = slotted(w, 1);
		const d = withDrafts(w);
		d.done('20');
		await d.open('20');
		let refused = false;
		d.fixWith(async (red) => {
			if (!refused) {
				refused = true;
				return {
					kind: 'paused',
					why: LIMIT,
					resetsAt: Math.floor(at(45).getTime() / 1000),
					rateLimit: true
				};
			}
			await d.host.push(`/work/${red.feature}`, red.draft.branch);
			return { kind: 'fixed', pull: red.draft.pull, round: 1, summary: 'Fixed.', usd: 1 };
		});
		const run = queue(w.deps, false);
		await settle();
		expect(s.naps.map((n) => n.ms)).toEqual([45 * 60_000]);
		// a pause that is a Rate limit's posts no comment, as another pause's does on a Tracker with no Status note
		expect(w.tracker.said('20')).toEqual([]);
		s.naps[0]?.wake();
		await settle();
		expect(d.fixed).toEqual(['20', '20']);
		await finish(w, s, run);
	});

	it('pauses on a Rate limit in a Conflict fix: no give-up mark, no Signal, and the fix runs again after the pause', async () => {
		const w = world();
		const s = slotted(w, 1);
		const c = withConflicts(w);
		c.done('22');
		const pull = await c.conflicting('22');
		const before = bodyOf(c, pull);
		const pass = w.deps.conflicts;
		if (pass === undefined) throw new Error('no Conflict fix pass');
		let refused = false;
		w.deps = {
			...w.deps,
			conflicts: {
				...pass,
				fix: async (conflicting, say, portEnv) => {
					if (refused) return pass.fix(conflicting, say, portEnv);
					refused = true;
					await w.tracker.addSignal('22', 'working');
					throw limit();
				}
			}
		};
		const run = queue(w.deps, false);
		await settle();
		expect(s.naps.map((n) => n.ms)).toEqual([45 * 60_000]);
		expect(w.tracker.signalsOf('22')).toEqual(['working']);
		expect(bodyOf(c, pull)).toBe(before);
		expect(conflictsHandedOver(bodyOf(c, pull))).toBe(false);
		expect(s.running()).toEqual([]);
		s.naps[0]?.wake();
		await settle();
		expect(w.tracker.signalsOf('22')).toEqual([]);
		expect(c.resolved).toEqual(['22']);
		expect(w.tracker.said('22')).toEqual([]);
		await finish(w, s, run);
	});

	it('pauses on a Rate limit while publishing, and publishes the draft after the pause', async () => {
		const w = world();
		const s = slotted(w, 1);
		const p = withPublish(w);
		const pull = await p.open('20');
		const pass = w.deps.publish;
		if (pass === undefined) throw new Error('no Publish pass');
		let refused = false;
		w.deps = {
			...w.deps,
			publish: {
				...pass,
				publish: async (draft) => {
					if (!refused) {
						refused = true;
						throw new RateLimit(LIMIT);
					}
					await pass.publish(draft);
				}
			}
		};
		const run = queue(w.deps, false);
		await settle();
		expect(s.naps.map((n) => n.ms)).toEqual([60_000]);
		expect(p.draftOf(pull)).toBe(true);
		expect(s.running()).toEqual([]);
		// the failure that keeps a draft off for the run is not said
		expect(w.lines.filter((l) => l.startsWith('could not publish'))).toEqual([]);
		s.naps[0]?.wake();
		await settle();
		expect(p.draftOf(pull)).toBe(false);
		expect(w.lines).toContain(`published ${pull.url}`);
		await finish(w, s, run);
	});

	it("pauses on a Rate limit in the Tracker's read of the Queue, with nothing owed or written when it ends", async () => {
		const w = world();
		const s = slotted(w, 1);
		const read = w.tracker.assignedFeatures;
		let refused = false;
		w.tracker.assignedFeatures = (person) => {
			if (refused) return read(person);
			refused = true;
			return Promise.reject(limit());
		};
		const run = queue(w.deps, false);
		await settle();
		expect(s.naps.map((n) => n.ms)).toEqual([45 * 60_000]);
		expect(w.lines).toContain(`paused until 09:45: ${LIMIT}`);
		expect(w.lines.filter((l) => l.includes(LIMIT) && !l.startsWith('paused'))).toEqual([]);
		expect(s.running()).toEqual([]);
		s.naps[0]?.wake();
		await settle();
		// no Feature was owed a write: the oldest is built as it would have been, the other keeps its Go
		expect(w.tracker.signalsOf('2')).toEqual([]);
		expect(w.tracker.signalsOf('4')).toEqual(['go']);
		expect(w.tracker.note('2')).toBeUndefined();
		expect(w.tracker.said('2')).toEqual([]);
		expect(s.running()).toEqual(['2']);
		await finish(w, s, run);
	});

	it("pauses on a Rate limit in the Code host's read of the drafts", async () => {
		const w = world();
		const s = slotted(w, 1);
		const d = withDrafts(w);
		d.done('20');
		await d.open('20');
		const pass = w.deps.pullChecks;
		if (pass === undefined) throw new Error('no Pull-check pass');
		let refused = false;
		w.deps = {
			...w.deps,
			pullChecks: {
				...pass,
				drafts: () => {
					if (refused) return pass.drafts();
					refused = true;
					return Promise.reject(limit());
				}
			}
		};
		const run = queue(w.deps, false);
		await settle();
		expect(s.naps.map((n) => n.ms)).toEqual([45 * 60_000]);
		expect(w.lines.filter((l) => l.startsWith('could not read'))).toEqual([]);
		expect(s.running()).toEqual([]);
		s.naps[0]?.wake();
		await settle();
		expect(s.running()).toEqual(['2']);
		await finish(w, s, run);
	});

	it('--once waits out a Rate limit in a read of its own, then exits 1 having built nothing', async () => {
		const w = world();
		const s = slotted(w, 1);
		const read = w.tracker.assignedFeatures;
		let refused = false;
		w.tracker.assignedFeatures = (person) => {
			if (refused) return read(person);
			refused = true;
			return Promise.reject(limit());
		};
		let returned: number | null = null;
		const run = queue(w.deps, true).then((code) => (returned = code));
		await settle();
		expect(returned).toBeNull();
		expect(s.naps.map((n) => n.ms)).toEqual([45 * 60_000]);
		s.naps[0]?.wake();
		await run;
		expect(returned).toBe(1);
		expect(w.built).toEqual([]);
		expect(w.tracker.signalsOf('2')).toEqual(['go']);
	});

	it('says another fault of a read, and goes on, as before', async () => {
		const w = world();
		const d = withDrafts(w);
		d.done('20');
		await d.open('20');
		w.deps = {
			...w.deps,
			pullChecks: {
				drafts: () => Promise.reject(new Error('the Code host is down')),
				fix: () => Promise.reject(new Error('never'))
			}
		};
		await queue(w.deps, false);
		expect(w.built).toEqual(['2', '4']);
		expect(w.lines.some((l) => l.includes('the Code host is down'))).toBe(true);
	});
});

// Draft pull requests on a fake Code host whose Pull checks, Review mark and people a spec plays, with the Publish pass over it.
// `owner`: the owner a Nightjar App acts for, as `Tracker.owner` names them
function withPublish(w: ReturnType<typeof world>, owner?: string) {
	const host = new FakeCodeHost();
	const pass = publishPass(true, host, undefined, owner);
	if (pass === null) throw new Error('the fake Code host cannot publish');
	const published: string[] = [];
	// minutes after the newest pull request opened; the fake has its own clock
	let minutes = 0;
	const clock = () => {
		const opened = Math.max(0, ...host.pulls.map((p) => Date.parse(p.openedAt)));
		return new Date(opened + minutes * 60_000);
	};
	w.deps = {
		...w.deps,
		now: clock,
		publish: {
			...pass,
			publish: async (draft) => {
				w.trail.push(`publish ${String(draft.pull.id)}`);
				published.push(draft.pull.url);
				await pass.publish(draft);
			}
		}
	};
	const open = async (
		feature: string,
		{
			mark = { complete: true, approved: true, tripwire: false },
			checks = { pending: false, failed: [] },
			ran = true
		}: {
			mark?: PublishMark | null;
			checks?: PullChecks;
			// whether any Pull check ran on the head commit
			ran?: boolean;
		} = {}
	) => {
		const branch = `factory/${feature}-done`;
		await host.push(`/work/${branch}`, branch);
		const marked = mark === null ? '' : `\n${publishMark(mark)}`;
		const body = `Nightjar built all of it.\n\n${featureMarker(feature)}${marked}`;
		const pull = await host.createDraft({ title: 'Done', head: branch, base: 'main', body });
		host.setChecks(pull, checks, ran);
		return pull;
	};
	const draftOf = (pull: { id: number }) => host.pulls.find((p) => p.id === pull.id)?.draft;
	return {
		host,
		open,
		published,
		draftOf,
		later: (m: number) => {
			minutes = m;
		}
	};
}

describe("queue --watch with Publish under a Nightjar App: the owner's review (docs/adr/0051)", () => {
	it('asks the owner for a review of the draft it published', async () => {
		const w = world({ app: true });
		const p = withPublish(w, 'ann');
		const pull = await p.open('20');
		await queue(w.deps, false);
		expect(p.draftOf(pull)).toBe(false);
		expect(p.host.reviewRequests).toEqual([{ pull: pull.id, reviewer: 'ann' }]);
	});

	it('asks nobody of a draft the owner opened before the App, as GitHub refuses a request to its author, and asks of the one the App opened', async () => {
		const w = world({ app: true });
		const logbook = memoryLogbook();
		w.deps = { ...w.deps, logbook };
		const p = withPublish(w, 'ann');
		const before = await p.open('20');
		p.host.openedBy(before, 'Ann');
		const after = await p.open('30');
		p.host.openedBy(after, 'nightjar-ann[bot]');
		await queue(w.deps, false);
		expect([p.draftOf(before), p.draftOf(after)]).toEqual([false, false]);
		expect(p.host.reviewRequests).toEqual([{ pull: after.id, reviewer: 'ann' }]);
		expect(w.lines.filter((l) => l.includes('could not ask'))).toEqual([]);
		expect(logbook.all().filter((e) => e.kind === 'reviewRequestFailed')).toEqual([]);
	});

	it('asks nobody without an App', async () => {
		const w = world();
		const p = withPublish(w);
		const pull = await p.open('20');
		await queue(w.deps, false);
		expect(p.draftOf(pull)).toBe(false);
		expect(p.host.reviewRequests).toEqual([]);
	});

	it('has no review to ask on a Code host that cannot ask, or with no owner', () => {
		const host = new FakeCodeHost();
		const { requestReview: _gone, ...older } = host;
		expect(publishPass(true, older, undefined, 'ann')?.review).toBeUndefined();
		expect(publishPass(true, host, undefined, 'ann')?.review).toBeDefined();
		expect(publishPass(true, host)?.review).toBeUndefined();
	});

	it('says a refusal and writes it to the Feature’s Logbook, and the draft stays published', async () => {
		const w = world({ app: true });
		const logbook = memoryLogbook();
		w.deps = { ...w.deps, logbook };
		const p = withPublish(w, 'ann');
		p.host.refuseReviews = 'Review cannot be requested from pull request author';
		const pull = await p.open('20');
		await queue(w.deps, false);
		expect(p.draftOf(pull)).toBe(false);
		expect(w.lines).toContain(
			`#20: could not ask ann to review ${pull.url}: Review cannot be requested from pull request author`
		);
		expect(logbook.all().filter((e) => e.kind === 'reviewRequestFailed')).toMatchObject([
			{
				feature: '20',
				reviewer: 'ann',
				when: 'published',
				why: 'Review cannot be requested from pull request author'
			}
		]);
		// no fault: the Features are built after it
		expect(w.built).toEqual(['2', '4']);
	});
});

describe('queue --watch with Publish', () => {
	it('publishes a draft whose Feature was complete, whose last Review approved and whose Pull checks finished green, before it takes the next Feature', async () => {
		const w = world();
		const p = withPublish(w);
		const pull = await p.open('20');
		await queue(w.deps, false);
		expect(p.draftOf(pull)).toBe(false);
		expect(w.lines).toContain(`published ${pull.url}`);
		expect(work(w.trail)).toEqual([`publish ${String(pull.id)}`, 'build 2', 'build 4']);
	});

	it('publishes the oldest first, and the next before any Feature', async () => {
		const w = world();
		const p = withPublish(w);
		const first = await p.open('20');
		const second = await p.open('22');
		await queue(w.deps, false);
		expect(p.published).toEqual([first.url, second.url]);
		expect(work(w.trail).slice(2)).toEqual(['build 2', 'build 4']);
	});

	it('looks again on each idle tick, so a draft whose Pull checks finish while nothing is queued is published', async () => {
		const w = world();
		await w.tracker.removeSignal('2', 'go');
		await w.tracker.removeSignal('4', 'go');
		const p = withPublish(w);
		const pull = await p.open('20', { checks: { pending: true, failed: [] } });
		const { sleep } = w.deps;
		w.deps = {
			...w.deps,
			sleep: (ms, signal) => {
				p.host.setChecks(pull, { pending: false, failed: [] });
				return sleep(ms, signal);
			}
		};
		await queue(w.deps, false);
		expect(p.draftOf(pull)).toBe(false);
	});

	it.each([
		['a partial Feature', { mark: { complete: false, approved: true, tripwire: false } }],
		[
			'a last Review that said changes',
			{ mark: { complete: true, approved: false, tripwire: false } }
		],
		['a Tripwire that holds', { mark: { complete: true, approved: true, tripwire: true } }],
		['a body with no mark', { mark: null }],
		['Pull checks still running', { checks: { pending: true, failed: [] } }],
		['Pull checks that finished red', { checks: { pending: false, failed: [FAILURE] } }]
	] as const)('leaves a draft with %s as it is', async (_name, over) => {
		const w = world();
		const p = withPublish(w);
		const pull = await p.open('20', over);
		await queue(w.deps, false);
		expect(p.draftOf(pull)).toBe(true);
		expect(p.published).toEqual([]);
		expect(w.built).toEqual(['2', '4']);
	});

	it('leaves a draft a person engaged with, pushed to or closed as it is', async () => {
		const w = world();
		const p = withPublish(w);
		const engaged = await p.open('20');
		p.host.engage(engaged);
		const pushed = await p.open('22');
		p.host.pushedByPerson(pushed);
		const closed = await p.open('24');
		p.host.close(closed);
		await queue(w.deps, false);
		expect(p.published).toEqual([]);
		expect(p.draftOf(engaged)).toBe(true);
		expect(p.draftOf(pushed)).toBe(true);
	});

	it('waits for Pull checks the Code host has not registered until 10 minutes after the pull request opened, then takes none as green', async () => {
		const w = world();
		const p = withPublish(w);
		const pull = await p.open('20', { ran: false });
		p.later(9);
		const seen: (boolean | undefined)[] = [];
		const { sleep } = w.deps;
		w.deps = {
			...w.deps,
			sleep: (ms, signal) => {
				seen.push(p.draftOf(pull));
				p.later(10);
				return sleep(ms, signal);
			}
		};
		await queue(w.deps, false);
		expect(seen[0]).toBe(true);
		expect(p.draftOf(pull)).toBe(false);
	});

	it('does not wait when Pull checks ran and finished green', async () => {
		const w = world();
		const p = withPublish(w);
		const pull = await p.open('20');
		p.later(0);
		await queue(w.deps, false);
		expect(p.draftOf(pull)).toBe(false);
	});

	it('publishes with the Pull-check pass off, which it needs no part of', async () => {
		const w = world();
		const p = withPublish(w);
		const pull = await p.open('20');
		expect(w.deps.pullChecks).toBeUndefined();
		await queue(w.deps, false);
		expect(p.draftOf(pull)).toBe(false);
	});

	it('publishes nothing under --once', async () => {
		const w = world();
		const p = withPublish(w);
		const pull = await p.open('20');
		await queue(w.deps, true);
		expect(p.draftOf(pull)).toBe(true);
		expect(w.built).toEqual(['2']);
	});

	it('publishes a pull request once, and never makes it a draft again', async () => {
		const w = world();
		const p = withPublish(w);
		const pull = await p.open('20');
		await queue(w.deps, false);
		expect(w.sleeps.length).toBe(2);
		expect(p.published).toEqual([pull.url]);
		expect(p.draftOf(pull)).toBe(false);
	});

	it('goes on to the Queue when publishing stops on a fault, saying so, and does not try that pull request again in the run', async () => {
		const w = world();
		const p = withPublish(w);
		const pull = await p.open('20');
		let tries = 0;
		const { publish } = w.deps;
		if (publish === undefined) throw new Error('no publish pass');
		w.deps = {
			...w.deps,
			publish: {
				...publish,
				publish: () => {
					tries += 1;
					return Promise.reject(new Error('the Code host is down'));
				}
			}
		};
		await queue(w.deps, false);
		expect(tries).toBe(1);
		expect(p.draftOf(pull)).toBe(true);
		expect(w.built).toEqual(['2', '4']);
		expect(
			w.lines.some((l) => l.includes(`could not publish ${pull.url}: the Code host is down`))
		).toBe(true);
	});

	it('goes on to the Queue when the Code host cannot list the drafts, saying so', async () => {
		const w = world();
		w.deps = {
			...w.deps,
			publish: {
				drafts: () => Promise.reject(new Error('the Code host is down')),
				publish: () => Promise.reject(new Error('never'))
			}
		};
		await queue(w.deps, false);
		expect(w.built).toEqual(['2', '4']);
		expect(w.lines.some((l) => l.includes('the Code host is down'))).toBe(true);
	});
});

describe('queue --watch with Publish and the Pull-check pass', () => {
	// both passes over one Code host
	function both(w: ReturnType<typeof world>) {
		const p = withPublish(w);
		const fixed: string[] = [];
		w.deps = {
			...w.deps,
			pullChecks: {
				drafts: p.host.nightjarDrafts,
				fix: (red) => {
					fixed.push(red.feature);
					return Promise.resolve({ kind: 'skipped', why: 'a spec' });
				}
			}
		};
		return { ...p, fixed };
	}

	it('still fixes a pull request Nightjar published when its Pull checks go red', async () => {
		const w = world();
		const p = both(w);
		w.tracker.add({ id: '20', title: 'Done 20', assignees: ['ann'] });
		const pull = await p.open('20');
		const { sleep } = w.deps;
		w.deps = {
			...w.deps,
			sleep: (ms, signal) => {
				p.host.setChecks(pull, { pending: false, failed: [FAILURE] });
				return sleep(ms, signal);
			}
		};
		await queue(w.deps, false);
		expect(p.draftOf(pull)).toBe(false);
		expect(p.fixed).toEqual(['20']);
	});

	it('stops once a person engages with it', async () => {
		const w = world();
		const p = both(w);
		w.tracker.add({ id: '20', title: 'Done 20', assignees: ['ann'] });
		const pull = await p.open('20');
		const { sleep } = w.deps;
		w.deps = {
			...w.deps,
			sleep: (ms, signal) => {
				p.host.engage(pull);
				p.host.setChecks(pull, { pending: false, failed: [FAILURE] });
				return sleep(ms, signal);
			}
		};
		await queue(w.deps, false);
		expect(p.fixed).toEqual([]);
	});

	it('leaves a pull request a person marked ready alone, red or not', async () => {
		const w = world();
		const p = both(w);
		w.tracker.add({ id: '20', title: 'Done 20', assignees: ['ann'] });
		const pull = await p.open('20', { checks: { pending: false, failed: [FAILURE] } });
		p.host.markReady(pull);
		await queue(w.deps, false);
		expect(p.fixed).toEqual([]);
		expect(p.published).toEqual([]);
	});
});

describe('publishPass', () => {
	it('is there when factory.json sets publish and the Code host can publish and list its drafts', () => {
		expect(publishPass(true, new FakeCodeHost())).not.toBeNull();
	});

	it('is off when factory.json leaves publish out or off', () => {
		expect(publishPass(undefined, new FakeCodeHost())).toBeNull();
		expect(publishPass(false, new FakeCodeHost())).toBeNull();
	});

	it('is off over a Code host without publish or without nightjarDrafts', () => {
		const { publish: _no, ...noPublish } = new FakeCodeHost();
		expect(publishPass(true, noPublish)).toBeNull();
		const { nightjarDrafts: _gone, ...noDrafts } = new FakeCodeHost();
		expect(publishPass(true, noDrafts)).toBeNull();
	});
});

describe('the Stranded Features', () => {
	const HEADLINE =
		'<!-- nightjar:why the run that took this Feature at 14:14 UTC ended without an outcome. -->';

	// Feature #10, which a run on this machine took for a Feedback round at 14:14 and a person stopped, then the process ended before it let the Feature go
	async function strandedWorld(
		signals: readonly Signal[],
		o: {
			readonly note?: 'building' | 'waiting';
			readonly assignees?: readonly string[];
			// the entries the run logged; the run's own by default
			readonly entries?: readonly (Decision & Place)[];
			// a Nightjar App acts for ann, who wrote the note as herself before the App (docs/adr/0051)
			readonly app?: true;
		} = {}
	) {
		const w = world(o.app === true ? { app: true } : {});
		w.tracker.add({
			id: '10',
			title: 'Dropped',
			assignees: o.assignees ?? ['ann'],
			signals,
			children: ['11']
		});
		w.tracker.add({ id: '11', title: 'Ticket 11' });
		if (o.note !== undefined) {
			const body = statusNoteText({
				state: o.note,
				sentence: 'Nightjar is building this Feature again, for a request for changes.',
				tickets: [],
				pull: null,
				next: null,
				earlier: [],
				logbook: { feature: '10', session: null }
			});
			if (o.app === true) w.tracker.say('10', { author: 'ann', body, trusted: true });
			else await w.tracker.statusNote('10', body);
		}
		const logbook = memoryLogbook();
		const entries = o.entries ?? [
			{
				kind: 'buildStarted',
				by: 'feedback',
				asked: 'r1',
				branch: 'factory/10-dropped',
				workflow: null
			},
			{ kind: 'signal', signal: 'working', on: true, pid: 4242 },
			{ kind: 'feedbackRound', end: 'stopped', answered: [], left: [], session: 's-1' }
		];
		entries.forEach((d: Decision & Place, i) => {
			logbook.write({ at: `2026-12-03T14:${String(13 + i)}:00.000Z`, feature: '10', ...d });
		});
		const live = new Set<number>();
		const pushed = { branch: false };
		// the Signals #10 carried when each Feature's build began
		const atBuild: (readonly Signal[])[] = [];
		const deps: QueueDeps = {
			...w.deps,
			logbook,
			signals: DEFAULT_SIGNAL_NAMES,
			alive: (pid) => live.has(pid),
			// this run's own pid, fixed so no spec reads the host's
			pid: 1,
			branchPushed: () => Promise.resolve(pushed.branch),
			build: (feature, say, portEnv) => {
				atBuild.push(w.tracker.signalsOf('10'));
				return w.deps.build(feature, say, portEnv);
			}
		};
		const stranded = () => (logbook.read('10') ?? []).filter((e) => e.kind === 'stranded');
		return { ...w, deps, logbook, live, pushed, atBuild, stranded };
	}

	it('takes in a Feature its last run left with working, before it builds anything (--once)', async () => {
		const w = await strandedWorld(['working'], { note: 'building' });
		expect(await queue(w.deps, true)).toBe(0);
		expect(w.built).toEqual(['2']);
		expect(w.atBuild).toEqual([['needsInfo']]);
		expect(w.tracker.signalsOf('10')).toEqual(['needsInfo']);
		const said = w.tracker.said('10');
		expect(said).toHaveLength(1);
		const [comment = ''] = said;
		const restart =
			'Swap the label `needs-info` for `factory-go`. Nightjar then continues where it stopped.';
		const [move, reason = '', step] = comment.split('\n\n');
		expect(move).toBe('**Restart this Feature**');
		expect(reason).toMatch(
			/^Nightjar was interrupted during the build, perhaps because the machine was turned off, so nothing is wrong with the Feature\. .*any unfinished work is still on that machine\.$/
		);
		expect(step).toBe(restart);
		expect(comment).not.toContain('Logbook:');
		expect(comment).not.toContain('s-1');
		// the terminal and the event say the comment's Next step, and the Logbook keeps what the run last recorded
		expect(w.lines).toContain(`#10: ${restart.replaceAll('`', '')}`);
		expect(w.stranded()[0]).toMatchObject({
			why: 'stopped by a person during the Feedback round'
		});
		expect(w.tracker.note('10')).toContain(HEADLINE);
		expect(w.tracker.note('10')).toContain('<!-- nightjar:cause stranded -->');
		expect(w.happened).toContainEqual(
			expect.objectContaining({
				kind: 'needs-info',
				feature: '10',
				ticket: null,
				cause: 'stranded'
			})
		);
		expect(w.lines.some((l) => l.startsWith('#10: the run that took it at'))).toBe(true);
	});

	it('takes only working off a Feature whose run died in a Conflict fix made while it was handed back (docs/adr/1601)', async () => {
		const w = await strandedWorld(['human', 'working'], {
			note: 'waiting',
			entries: [
				{ kind: 'buildStarted', by: 'go', branch: 'factory/10-dropped', workflow: null },
				{ kind: 'handed', to: 'human', why: 'w', cause: 'review', steps: [{ cause: 'review' }] },
				{ kind: 'signal', signal: 'working', on: false },
				{
					kind: 'signal',
					signal: 'working',
					on: true,
					pid: 4242,
					whileHandedBack: true
				}
			]
		});
		const note = w.tracker.note('10');
		// its run still lives
		w.live.add(4242);
		await queue(w.deps, true);
		expect(w.tracker.signalsOf('10')).toEqual(['human', 'working']);

		w.live.clear();
		await queue(w.deps, true);
		expect(w.tracker.signalsOf('10')).toEqual(['human']);
		expect(w.tracker.note('10')).toBe(note);
		expect(w.tracker.said('10')).toEqual([]);
		expect(w.stranded()).toEqual([]);
		expect(handedDraftOf(w.logbook.read('10') ?? [])).toMatchObject({
			kind: 'fixable',
			back: { steps: [{ cause: 'review' }] }
		});
	});

	it('takes working off last, and logs `stranded` after it', async () => {
		const w = await strandedWorld(['working'], { note: 'building' });
		await takeInStranded(w.deps);
		const kinds = (w.logbook.read('10') ?? [])
			.slice(3)
			.map((e) => (e.kind === 'signal' ? `${e.signal} ${e.on ? 'on' : 'off'}` : e.kind));
		expect(kinds).toEqual(['needsInfo on', 'working off', 'stranded']);
		expect(w.stranded()).toEqual([
			expect.objectContaining({
				started: '2026-12-03T14:14:00.000Z',
				why: 'stopped by a person during the Feedback round',
				pushed: false
			})
		]);
	});

	it('names the head of the branch the Build left in its Status note', async () => {
		const w = await strandedWorld(['working'], {
			entries: [
				{
					kind: 'buildStarted',
					by: 'go',
					branch: 'factory/10-dropped',
					base: 'main',
					workflow: null
				},
				{ kind: 'signal', signal: 'working', on: true, pid: 4242 }
			]
		});
		const asked: string[][] = [];
		await takeInStranded({
			...w.deps,
			branchHead: (branch, base) => {
				asked.push([branch, base]);
				return Promise.resolve('d7c8d4c9f0a1');
			}
		});

		expect(asked).toEqual([['factory/10-dropped', 'main']]);
		expect(w.tracker.note('10')).toContain('\n\nWritten for `d7c8d4c`. ');
	});

	it('says the branch was pushed when its head is on the remote', async () => {
		const w = await strandedWorld(['working']);
		w.pushed.branch = true;
		await takeInStranded(w.deps);
		expect(w.stranded()[0]).toMatchObject({ pushed: true });
	});

	it('names a Ticket the interrupted run handed back, with why and its attempt, from the Logbook', async () => {
		const why = 'it reached its budget';
		const w = await strandedWorld(['working'], {
			note: 'building',
			entries: [
				{ kind: 'buildStarted', by: 'go', branch: 'factory/10-dropped', workflow: null },
				{ kind: 'signal', signal: 'working', on: true, pid: 4242 },
				{ kind: 'handed', to: 'needsInfo', why, cause: 'outOfReach', ticket: '11' },
				{ kind: 'thrownAway', branch: 'factory/10-dropped-attempt-11', why, ticket: '11' }
			]
		});
		await w.tracker.addSignal('11', 'needsInfo');
		await takeInStranded(w.deps);
		const [comment = '', ...more] = w.tracker.said('10');
		expect(more).toEqual([]);
		expect(comment).toContain('**Make Ticket #11 smaller, or let Nightjar try again**');
		expect(comment).toContain('Nightjar was interrupted during the build.');
		expect(comment).toContain('`factory/10-dropped-attempt-11`');
		expect(comment).toContain('On #11, swap the label `needs-info` for `ready-for-agent`.');
	});

	it('takes in a Feature with a Building note and no Signal', async () => {
		const w = await strandedWorld([], { note: 'building' });
		expect(await queue(w.deps, true)).toBe(0);
		expect(w.atBuild).toEqual([['needsInfo']]);
		expect(w.tracker.note('10')).toContain(HEADLINE);
		expect(w.tracker.said('10')[0]?.startsWith('**Restart this Feature**')).toBe(true);
	});

	it("takes in a Feature with no Signal whose Building note the owner wrote before a Nightjar App, writing the App's own note beside it", async () => {
		const w = await strandedWorld([], { note: 'building', app: true });
		await takeInStranded(w.deps);
		expect(w.tracker.signalsOf('10')).toEqual(['needsInfo']);
		expect(w.stranded()).toHaveLength(1);
		expect(w.tracker.note('10')).toContain(HEADLINE);
		const notes = (w.tracker.items.get('10')?.comments ?? []).filter((c) =>
			c.body.startsWith('<!-- nightjar:status -->')
		);
		expect(notes.map((c) => c.author)).toEqual(['ann', 'nightjar-ann[bot]']);
	});

	it('takes it in under --watch, before the first pick', async () => {
		const w = await strandedWorld(['working'], { note: 'building' });
		expect(await queue(w.deps, false)).toBe(130);
		expect(w.atBuild[0]).toEqual(['needsInfo']);
		expect(w.stranded()).toHaveLength(1);
	});

	it('takes it in under nightjar <id>, before the named Feature is fixed or built', async () => {
		const w = await strandedWorld(['working'], { note: 'building' });
		expect(await fixNamed(w.deps, '2')).toBeNull();
		expect(w.tracker.signalsOf('10')).toEqual(['needsInfo']);
		expect(w.stranded()).toHaveLength(1);
		expect(w.tracker.said('10')[0]?.startsWith('**Restart this Feature**')).toBe(true);

		expect(await buildNamed(w.deps, '2')).not.toBeNull();
		expect(w.atBuild).toEqual([['needsInfo']]);
		expect(w.tracker.said('10')).toHaveLength(1);
	});

	it('is not Stranded again once taken in, though a person takes needs info off', async () => {
		const w = await strandedWorld(['working'], { note: 'building' });
		await takeInStranded(w.deps);
		await w.tracker.removeSignal('10', 'needsInfo');
		await takeInStranded(w.deps);
		expect(w.tracker.said('10')).toHaveLength(1);
		expect(w.stranded()).toHaveLength(1);
	});

	// each Feature is left with the Signals and the comments it had, and no `stranded` entry
	const untouched = async (w: Awaited<ReturnType<typeof strandedWorld>>, signals: Signal[]) => {
		await takeInStranded(w.deps);
		expect(w.tracker.signalsOf('10')).toEqual(signals);
		expect(w.tracker.said('10')).toEqual([]);
		expect(w.stranded()).toEqual([]);
	};

	it('leaves alone a Feature no run on this machine took', async () => {
		await untouched(
			await strandedWorld(['working'], {
				note: 'building',
				entries: [{ kind: 'madeBySource', source: 'sentry' }]
			}),
			['working']
		);
	});

	it('leaves alone a Feature whose run is still going', async () => {
		const w = await strandedWorld(['working'], { note: 'building' });
		w.live.add(4242);
		await untouched(w, ['working']);
	});

	it("takes in a Feature whose run's pid came round again as this run's own", async () => {
		const w = await strandedWorld(['working'], { note: 'building' });
		w.live.add(4242);
		await takeInStranded({ ...w.deps, pid: 4242 });
		expect(w.tracker.signalsOf('10')).toEqual(['needsInfo']);
		expect(w.stranded()).toHaveLength(1);
	});

	it('judges a start that names no process by the pid status.json named', async () => {
		const w = await strandedWorld(['working'], {
			entries: [
				{ kind: 'buildStarted', by: 'go', branch: 'factory/10-dropped', workflow: null },
				{ kind: 'signal', signal: 'working', on: true }
			]
		});
		w.live.add(77);
		await untouched({ ...w, deps: { ...w.deps, lastPid: 77 } }, ['working']);
		await takeInStranded({ ...w.deps, lastPid: 78 });
		expect(w.tracker.signalsOf('10')).toEqual(['needsInfo']);
		expect(w.stranded()[0]).toMatchObject({ why: 'it had just started the build' });
	});

	it('leaves alone a Feature already handed back, or with the Go and no working', async () => {
		const handedBack: Signal[][] = [['needsInfo'], ['human'], ['go']];
		for (const signals of handedBack) {
			await untouched(await strandedWorld(signals, { note: 'building' }), signals);
		}
	});

	it('takes in a Pause that died between putting the Go back and taking working off', async () => {
		const w = await strandedWorld(['working', 'go'], {
			entries: [
				{ kind: 'buildStarted', by: 'go', branch: 'factory/10-dropped', workflow: null },
				{ kind: 'signal', signal: 'working', on: true, pid: 4242 },
				{ kind: 'paused', why: 'the daily limit' },
				{ kind: 'signal', signal: 'go', on: true }
			]
		});
		expect(await queue(w.deps, true)).toBe(0);
		expect(w.built).toEqual(['2']);
		expect(w.tracker.signalsOf('10')).toEqual(['needsInfo']);
		expect(w.stranded()[0]).toMatchObject({ why: 'it paused: the daily limit' });
		const kinds = (w.logbook.read('10') ?? [])
			.slice(4)
			.map((e) => (e.kind === 'signal' ? `${e.signal} ${e.on ? 'on' : 'off'}` : e.kind));
		expect(kinds).toEqual(['needsInfo on', 'working off', 'stranded']);
	});

	it('leaves alone a Feature with no Signal whose note a run ended on', async () => {
		await untouched(await strandedWorld([], { note: 'waiting' }), []);
	});

	it("leaves alone a Feature that is not the person's", async () => {
		await untouched(await strandedWorld(['working'], { note: 'building', assignees: ['bob'] }), [
			'working'
		]);
	});
});
