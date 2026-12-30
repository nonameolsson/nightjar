// The Builds of a repo, read from .factory/ in a temporary folder: the Logbooks, the ledger and status.json, as a run writes them. How each Build ended is the fold's, in builds.fold.spec.ts; these read the files into it and add what only the Slots and the Queue say.
import { appendFileSync, mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildOpenings, handedForConflict, readBuilds, type Build } from './builds.js';
import { fileSpend, ledgerPath, record } from './ledger.js';
import { fileLogbook, type Decision, type LogbookEntry } from './logbook.js';
import { readRun } from './run.js';
import { STOPPED_BY, STOPPED_BY_A_PERSON } from './standing.js';
import { readFactory } from './status-reader.js';
import { StatusFile, type Building } from './status.js';

let root: string;
beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), 'nightjar-builds-'));
});
afterEach(() => {
	rmSync(root, { recursive: true, force: true });
});

// the minute of a day, as a time
const t = (minute: number) => new Date(Date.UTC(2026, 9, 30, 9, minute)).toISOString();
const now = new Date(Date.UTC(2026, 9, 30, 12, 0));

const log = (feature: string, minute: number, decision: Decision, place: object = {}) =>
	fileLogbook(root).write({ at: t(minute), feature, ...decision, ...place });

const session = (
	feature: string,
	minute: number,
	step: 'build' | 'pullChecks' | 'conflicts' | 'feedback' | 'review',
	over: { id?: string; usd?: number; took?: number; outcome?: string } = {}
) =>
	record(ledgerPath(root), {
		at: t(minute),
		repo: 'o/app',
		feature,
		ticket: null,
		branch: `factory/${feature}`,
		step,
		session: over.id ?? `s-${feature}-${String(minute)}`,
		costUsd: over.usd ?? 1,
		outcome: over.outcome ?? 'ok',
		...(over.took === undefined ? {} : { durationMs: over.took * 60_000 })
	});

const started = (feature: string, minute: number, by: 'go' | 'feedback' = 'go') =>
	log(feature, minute, {
		kind: 'buildStarted',
		by,
		branch: `factory/${feature}`,
		base: 'main',
		workflow: null
	});

const status = () =>
	new StatusFile({
		path: join(root, '.factory', 'status.json'),
		spend: fileSpend(ledgerPath(root)),
		now: () => now,
		pid: 42,
		dailyUsd: 20
	});

const slot = (
	feature: string,
	step: Building['step'],
	session: string | null = null
): Building => ({
	kind: 'building',
	feature,
	title: `Feature ${feature}`,
	ticket: null,
	step,
	round: null,
	rounds: null,
	session,
	startedAt: t(100),
	featureStartedAt: t(90)
});

const builds = (o: { alive?: boolean } = {}): Build[] => {
	const view = readFactory(root, { now: () => now, alive: () => o.alive ?? true });
	return readBuilds(root, view, {});
};
const of = (feature: string) => builds().filter((b) => b.feature === feature);

describe('a Build handed back for a merge conflict', () => {
	const handed = (over: Partial<Parameters<typeof handedForConflict>[0]> = {}) =>
		handedForConflict({
			kind: 'conflictFix',
			state: 'handedBack',
			reason: null,
			cause: undefined,
			...over
		});

	it('is one that asks for the conflict to be resolved, whether a Conflict fix or a Build said so', () => {
		expect(handed()).toBe(true);
		expect(handed({ kind: 'build', cause: 'conflict' })).toBe(true);
	});

	it('is not one that asks for something else, nor one that was not handed back', () => {
		// the fix left a side branch for the person to look at
		expect(handed({ reason: 'a person pushed first' })).toBe(false);
		expect(handed({ cause: 'conflict', reason: 'factory/1 moved on the Code host' })).toBe(false);
		expect(handed({ cause: 'tripwire' })).toBe(false);
		expect(handed({ kind: 'build' })).toBe(false);
		expect(handed({ state: 'draftOpened', cause: 'conflict' })).toBe(false);
	});
});

