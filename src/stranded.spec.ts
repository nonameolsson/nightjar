// Whether a Feature is Stranded: its latest local Build, whether its run's process lives, and what the Tracker shows.
import { describe, expect, it } from 'vitest';
import type { Decision, LogbookEntry, Place } from './logbook.js';
import {
	reasonOf,
	strandedOf,
	unendedBuildOf,
	type LastBuild,
	type TrackerView
} from './stranded.js';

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

// the latest Build of `entries`, as a run reads it with the branch's head pushed or not
function lastBuild(entries: readonly LogbookEntry[], pushed = false): LastBuild | null {
	const build = unendedBuildOf(entries);
	return build === null ? null : { ...build, pushed };
}

describe('unendedBuildOf', () => {
	it('finds no Build in a Logbook where no run put working on a Build', () => {
		expect(unendedBuildOf([])).toBeNull();
		expect(unendedBuildOf(log(started()))).toBeNull();
		// a Ticket's working is not the Feature's
		expect(
			unendedBuildOf(log(started(), { kind: 'signal', signal: 'working', on: true, ticket: '2' }))
		).toBeNull();
	});

	it('reads the latest Build: its start, its process, its branch, and its entries from its opening on', () => {
		const build = unendedBuildOf(
			log(started(), took, letGo, started('feedback'), took, { kind: 'ticketStarted', ticket: '3' })
		);
		expect(build).toMatchObject({
			startedAt: '2026-12-03T14:18:00.000Z',
			pid: 4242,
			branch: 'factory/1-one'
		});
		expect(build?.entries.map((e) => e.kind)).toEqual(['buildStarted', 'signal', 'ticketStarted']);
	});

	it('lets go on working taken off, a write owed as it let go, or a later run taking it in', () => {
		expect(unendedBuildOf(log(started(), took, letGo))).toBeNull();
		const owed: Decision = { kind: 'owed', what: 'working', why: 'HTTP 502' };
		expect(unendedBuildOf(log(started(), took, owed))).toBeNull();
		const repaired: Decision = {
			kind: 'stranded',
			started: '2026-12-03T14:15:00.000Z',
			why: 'it was building Ticket #3',
			pushed: false
		};
		expect(unendedBuildOf(log(started(), took, repaired))).toBeNull();
	});

	it('names no process for a start logged before the process was kept', () => {
		expect(
			unendedBuildOf(log(started(), { kind: 'signal', signal: 'working', on: true }))?.pid
		).toBe(null);
	});

	it('holds the Feature after an end the run recorded and died before it took working off', () => {
		const stopped = unendedBuildOf(log(started(), took, { kind: 'stopped' }));
		expect(stopped).not.toBeNull();
		const paused = unendedBuildOf(log(started(), took, { kind: 'paused', why: 'the limit' }));
		expect(paused).not.toBeNull();
	});

	it('reads the Build a Conflict fix began as the latest, held by what follows its entry', () => {
		const fix: Decision = {
			kind: 'conflictFix',
			round: 1,
			rounds: 2,
			conflicting: ['a.ts'],
			end: 'stopped'
		};
		const built = [
			started(),
			took,
			{ kind: 'pullOpened', url: 'https://code.example/pull/1', created: true },
			letGo
		] as const;
		// the fix's working Signal is before its own entry, and nothing lets the Feature go after it
		const held = unendedBuildOf(log(...built, took, fix));
		expect(held).toMatchObject({ pid: 4242, branch: 'factory/1-one' });
		expect(held?.entries.map((e) => e.kind)).toEqual(['conflictFix']);
		expect(unendedBuildOf(log(...built, took, fix, letGo))).toBeNull();
	});
});

