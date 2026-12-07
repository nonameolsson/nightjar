// Whether a Feature is Stranded: its last local run, whether that run's process lives, and what the Tracker shows.
import { describe, expect, it } from 'vitest';
import type { Decision, LogbookEntry, Place } from './logbook.js';
import { lastRunOf, reasonOf, strandedOf, type LastRun, type TrackerView } from './stranded.js';

const log = (...decisions: (Decision & Place)[]): LogbookEntry[] =>
	decisions.map((d, i) => ({
		at: `2026-12-03T14:${String(14 + i).padStart(2, '0')}:00.000Z`,
		feature: '1',
		...d
	}));

const started = (by: 'go' | 'feedback' = 'go'): Decision => ({
	kind: 'buildStarted',
	by,
	branch: 'factory/1-one',
	workflow: null
});
const took: Decision = { kind: 'signal', signal: 'working', on: true, pid: 4242 };
const letGo: Decision = { kind: 'signal', signal: 'working', on: false };

const DEAD = () => false;
const LIVE = () => true;
const WORKING: TrackerView = { signals: ['working'], note: 'building' };

// the last run of `entries`, as a run reads it with the branch's head pushed or not
function lastRun(entries: readonly LogbookEntry[], pushed = false): LastRun | null {
	const run = lastRunOf(entries);
	return run === null ? null : { ...run, pushed };
}

describe('lastRunOf', () => {
	it('finds no run in a Logbook where no run put working on the Feature', () => {
		expect(lastRunOf([])).toBeNull();
		expect(lastRunOf(log(started()))).toBeNull();
		// a Ticket's working is not the Feature's
		expect(lastRunOf(log({ kind: 'signal', signal: 'working', on: true, ticket: '2' }))).toBeNull();
	});

	it('reads the last run: its start, its process, its branch, and its entries from its build on', () => {
		const run = lastRunOf(
			log(started(), took, letGo, started('feedback'), took, { kind: 'ticketStarted', ticket: '3' })
		);
		expect(run).toMatchObject({
			startedAt: '2026-12-03T14:18:00.000Z',
			endedAt: null,
			pid: 4242,
			branch: 'factory/1-one'
		});
		expect(run?.entries.map((e) => e.kind)).toEqual(['buildStarted', 'signal', 'ticketStarted']);
	});

	it('ends a run on working taken off, a write owed as it let go, or a later run taking it in', () => {
		expect(lastRunOf(log(started(), took, letGo))?.endedAt).toBe('2026-12-03T14:16:00.000Z');
		const owed: Decision = { kind: 'owed', what: 'working', why: 'HTTP 502' };
		expect(lastRunOf(log(started(), took, owed))?.endedAt).not.toBeNull();
		const repaired: Decision = {
			kind: 'stranded',
			started: '2026-12-03T14:15:00.000Z',
			why: 'it was building Ticket #3',
			pushed: false
		};
		expect(lastRunOf(log(started(), took, repaired))?.endedAt).not.toBeNull();
	});

	it('names no process for a start logged before the process was kept', () => {
		expect(lastRunOf(log(started(), { kind: 'signal', signal: 'working', on: true }))?.pid).toBe(
			null
		);
	});
});