describe('the Builds of a repo', () => {
	it('reads nothing from a repo with no .factory/', () => {
		expect(builds()).toEqual([]);
	});

	it('carries what a build in a Slot waits for, and counts the end of the wait as its last activity', () => {
		started('1', 100);
		let clock = new Date(t(110));
		const file = new StatusFile({
			path: join(root, '.factory', 'status.json'),
			spend: fileSpend(ledgerPath(root)),
			now: () => clock,
			pid: 42,
			dailyUsd: 20
		});
		file.doing(slot('1', 'fix'));
		file.waiting('1', { run: 'check', on: 'turn', ahead: 2 });
		expect(of('1')[0]?.wait).toMatchObject({
			words: 'Waiting to run the check, 2 ahead',
			since: t(110)
		});

		clock = new Date(t(170));
		file.waiting('1', null);
		expect(of('1')[0]).toMatchObject({ lastActivityAt: t(170) });
		expect(of('1')[0]?.wait).toBeUndefined();
	});

	it('reads a build from the Go that opened a draft: when it began, how long it ran, what its Sessions cost, its base, its branch and its draft', () => {
		started('1', 0);
		session('1', 10, 'build', { usd: 1, took: 9 });
		session('1', 25, 'review', { usd: 0.5, took: 4 });
		log('1', 30, { kind: 'pullOpened', url: 'https://github.com/o/app/pull/9', created: true });
		expect(of('1')).toEqual([
			{
				feature: '1',
				title: null,
				kind: 'build',
				state: 'draftOpened',
				nth: 1,
				startedAt: t(0),
				durationMs: 30 * 60_000,
				costUsd: 1.5,
				base: 'main',
				branch: 'factory/1',
				lastStep: null,
				reason: null,
				pullUrl: 'https://github.com/o/app/pull/9',
				lastActivityAt: null,
				sessionUsd: null,
				capUsd: null
			}
		]);
	});

	it('names the Session a Failed or Handed back Build ended in, and no other Build’s, reading no Transcript', () => {
		// 1: failed in a fix round whose Session the fault names
		started('1', 0);
		session('1', 6, 'pullChecks', { id: 'fix1', took: 5 });
		log(
			'1',
			7,
			{ kind: 'fault', place: 'in a fix round', why: 'out of budget', passing: false },
			{ session: 'fix1' }
		);
		// 2: handed back by its Preflight, which names its Session
		started('2', 0);
		log(
			'2',
			3,
			{ kind: 'handed', to: 'needsInfo', why: 'the Preflight asked 2 questions' },
			{ session: 'pre1' }
		);
		// 3: opened a draft; 4: failed with no Session named
		started('3', 0);
		log('3', 3, { kind: 'pullOpened', url: 'https://github.com/o/app/pull/9', created: true });
		started('4', 0);
		log('4', 3, { kind: 'fault', place: 'in setup', why: 'out of disk', passing: false });

		expect(of('1')[0]?.endSession).toEqual({ id: 'fix1', step: 'pullChecks' });
		expect(of('2')[0]?.endSession).toEqual({ id: 'pre1' });
		expect(of('3')[0]).not.toHaveProperty('endSession');
		expect(of('4')[0]).not.toHaveProperty('endSession');
	});

	it('numbers each Feature’s Builds in the order they began and keeps the Features apart', () => {
		started('1', 0);
		session('1', 10, 'build', { usd: 1, took: 9 });
		log('1', 30, { kind: 'pullOpened', url: 'https://github.com/o/app/pull/9', created: true });
		// a fix round writes its entry when it ends; its Session ran 5 minutes up to its ledger line
		session('1', 60, 'pullChecks', { id: 'fix1', usd: 0.25, took: 5 });
		log(
			'1',
			60,
			{ kind: 'pullFix', round: 1, rounds: 2, failing: [], end: 'pushed' },
			{ session: 'fix1' }
		);
		started('1', 95, 'feedback');
		started('2', 0);
		// another Feature's Session counts in none of these
		session('2', 100, 'feedback', { usd: 5 });
		log('1', 101, { kind: 'pullOpened', url: 'https://github.com/o/app/pull/9', created: false });
		expect(of('1').map((b) => [b.nth, b.kind, b.state, b.costUsd])).toEqual([
			[1, 'build', 'draftOpened', 1],
			[2, 'pullCheckFix', 'draftOpened', 0.25],
			[3, 'feedbackRound', 'draftOpened', 0]
		]);
		expect(of('2').map((b) => [b.nth, b.costUsd])).toEqual([[1, 5]]);
	});

	it('keeps on each Build what its Conflict fix Sessions cost and how its Conflict fix ended, on a fix a Rate limit cut off too', () => {
		started('1', 0);
		session('1', 10, 'build', { usd: 2, took: 9 });
		log('1', 30, { kind: 'pullOpened', url: 'https://github.com/o/app/pull/9', created: true });
		// cut off before it wrote its entry: its cost stays on the Build before it
		session('1', 40, 'conflicts', { id: 'c1', usd: 0.5, took: 2 });
		log('1', 41, { kind: 'paused', why: 'the usage limit' });
		session('1', 60, 'conflicts', { id: 'c2', usd: 1, took: 2 });
		log(
			'1',
			61,
			{
				kind: 'conflictFix',
				round: 1,
				rounds: 3,
				conflicting: ['src/a.ts'],
				end: 'gaveUp'
			},
			{ session: 'c2' }
		);
		const got = of('1');
		expect(got.map((b) => [b.kind, b.conflictUsd])).toEqual([
			['build', 0.5],
			['conflictFix', 1]
		]);
		expect(got[0]).not.toHaveProperty('conflictFix');
		expect(got[1]?.conflictFix).toEqual({ gaveUp: true, conflicting: ['src/a.ts'] });
	});

	it('keeps every open step on a Conflict fix that gave up while the Feature was handed back (docs/adr/1601)', () => {
		const review = { cause: 'review' as const };
		started('1', 0);
		log('1', 12, { kind: 'handed', to: 'human', why: 'w', cause: 'review', steps: [review] });
		const beside = { whileHandedBack: true, session: 'c1' };
		session('1', 60, 'conflicts', { id: 'c1', usd: 1, took: 2 });
		log(
			'1',
			61,
			{ kind: 'conflictFix', round: 1, rounds: 6, conflicting: ['src/a.ts'], end: 'gaveUp' },
			beside
		);
		const steps = [review, { cause: 'conflict' as const }];
		log('1', 62, { kind: 'handed', to: 'human', why: 'w', cause: 'review', steps }, beside);
		expect(of('1')).toMatchObject([
			{ kind: 'build', handBackSteps: [review] },
			{ kind: 'conflictFix', state: 'handedBack', handBackSteps: steps }
		]);
	});

	it.each(['pushed', 'paused', 'stopped', 'faulted'] as const)(
		'keeps the hand-back as the latest Build after a Conflict fix beside it %s (docs/adr/1601)',
		(end) => {
			const steps = [{ cause: 'tripwire' as const, tripwires: [{ file: 'a.json', content: 'x' }] }];
			started('1', 0);
			log('1', 12, { kind: 'handed', to: 'human', why: 'w', cause: 'tripwire', steps });
			log(
				'1',
				61,
				{ kind: 'conflictFix', round: 1, rounds: 6, conflicting: ['a.ts'], end },
				{ whileHandedBack: true }
			);
			expect(of('1').map((b) => [b.kind, b.besideHandBack])).toEqual([
				['build', undefined],
				['conflictFix', true]
			]);
			const latest = () => readFactory(root, { now: () => now }).latest?.get('1');
			expect(latest()).toMatchObject({ kind: 'build', state: 'handedBack', handBackSteps: steps });
			// a build from a new Go is the latest again
			started('1', 70);
			expect(latest()).toMatchObject({ kind: 'build', startedAt: t(70) });
		}
	);

	it('marks a Build that failed on a Passing fault, as its fault entry says, and no other', () => {
		started('2', 0);
		log('2', 12, {
			kind: 'fault',
			place: 'while building Ticket #3',
			why: 'API Error: 529 overloaded',
			passing: true
		});
		started('3', 0);
		log('3', 12, {
			kind: 'fault',
			place: 'in the build',
			why: 'the index is locked',
			passing: false
		});
		started('4', 0);
		log('4', 20, { kind: 'pullOpened', url: 'https://github.com/o/app/pull/4', created: true });
		log('4', 70, { kind: 'fault', place: 'in Conflict fix 1', why: 'overloaded', passing: true });
		expect(of('2')).toMatchObject([{ state: 'failed', passingFault: true }]);
		expect(of('3')[0]).not.toHaveProperty('passingFault');
		expect(of('4').map((b) => [b.kind, b.passingFault])).toEqual([
			['build', undefined],
			['conflictFix', true]
		]);
	});

	it('reads a Build a merge or a close ended as Stopped, with that as its reason, and not as one left with no outcome', () => {
		started('1', 0, 'feedback');
		log('1', 12, { kind: 'stopped', by: 'merged' });
		started('2', 0);
		log('2', 12, { kind: 'stopped', by: 'closed' });
		started('3', 0);
		log('3', 12, { kind: 'stopped' });
		expect(of('1')).toMatchObject([
			{ kind: 'feedbackRound', state: 'stopped', reason: STOPPED_BY.merged }
		]);
		expect(of('2')).toMatchObject([{ state: 'stopped', reason: STOPPED_BY.closed }]);
		expect(of('3')).toMatchObject([{ state: 'stopped', reason: STOPPED_BY_A_PERSON }]);
		expect(of('1')[0]).not.toHaveProperty('cause');
	});

	it('reads a build with no end, whose run is gone, as Failed, and does not read it as Building', () => {
		started('7', 0);
		status().doing(slot('7', 'build'));
		expect(builds({ alive: true }).find((b) => b.feature === '7')?.state).toBe('building');
		expect(builds({ alive: false }).find((b) => b.feature === '7')).toMatchObject({
			state: 'failed',
			reason: 'the run that took it ended without an outcome',
			cause: 'stranded'
		});
	});

	it('carries the Cause the entry that ended a Build recorded, Stranded for one a run took in, and none where nothing recorded one', () => {
		started('2', 0);
		log('2', 12, {
			kind: 'fault',
			place: 'the commit for Ticket 1',
			why: 'git commit failed: error: 1Password: agent returned an error',
			passing: false,
			cause: 'machine'
		});
		started('3', 0);
		log('3', 12, { kind: 'handed', to: 'needsInfo', why: 'the check failed', cause: 'check' });
		started('4', 0);
		log('4', 12, { kind: 'stranded', started: t(0), why: 'no outcome', pushed: false });
		// a hand-back from before Causes were recorded
		started('5', 0);
		log('5', 12, { kind: 'handed', to: 'human', why: 'the Review asks for changes' });
		expect(of('2')[0]).toMatchObject({ state: 'failed', cause: 'machine' });
		expect(of('3')[0]).toMatchObject({ state: 'handedBack', cause: 'check' });
		expect(of('4')[0]).toMatchObject({ state: 'handedBack', cause: 'stranded' });
		expect(of('5')[0]).not.toHaveProperty('cause');
		// each Feature's latest Build, which Today reads, carries the same Cause, so Today and the Fleet name one
		const latest = readFactory(root, { now: () => now, alive: () => true }).latest;
		expect(latest?.get('2')?.cause).toBe('machine');
		expect(latest?.get('3')?.cause).toBe('check');
		expect(latest?.get('5')).not.toHaveProperty('cause');
	});

	it('carries every step a hand-back recorded, in order, and one step of its Cause for one that recorded none, as the page and @nonameolsson/nightjar/run read it', () => {
		const steps = [
			{ cause: 'review' as const, issues: [0] },
			{ cause: 'tripwire' as const, tripwires: [{ file: 'package.json', content: 'abc123' }] }
		];
		started('2', 0);
		log('2', 12, {
			kind: 'handed',
			to: 'human',
			why: 'its Review left issues for a person to settle',
			cause: 'review',
			steps
		});
		// a hand-back from before steps were recorded
		started('3', 0);
		log('3', 12, { kind: 'handed', to: 'human', why: 'a Tripwire', cause: 'tripwire' });
		started('4', 0);
		log('4', 12, { kind: 'stranded', started: t(0), why: 'no outcome', pushed: false });
		// a hand-back from before Causes were recorded has no Cause, and so no steps
		started('5', 0);
		log('5', 12, { kind: 'handed', to: 'human', why: 'the Review asks for changes' });
		expect(of('2')[0]).toMatchObject({ cause: 'review', handBackSteps: steps });
		expect(of('3')[0]).toMatchObject({ handBackSteps: [{ cause: 'tripwire' }] });
		expect(of('4')[0]).toMatchObject({ handBackSteps: [{ cause: 'stranded' }] });
		expect(of('5')[0]).not.toHaveProperty('handBackSteps');
		const latest = readFactory(root, { now: () => now, alive: () => true }).latest;
		expect(latest?.get('2')?.handBackSteps).toEqual(steps);
		const client = readRun(root, { now: () => now, alive: () => true });
		const repo = client.supported ? client.builds : [];
		expect(repo.find((b) => b.feature.id === '2')?.handBackSteps).toEqual(steps);
		expect(repo.find((b) => b.feature.id === '3')?.handBackSteps).toEqual([{ cause: 'tripwire' }]);
	});

	it("reads a build in a Slot as Building, with no duration, its Session's latest Tool call as its last step, and what its Sessions cost so far", () => {
		started('8', 0);
		session('8', 10, 'build', { usd: 2, took: 9 });
		mkdirSync(join(root, '.factory', 'logs'), { recursive: true });
		writeFileSync(
			join(root, '.factory', 'logs', 'live.jsonl'),
			[
				{
					type: 'assistant',
					message: { content: [{ type: 'text', text: 'Looking at the form.' }] }
				},
				{
					type: 'assistant',
					message: {
						content: [{ type: 'tool_use', name: 'Bash', input: { command: 'npm   test' } }]
					}
				},
				// text after the call does not take its place
				{ type: 'assistant', message: { content: [{ type: 'text', text: 'Waiting for it.' }] } }
			]
				.map((line) => JSON.stringify(line))
				.join('\n')
		);
		const wrote = new Date(t(105));
		utimesSync(join(root, '.factory', 'logs', 'live.jsonl'), wrote, wrote);
		status().doing(slot('8', 'build', 'live'));
		expect(of('8')).toEqual([
			{
				feature: '8',
				title: 'Feature 8',
				kind: 'build',
				state: 'building',
				nth: 1,
				startedAt: t(0),
				durationMs: null,
				costUsd: 2,
				base: 'main',
				branch: 'factory/8',
				lastStep: 'Bash: npm test',
				reason: null,
				pullUrl: null,
				// the latest of the step's start, the Logbook's entry and the log's write
				lastActivityAt: t(105),
				// the step began after the Session, so none of its Sessions count; no cap is known without `capOf`
				sessionUsd: 0,
				capUsd: null
			}
		]);
	});

	it('reads when a Build in a Slot last showed life: the latest of the step’s start, a Logbook entry and a write to its Session’s log', () => {
		started('20', 0);
		log('20', 130, { kind: 'handed', to: 'needsInfo', why: 'a Ticket asked' });
		mkdirSync(join(root, '.factory', 'logs'), { recursive: true });
		const logFile = join(root, '.factory', 'logs', 'live-20.jsonl');
		writeFileSync(logFile, '{}\n');
		const wrote = new Date(t(120));
		utimesSync(logFile, wrote, wrote);
		const file = status();
		file.doing(slot('20', 'build', 'live-20'));
		// the Logbook's entry at minute 130 is the latest
		expect(of('20').at(-1)?.lastActivityAt).toBe(t(130));
		utimesSync(logFile, new Date(t(140)), new Date(t(140)));
		expect(of('20').at(-1)?.lastActivityAt).toBe(t(140));
		// a step that began later than all of them
		file.doing({ ...slot('20', 'build', 'live-20'), startedAt: t(150) });
		expect(of('20').at(-1)?.lastActivityAt).toBe(t(150));
		// no Transcript yet: the step's start and the Logbook are all there is
		file.doing({ ...slot('20', 'build', null), startedAt: t(100) });
		expect(of('20').at(-1)?.lastActivityAt).toBe(t(130));
	});

	it('reads what the running work’s Sessions cost and its cap, only for a Build in a Slot', () => {
		started('21', 0);
		const own = { ...slot('21', 'build'), ticket: '9' };
		// a Ticket's own Sessions since the Feature began count; another Ticket's, and one before the Feature, do not
		const line = (ticket: string | null, minute: number, usd: number, id: string) =>
			record(ledgerPath(root), {
				at: t(minute),
				repo: 'o/app',
				feature: '21',
				ticket,
				branch: 'factory/21',
				step: 'build',
				session: id,
				costUsd: usd,
				outcome: 'ok'
			});
		line('9', 85, 5, 'before');
		line('9', 95, 3, 'a');
		line('9', 98, 4, 'b');
		line('8', 99, 7, 'other');
		status().doing(own);
		const view = readFactory(root, { now: () => now, alive: () => true });
		const caps: Building['step'][] = [];
		const [live] = readBuilds(root, view, {
			capOf: (step) => {
				caps.push(step);
				return 15;
			}
		});
		expect(live).toMatchObject({ state: 'building', sessionUsd: 7, capUsd: 15 });
		expect(caps).toEqual(['build']);
	});

	it('adds the running Session, estimated from its Transcript, and counts its ledger line once when it ends', () => {
		started('22', 0);
		const own = { ...slot('22', 'build', 'live-22'), ticket: '9' };
		record(ledgerPath(root), {
			at: t(95),
			repo: 'o/app',
			feature: '22',
			ticket: '9',
			branch: 'factory/22',
			step: 'build',
			session: 'earlier',
			costUsd: 3,
			outcome: 'failed'
		});
		mkdirSync(join(root, '.factory', 'logs'), { recursive: true });
		// a million output tokens on Claude Opus 5.5 is $20
		writeFileSync(
			join(root, '.factory', 'logs', 'live-22.jsonl'),
			JSON.stringify({
				type: 'assistant',
				message: { id: 'm1', model: 'claude-opus-5-5', usage: { output_tokens: 1_000_000 } }
			}) + '\n'
		);
		status().doing(own);
		const read = () =>
			readBuilds(root, readFactory(root, { now: () => now, alive: () => true }), {
				capOf: () => 30
			})[0];
		expect(read()).toMatchObject({ state: 'building', sessionUsd: 23, capUsd: 30 });
		// what the Session in flight has cost, which no ledger line holds yet, on its own, so a view adds it to what the Build's lines cost
		expect(read()?.inFlightUsd).toBe(20);
		// the Session ended on its result line, and its line is in the ledger, while the Slot still names it
		appendFileSync(
			join(root, '.factory', 'logs', 'live-22.jsonl'),
			JSON.stringify({ type: 'result', total_cost_usd: 20 }) + '\n'
		);
		record(ledgerPath(root), {
			at: t(99),
			repo: 'o/app',
			feature: '22',
			ticket: '9',
			branch: 'factory/22',
			step: 'build',
			session: 'live-22',
			costUsd: 20,
			outcome: 'ok'
		});
		expect(read()?.sessionUsd).toBe(23);
		// once its ledger line is written, nothing is in flight
		expect(read()).not.toHaveProperty('inFlightUsd');
	});

	it('reads a Transcript again once its Session has left the Slot and come back', () => {
		started('24', 0);
		mkdirSync(join(root, '.factory', 'logs'), { recursive: true });
		const logFile = join(root, '.factory', 'logs', 'live-24.jsonl');
		const message = (tokens: number) =>
			JSON.stringify({
				type: 'assistant',
				message: { id: 'm1', model: 'claude-opus-5-5', usage: { output_tokens: tokens } }
			}) + '\n';
		// same size, different cost: a cached read gives the old cost, a fresh one the new
		writeFileSync(logFile, message(1_000_000));
		const file = status();
		file.doing(slot('24', 'build', 'live-24'));
		const read = () =>
			readBuilds(root, readFactory(root, { now: () => now, alive: () => true }), {})[0];
		expect(read()?.sessionUsd).toBe(20);
		// the Session leaves its Slot, and the next read drops its cached cost
		file.finished('24');
		readBuilds(root, readFactory(root, { now: () => now, alive: () => true }), {});
		writeFileSync(logFile, message(2_000_000));
		file.doing(slot('24', 'build', 'live-24'));
		expect(read()?.sessionUsd).toBe(40);
	});

	it("counts a Pull-check fix that resumes the build's Session by its own messages, not the build's", () => {
		started('23', 0);
		const message = (id: string) =>
			JSON.stringify({
				type: 'assistant',
				message: { id, model: 'claude-opus-5-5', usage: { output_tokens: 1_000_000 } }
			});
		// the build's Session ran before the step began, then the Pull-check fix resumed it and is still running
		record(ledgerPath(root), {
			at: t(50),
			repo: 'o/app',
			feature: '23',
			ticket: '9',
			branch: 'factory/23',
			step: 'build',
			session: 'build-23',
			costUsd: 20,
			outcome: 'built'
		});
		mkdirSync(join(root, '.factory', 'logs'), { recursive: true });
		writeFileSync(
			join(root, '.factory', 'logs', 'build-23.jsonl'),
			[message('m1'), JSON.stringify({ type: 'result', total_cost_usd: 20 }), message('m2')]
				.map((l) => l + '\n')
				.join('')
		);
		status().doing(slot('23', 'pullChecks', 'build-23'));
		const [live] = readBuilds(root, readFactory(root, { now: () => now, alive: () => true }), {
			capOf: () => 30
		}).filter((b) => b.state === 'building');
		// $20 for the fix in flight, from its one message; the build's $20 is not the fix's
		expect(live?.sessionUsd).toBe(20);
	});

	it("says the Feature's latest Logbook entry when the running Session has no line yet", () => {
		started('8', 0);
		log('8', 3, { kind: 'ticketStarted' }, { ticket: '81' });
		status().doing(slot('8', 'build'));
		expect(of('8')[0]).toMatchObject({ state: 'building', lastStep: 'Ticket started' });
	});

	it('reads a Pull-check fix or a Conflict fix in a Slot as a Building Build after the build that opened the draft', () => {
		started('9', 0);
		log('9', 20, { kind: 'pullOpened', url: 'https://github.com/o/app/pull/4', created: true });
		status().doing(slot('9', 'pullChecks'));
		expect(of('9').map((b) => [b.nth, b.kind, b.state, b.startedAt, b.pullUrl])).toEqual([
			[1, 'build', 'draftOpened', t(0), 'https://github.com/o/app/pull/4'],
			[2, 'pullCheckFix', 'building', t(90), 'https://github.com/o/app/pull/4']
		]);
	});

	it('reads a build of a Logbook that did not record its start from the Slot that holds it', () => {
		session('10', 3, 'build');
		status().doing(slot('10', 'build'));
		expect(of('10')).toMatchObject([
			{ kind: 'build', state: 'building', startedAt: t(90), nth: 1 }
		]);
	});

	it('reads each Feature waiting for a Slot as a Queued Build, the next of its Feature, with no start, time or cost', () => {
		started('11', 0);
		log('11', 5, { kind: 'handed', to: 'human', why: 'a person has to look' });
		status().refreshed(
			[
				{ id: '11', title: 'Again' },
				{ id: '12', title: 'New' }
			],
			{
				items: [],
				trackerCannotList: false
			}
		);
		const queued = builds().filter((b) => b.state === 'queued');
		expect(queued).toEqual([
			expect.objectContaining({
				feature: '11',
				title: 'Again',
				nth: 2,
				startedAt: null,
				durationMs: null,
				costUsd: 0,
				base: 'main',
				branch: 'factory/11'
			}),
			expect.objectContaining({ feature: '12', title: 'New', nth: 1, kind: 'build' })
		]);
	});

	it('takes the Queue it is given over the one status.json keeps, and leaves a Feature in a Slot out of it', () => {
		const file = status();
		file.refreshed([{ id: '13', title: 'Stale' }], { items: [], trackerCannotList: false });
		file.doing(slot('14', 'build'));
		const view = readFactory(root, { now: () => now, alive: () => true });
		const queuedOf = (queue?: { id: string; title?: string }[]) =>
			readBuilds(root, view, queue === undefined ? {} : { queue })
				.filter((b) => b.state === 'queued')
				.map((b) => b.feature);
		expect(queuedOf()).toEqual(['13']);
		expect(queuedOf([{ id: '14' }, { id: '15', title: 'Fresh' }])).toEqual(['15']);
	});

	it('knows which Logbook decisions open a Build, as the Logbook page numbers them', () => {
		const entry = (minute: number, decision: Decision, session?: string): LogbookEntry => ({
			at: t(minute),
			feature: '1',
			...decision,
			...(session === undefined ? {} : { session })
		});
		const started = entry(0, { kind: 'buildStarted', by: 'go', branch: 'b', workflow: null });
		const fix = entry(
			20,
			{ kind: 'pullFix', round: 1, rounds: 1, failing: [], end: 'faulted', why: 'x' },
			'f1'
		);
		const conflict = entry(40, {
			kind: 'fault',
			place: 'in Conflict fix 2',
			why: 'x',
			passing: false
		});
		expect(
			buildOpenings([
				started,
				entry(1, { kind: 'ticketStarted' }),
				entry(2, { kind: 'fault', place: 'in the Review', why: 'x', passing: false }),
				fix,
				// the fault the fix's push ended on is part of the fix, not a Build of its own
				entry(
					20,
					{
						kind: 'fault',
						place: 'in Pull-check fix 1',
						where: { kind: 'pullFix', round: 1 },
						why: 'x',
						passing: false
					},
					'f1'
				),
				conflict
			])
		).toEqual([started, fix, conflict]);
	});
});