describe('strandedOf', () => {
	const unended = log(started(), took, { kind: 'ticketStarted', ticket: '3' });

	it('calls a Feature Stranded whose latest Build was never let go, whose process is gone, and that the Tracker shows working', () => {
		expect(
			strandedOf({ lastBuild: lastBuild(unended, true), alive: DEAD, tracker: WORKING })
		).toEqual({
			startedAt: '2026-12-03T14:15:00.000Z',
			reason: 'it was building Ticket #3',
			pushed: true
		});
	});

	it('calls it Stranded with no Signal and a Building or Paused note, or none', () => {
		for (const note of ['building', 'paused', null] as const) {
			expect(
				strandedOf({ lastBuild: lastBuild(unended), alive: DEAD, tracker: { signals: [], note } })
			).not.toBeNull();
		}
	});

	it('takes working on the Tracker as Stranded whatever the note says, as letting go writes the note first', () => {
		const tracker: TrackerView = { signals: ['working'], note: 'waiting' };
		expect(strandedOf({ lastBuild: lastBuild(unended), alive: DEAD, tracker })).not.toBeNull();
	});

	it('leaves alone one whose run died in a Conflict fix made while it was handed back, whatever Signals it shows (docs/adr/1601)', () => {
		const died = lastBuild(log(started(), took, letGo, { ...took, whileHandedBack: true }));
		expect(died?.whileHandedBack).toBe(true);
		expect(strandedOf({ lastBuild: died, alive: DEAD, tracker: WORKING })).toBeNull();
		expect(lastBuild(unended)?.whileHandedBack).toBe(false);
	});

	it('leaves a Feature with no local Build alone', () => {
		expect(strandedOf({ lastBuild: null, alive: DEAD, tracker: WORKING })).toBeNull();
		expect(
			strandedOf({ lastBuild: lastBuild(log(started())), alive: DEAD, tracker: WORKING })
		).toBeNull();
	});

	it('leaves a Feature alone whose run is still going', () => {
		const asked: number[] = [];
		const alive = (pid: number) => {
			asked.push(pid);
			return true;
		};
		expect(strandedOf({ lastBuild: lastBuild(unended), alive, tracker: WORKING })).toBeNull();
		expect(asked).toEqual([4242]);
		expect(strandedOf({ lastBuild: lastBuild(unended), alive: LIVE, tracker: WORKING })).toBeNull();
	});

	it('judges a run whose start names no process by the pid it is given', () => {
		const build = lastBuild(log(started(), { kind: 'signal', signal: 'working', on: true }));
		if (build === null) throw new Error('no Build');
		const by = (pid: number | null, alive: (pid: number) => boolean) =>
			strandedOf({ lastBuild: { ...build, pid }, alive, tracker: WORKING });
		expect(by(7, (pid) => pid === 7)).toBeNull();
		expect(by(7, DEAD)).not.toBeNull();
		// with no process named anywhere, no live process is known to hold it
		expect(by(null, LIVE)).not.toBeNull();
	});

	it('leaves a Feature alone whose run let go', () => {
		const ended = lastBuild(log(started(), took, letGo));
		expect(strandedOf({ lastBuild: ended, alive: DEAD, tracker: WORKING })).toBeNull();
	});

	it('leaves a Feature alone that the Tracker shows handed back, or with the Go and no working', () => {
		for (const signal of ['needsInfo', 'human'] as const) {
			const tracker: TrackerView = { signals: ['working', signal], note: 'building' };
			expect(strandedOf({ lastBuild: lastBuild(unended), alive: DEAD, tracker })).toBeNull();
		}
		for (const note of ['building', 'paused', null] as const) {
			const tracker: TrackerView = { signals: ['go'], note };
			expect(strandedOf({ lastBuild: lastBuild(unended), alive: DEAD, tracker })).toBeNull();
		}
	});

	it('calls it Stranded with the Go and working: a Pause that died between putting the Go back and taking working off', () => {
		const paused = lastBuild(
			log(
				started(),
				took,
				{ kind: 'paused', why: 'the plan’s usage limit' },
				{ kind: 'signal', signal: 'go', on: true }
			)
		);
		const tracker: TrackerView = { signals: ['go', 'working'], note: 'paused' };
		expect(strandedOf({ lastBuild: paused, alive: DEAD, tracker })).toMatchObject({
			reason: 'it paused: the plan’s usage limit'
		});
		expect(strandedOf({ lastBuild: paused, alive: LIVE, tracker })).toBeNull();
	});

	it('calls the Go with working Stranded whatever the note says, but not once it is handed back', () => {
		for (const note of ['building', 'paused', 'waiting', null] as const) {
			const tracker: TrackerView = { signals: ['go', 'working'], note };
			expect(strandedOf({ lastBuild: lastBuild(unended), alive: DEAD, tracker })).not.toBeNull();
		}
		const handed: TrackerView = { signals: ['go', 'working', 'needsInfo'], note: 'paused' };
		expect(strandedOf({ lastBuild: lastBuild(unended), alive: DEAD, tracker: handed })).toBeNull();
	});

	it('leaves a Feature alone with no Signal and a note a run ended on', () => {
		for (const note of ['waiting', 'pull', 'stopped'] as const) {
			const tracker: TrackerView = { signals: [], note };
			expect(strandedOf({ lastBuild: lastBuild(unended), alive: DEAD, tracker })).toBeNull();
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

	it('says of an answered Feedback round that no change was needed', () => {
		expect(
			reason(started('feedback'), took, {
				kind: 'feedbackRound',
				end: 'answered',
				answered: ['comment:1'],
				noChange: ['comment:1'],
				left: []
			})
		).toBe('the Feedback round answered 1 reply: no change was needed');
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

	it('names the Proof run of a Ticket as the last thing a run did, with its Ticket', () => {
		expect(
			reason(started(), took, {
				kind: 'proof',
				base: 'abc1234',
				proven: 0,
				notProven: 1,
				notRun: 0,
				files: [{ file: 'a.spec.ts', verdict: 'not proven' }],
				ticket: '3'
			})
		).toBe("the Proof run ran a Ticket's tests on the base commit while building Ticket #3");
	});

	it('names the Proof run of a Review round as the round’s', () => {
		expect(
			reason(started(), took, {
				kind: 'proof',
				round: 1,
				base: 'abc1234',
				proven: 1,
				notProven: 0,
				notRun: 0,
				files: [{ file: 'a.spec.ts', verdict: 'proven' }],
				ticket: '3'
			})
		).toContain("the Proof run ran a Review round's tests on the base commit");
	});

	it('names a Base merge a run ended after, merged or undone', () => {
		expect(
			reason(started(), took, { kind: 'baseMerge', end: 'merged', base: 'origin/main' })
		).toContain('it merged origin/main into the branch');
		expect(
			reason(started(), took, { kind: 'baseMerge', end: 'undone', base: 'origin/main' })
		).toContain('it found merging origin/main would conflict');
	});

	it('names a catch-up of a merged pull request a run ended after, took in, clashed or none', () => {
		expect(
			reason(started(), took, { kind: 'catchUp', end: 'merged', base: 'origin/main' })
		).toContain("it took in origin/main, which holds the branch's merged pull request");
		expect(
			reason(started(), took, { kind: 'catchUp', end: 'conflicts', base: 'origin/main' })
		).toContain("it found the branch's merged pull request in origin/main clashes with the branch");
		expect(
			reason(started(), took, { kind: 'catchUp', end: 'none', base: 'origin/main' })
		).toContain(
			"it found nothing to take in from origin/main for the branch's merged pull request"
		);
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