describe('strandedOf', () => {
	const unended = log(started(), took, { kind: 'ticketStarted', ticket: '3' });

	it('calls a Feature Stranded whose run never ended, whose process is gone, and that the Tracker shows working', () => {
		expect(strandedOf({ lastRun: lastRun(unended, true), alive: DEAD, tracker: WORKING })).toEqual({
			startedAt: '2026-12-03T14:15:00.000Z',
			reason: 'it was building Ticket #3',
			pushed: true
		});
	});

	it('calls it Stranded with no Signal and a Building or Paused note, or none', () => {
		for (const note of ['building', 'paused', null] as const) {
			expect(
				strandedOf({ lastRun: lastRun(unended), alive: DEAD, tracker: { signals: [], note } })
			).not.toBeNull();
		}
	});

	it('takes working on the Tracker as Stranded whatever the note says, as letting go writes the note first', () => {
		const tracker: TrackerView = { signals: ['working'], note: 'waiting' };
		expect(strandedOf({ lastRun: lastRun(unended), alive: DEAD, tracker })).not.toBeNull();
	});

	it('leaves a Feature with no local start alone', () => {
		expect(strandedOf({ lastRun: null, alive: DEAD, tracker: WORKING })).toBeNull();
		expect(
			strandedOf({ lastRun: lastRun(log(started())), alive: DEAD, tracker: WORKING })
		).toBeNull();
	});

	it('leaves a Feature alone whose run is still going', () => {
		const asked: number[] = [];
		const alive = (pid: number) => {
			asked.push(pid);
			return true;
		};
		expect(strandedOf({ lastRun: lastRun(unended), alive, tracker: WORKING })).toBeNull();
		expect(asked).toEqual([4242]);
		expect(strandedOf({ lastRun: lastRun(unended), alive: LIVE, tracker: WORKING })).toBeNull();
	});

	it('judges a run whose start names no process by the pid it is given', () => {
		const run = lastRun(log(started(), { kind: 'signal', signal: 'working', on: true }));
		if (run === null) throw new Error('no run');
		const by = (pid: number | null, alive: (pid: number) => boolean) =>
			strandedOf({ lastRun: { ...run, pid }, alive, tracker: WORKING });
		expect(by(7, (pid) => pid === 7)).toBeNull();
		expect(by(7, DEAD)).not.toBeNull();
		// with no process named anywhere, no live process is known to hold it
		expect(by(null, LIVE)).not.toBeNull();
	});

	it('leaves a Feature alone whose run ended', () => {
		const ended = lastRun(log(started(), took, letGo));
		expect(strandedOf({ lastRun: ended, alive: DEAD, tracker: WORKING })).toBeNull();
	});

	it('leaves a Feature alone that the Tracker shows handed back, or with the Go and no working', () => {
		for (const signal of ['needsInfo', 'human'] as const) {
			const tracker: TrackerView = { signals: ['working', signal], note: 'building' };
			expect(strandedOf({ lastRun: lastRun(unended), alive: DEAD, tracker })).toBeNull();
		}
		for (const note of ['building', 'paused', null] as const) {
			const tracker: TrackerView = { signals: ['go'], note };
			expect(strandedOf({ lastRun: lastRun(unended), alive: DEAD, tracker })).toBeNull();
		}
	});

	it('calls it Stranded with the Go and working: a Pause that died between putting the Go back and taking working off', () => {
		const paused = lastRun(
			log(
				started(),
				took,
				{ kind: 'paused', why: 'the plan’s usage limit' },
				{ kind: 'signal', signal: 'go', on: true }
			)
		);
		const tracker: TrackerView = { signals: ['go', 'working'], note: 'paused' };
		expect(strandedOf({ lastRun: paused, alive: DEAD, tracker })).toMatchObject({
			reason: 'it paused: the plan’s usage limit'
		});
		expect(strandedOf({ lastRun: paused, alive: LIVE, tracker })).toBeNull();
	});

	it('leaves a Feature alone with no Signal and a note a run ended on', () => {
		for (const note of ['waiting', 'pull', 'stopped'] as const) {
			const tracker: TrackerView = { signals: [], note };
			expect(strandedOf({ lastRun: lastRun(unended), alive: DEAD, tracker })).toBeNull();
		}
	});
});

describe('reasonOf', () => {
	const reason = (...decisions: (Decision & Place)[]) => reasonOf(log(...decisions));

	it('names a Review round a run ended in', () => {
		expect(
			reason(started('go'), took, {
				kind: 'reviewRound',
				round: 2,
				end: 'stopped',
				declined: []
			})
		).toBe('stopped by a person during Review round 2');
		expect(
			reason(started('go'), took, {
				kind: 'reviewRound',
				round: 1,
				end: 'thrownAway',
				why: 'it changed no file',
				declined: []
			})
		).toBe('Review round 1 was thrown away: it changed no file');
	});

	it('names a stop during a Feedback round', () => {
		expect(
			reason(started('feedback'), took, {
				kind: 'feedbackRound',
				end: 'stopped',
				answered: [],
				left: []
			})
		).toBe('stopped by a person during the Feedback round');
		expect(
			reason(started('feedback'), took, {
				kind: 'thrownAway',
				branch: null,
				why: 'stopped by a person'
			})
		).toBe('stopped by a person during the Feedback round');
	});

	it("names a fault's place and reason", () => {
		expect(
			reason(started(), took, {
				kind: 'fault',
				place: 'while building Ticket #3',
				why: 'the disk is full',
				passing: false
			})
		).toBe('a fault while building Ticket #3: the disk is full');
	});

	it('names the step the run was on, the last that says one', () => {
		expect(
			reason(
				started(),
				took,
				{ kind: 'ticketStarted', ticket: '3' },
				{ kind: 'checkRed', report: 'red', round: 1, rounds: 3, ticket: '3' },
				{ kind: 'signal', signal: 'working', on: true, ticket: '3' }
			)
		).toBe('the check was red while building Ticket #3, fix round 1 of 3');
	});

	it('names the last Take a run ended, or picked, with its Ticket when it has one', () => {
		const take: Decision = {
			kind: 'take',
			take: 2,
			of: 3,
			model: null,
			outcome: 'green',
			rounds: 0,
			lines: 1,
			branch: 'b-take-7-2'
		};
		const picked: Decision = { kind: 'picked', take: 1, rule: 'judge', reason: 'It does it all.' };
		expect(reason(started(), took, { ...take, ticket: '7' })).toBe(
			'it ended Take 2 of 3 of Ticket #7'
		);
		expect(reason(started(), took, take)).toBe('it ended Take 2 of 3');
		expect(reason(started(), took, { ...take, ticket: '7' }, { ...picked, ticket: '7' })).toBe(
			'it picked Take 1 of Ticket #7'
		);
		expect(reason(started(), took, picked)).toBe('it picked Take 1');
	});

	it('says the run recorded nothing when it did not', () => {
		expect(reason(took)).toBe('it recorded nothing after it took the Feature');
		expect(reason(started(), took)).toBe('it had just started the build');
	});
});
