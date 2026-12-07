// The Builds of a repo, read from .factory/ in a temporary folder: the Logbooks, the ledger and status.json, as a run writes them.
import { appendFileSync, mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { opensBuild, readBuilds, type Build } from './builds.js';
import { fileSpend, ledgerPath, record } from './ledger.js';
import { fileLogbook, type Decision, type LogbookEntry } from './logbook.js';
import { STOPPED_BY_A_PERSON } from './standing.js';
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

describe('the Builds of a repo', () => {
	it('reads nothing from a repo with no .factory/', () => {
		expect(builds()).toEqual([]);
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

	it('reads a Pull-check fix, a Conflict fix and a Feedback round as Builds of their own, numbered after the build, each still naming the draft', () => {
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
		session('1', 80, 'conflicts', { id: 'merge1', usd: 0.5, took: 8 });
		log(
			'1',
			80,
			{
				kind: 'conflictFix',
				round: 1,
				rounds: 2,
				conflicting: ['a.ts'],
				end: 'gaveUp',
				why: 'it\ncould not\nmerge'
			},
			{ session: 'merge1' }
		);
		started('1', 95, 'feedback');
		session('1', 100, 'feedback', { usd: 0.75, took: 4 });
		log('1', 101, { kind: 'feedbackRound', end: 'answered', answered: ['c1'], left: [] });
		log('1', 101, { kind: 'pullOpened', url: 'https://github.com/o/app/pull/9', created: false });
		const all = of('1');
		expect(all.map((b) => [b.nth, b.kind, b.state])).toEqual([
			[1, 'build', 'draftOpened'],
			[2, 'pullCheckFix', 'draftOpened'],
			[3, 'conflictFix', 'handedBack'],
			[4, 'feedbackRound', 'draftOpened']
		]);
		const [, pullFix, conflictFix, feedback] = all;
		expect(pullFix).toMatchObject({
			startedAt: t(55),
			durationMs: 5 * 60_000,
			costUsd: 0.25,
			pullUrl: 'https://github.com/o/app/pull/9',
			base: 'main'
		});
		// the reason is one line
		expect(conflictFix).toMatchObject({ reason: 'it could not merge', costUsd: 0.5 });
		expect(feedback).toMatchObject({ startedAt: t(95), costUsd: 0.75 });
		// the first build's cost holds none of the later Builds' Sessions
		expect(all[0]?.costUsd).toBe(1);
	});

	it('reads a build that faulted as Failed, with the fault as its reason', () => {
		started('2', 0);
		log('2', 12, {
			kind: 'fault',
			place: 'while building Ticket #3',
			why: 'the Session ran out of budget',
			passing: false
		});
		expect(of('2')).toMatchObject([
			{ state: 'failed', reason: 'the Session ran out of budget', durationMs: 12 * 60_000 }
		]);
	});

	it('reads a fix round that faulted in its Session as a Failed Build of its own, after the build that opened the draft', () => {
		started('2', 0);
		log('2', 20, { kind: 'pullOpened', url: 'https://github.com/o/app/pull/2', created: true });
		log('2', 70, {
			kind: 'fault',
			place: 'in Pull-check fix 1',
			why: 'git push was refused',
			passing: true
		});
		expect(of('2').map((b) => [b.kind, b.state, b.reason])).toEqual([
			['build', 'draftOpened', null],
			['pullCheckFix', 'failed', 'git push was refused']
		]);
	});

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

	it('reads a build handed to a person as Handed back, with why', () => {
		started('3', 0);
		log('3', 5, { kind: 'handed', to: 'needsInfo', why: 'the Preflight asked 2 questions' });
		expect(of('3')).toMatchObject([
			{ state: 'handedBack', reason: 'the Preflight asked 2 questions' }
		]);
	});

	it('reads work a person stopped as Stopped, from the Logbook or from the ledger', () => {
		started('4', 0);
		log('4', 6, { kind: 'thrownAway', branch: null, why: STOPPED_BY_A_PERSON });
		started('5', 0);
		session('5', 4, 'build', { outcome: STOPPED_BY_A_PERSON });
		expect(of('4')).toMatchObject([{ state: 'stopped', reason: STOPPED_BY_A_PERSON }]);
		expect(of('5')).toMatchObject([{ state: 'stopped', reason: STOPPED_BY_A_PERSON }]);
	});

	it('reads a paused build as Stopped, saying it was paused', () => {
		started('6', 0);
		log('6', 9, { kind: 'paused', why: 'the daily limit was reached' });
		expect(of('6')).toMatchObject([
			{ state: 'stopped', reason: 'paused: the daily limit was reached' }
		]);
	});

	it('reads a build with no end, whose run is gone, as Stopped, and does not read it as Building', () => {
		started('7', 0);
		status().doing(slot('7', 'build'));
		expect(builds({ alive: true }).find((b) => b.feature === '7')?.state).toBe('building');
		expect(builds({ alive: false }).find((b) => b.feature === '7')).toMatchObject({
			state: 'stopped',
			reason: 'the run ended before it did'
		});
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
		const entry = (decision: Decision): LogbookEntry => ({ at: t(0), feature: '1', ...decision });
		expect(opensBuild(entry({ kind: 'buildStarted', by: 'go', branch: 'b', workflow: null }))).toBe(
			true
		);
		expect(
			opensBuild(entry({ kind: 'pullFix', round: 1, rounds: 1, failing: [], end: 'pushed' }))
		).toBe(true);
		expect(
			opensBuild(entry({ kind: 'fault', place: 'in Conflict fix 2', why: 'x', passing: false }))
		).toBe(true);
		expect(
			opensBuild(entry({ kind: 'fault', place: 'in the Review', why: 'x', passing: false }))
		).toBe(false);
		expect(opensBuild(entry({ kind: 'ticketStarted' }))).toBe(false);
	});
});
