import { spawnSync } from 'node:child_process';
import { appendFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ownLogin } from './fakes/login.js';
import { fileSpend, record } from './ledger.js';
import { type Decision, fileLogbook, type LogbookEntry, type Place } from './logbook.js';
import {
	fileLoginPauses,
	loginPausePath,
	pauseOwner,
	type LoginPause,
	type PauseOwner
} from './login-pause.js';
import type { Entry } from './spend.js';
import { endedFeatures, faultsNoLogbookHolds, readFactory } from './status-reader.js';
import { StatusFile, type Status } from './status.js';
import { statusFile } from './fakes/status.js';

// the machine's own Claude login and its Pause never reach a read
ownLogin();
let root: string;
beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), 'nightjar-reader-'));
	mkdirSync(join(root, '.factory', 'logs'), { recursive: true });
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

const at = new Date(2026, 9, 30, 9, 0);
const live = () => true;
const dead = () => false;

const status = () =>
	new StatusFile({
		path: join(root, '.factory', 'status.json'),
		spend: fileSpend(join(root, '.factory', 'runs.jsonl')),
		now: () => at,
		pid: 42,
		dailyUsd: 60
	});

const building = (session: string | null) =>
	({
		kind: 'building',
		feature: '1',
		ticket: '2',
		step: 'build',
		round: 1,
		rounds: 3,
		session,
		startedAt: at.toISOString()
	}) as const;

const log = (session: string, lines: readonly unknown[]) =>
	writeFileSync(
		join(root, '.factory', 'logs', `${session}.jsonl`),
		lines.map((l) => (typeof l === 'string' ? l : JSON.stringify(l))).join('\n') + '\n'
	);

const assistant = (...content: unknown[]) => ({ type: 'assistant', message: { content } });

const runs = () => join(root, '.factory', 'runs.jsonl');

const entry = (feature: string, costUsd: number, when = at): Entry => ({
	at: when.toISOString(),
	repo: 'o/r',
	feature,
	ticket: null,
	branch: 'b',
	step: 'build',
	session: 's',
	costUsd,
	outcome: 'built'
});

const ledger = (feature: string, costUsd: number, when = at) =>
	record(runs(), entry(feature, costUsd, when));

// a build from the Go began on a Feature
const began = (feature: string, when: Date) =>
	fileLogbook(root).write({
		kind: 'buildStarted',
		by: 'go',
		branch: 'b',
		workflow: null,
		feature,
		at: when.toISOString()
	});

describe('readFactory', () => {
	it('reads no status.json as none, with nothing to show', () => {
		expect(readFactory(root, { alive: live })).toEqual({
			status: null,
			stopped: false,
			tail: [],
			completed: [],
			builds: [],
			latest: new Map(),
			drafts: new Map(),
			featureCostUsd: 0,
			builtToday: 0,
			week: { completed: 0, failed: 0, handed: 0, spentUsd: 0 },
			medianTicketMs: null
		});
	});

	describe("the Claude login's Pause while a run is going", () => {
		const ann = { kind: 'known', email: 'ann@x.io', organization: 'Acme' } as const;
		const bob = { ...ann, email: 'bob@x.io' };
		const token = { kind: 'token' } as const;
		const until = new Date(at.getTime() + 3_600_000).toISOString();
		const shown = (run: Partial<Status>, alive = live) => {
			statusFile(root, run);
			return readFactory(root, { alive, now: () => at }).loginPause !== undefined;
		};
		const store = (
			by: PauseOwner | null,
			limit: LoginPause['limit'] = 'usage',
			path = loginPausePath(process.env)
		) =>
			fileLoginPauses(path, by).write(
				{ limit, window: 'weekly', fill: 100, reset: until, until, at: at.toISOString() },
				at
			);

		it('is that of the login the run uses, not of the person’s own, though that one would hold the run', () => {
			const login = join(root, '.claude-work', 'nightjar-pause.json');
			const run = { claudeAccount: bob, login };
			for (const [by, limit] of [
				[null, 'usage'],
				[pauseOwner(token, 'abc'), 'reserve']
			] as const) {
				rmSync(loginPausePath(process.env), { force: true });
				store(by, limit);
				expect(shown(run)).toBe(false);
				// an older Nightjar's run did not say its login, and with no run going the page is the person's own
				expect(shown({ claudeAccount: bob })).toBe(true);
				expect(shown({ ...run, doing: { kind: 'off' } })).toBe(true);
				expect(shown(run, dead)).toBe(true);
			}
			rmSync(loginPausePath(process.env));
			store(pauseOwner(bob, null), 'usage', login);
			expect(shown(run)).toBe(true);
			expect(shown(run, dead)).toBe(false);
		});

		it('is left out when it does not hold that run, and shown when it does', () => {
			store(pauseOwner(ann, null));
			expect(shown({ claudeAccount: bob })).toBe(false);
			expect(shown({ claudeAccount: token, tokenFingerprint: 'abc' })).toBe(false);
			expect(shown({ claudeAccount: ann })).toBe(true);
			// a run on the API key, or of an older Nightjar, names nobody
			expect(shown({})).toBe(true);
		});

		it('goes by the fingerprint of the token the run uses', () => {
			store(pauseOwner(token, 'abc'));
			expect(shown({ claudeAccount: token, tokenFingerprint: 'abc' })).toBe(true);
			expect(shown({ claudeAccount: token, tokenFingerprint: 'def' })).toBe(false);
		});

		it('is that of the run’s whole Login pool, left out while one of its logins is free', () => {
			const path = (name: string) => join(root, `.claude-${name}`, 'nightjar-pause.json');
			const pool = [
				{ name: 'work', paths: [path('work')], account: ann },
				{ name: 'home', paths: [path('home')], account: bob }
			];
			const run = { claudeAccount: ann, login: path('work'), pool };
			store(pauseOwner(ann, null), 'usage', path('work'));
			expect(shown(run)).toBe(false);
			store(pauseOwner(bob, null), 'reserve', path('home'));
			expect(shown(run)).toBe(true);
			const { loginPause } = readFactory(root, { alive: live, now: () => at });
			expect(loginPause?.logins?.map((login) => [login.name, login.limit])).toEqual([
				['work', 'usage'],
				['home', 'reserve']
			]);
		});

		it('stands beside what each login of the pool is: free, paused until when, or signed out', () => {
			const path = (name: string) => join(root, `.claude-${name}`, 'nightjar-pause.json');
			const pool = [
				{ name: 'work', paths: [path('work')], account: ann },
				{ name: 'out', paths: [path('out')], account: bob, signedOut: true, fromStart: true },
				{ name: 'home', paths: [path('home')], account: bob }
			];
			store(pauseOwner(ann, null), 'usage', path('work'));
			const read = (run: Partial<Status>) => {
				statusFile(root, run);
				return readFactory(root, { alive: live, now: () => at }).pool;
			};
			expect(read({ claudeAccount: ann, login: path('work'), pool })).toEqual([
				{
					name: 'work',
					account: ann,
					state: 'paused',
					pause: { name: 'work', limit: 'usage', window: 'weekly', until }
				},
				{ name: 'out', account: bob, state: 'signedOut', pause: null },
				{ name: 'home', account: bob, state: 'free', pause: null }
			]);
			// a run on one login, and one of an older Nightjar, says nothing of a pool
			expect(read({ claudeAccount: ann })).toBeUndefined();
		});

		it('is left out while the run spends paid overage on a login of its Login pool, whose Pause stands', () => {
			const path = (name: string) => join(root, `.claude-${name}`, 'nightjar-pause.json');
			const pool = [
				{ name: 'work', paths: [path('work')], account: ann },
				{ name: 'home', paths: [path('home')], account: bob }
			];
			store(pauseOwner(ann, null), 'overage', path('work'));
			store(pauseOwner(bob, null), 'usage', path('home'));
			expect(shown({ claudeAccount: ann, pool })).toBe(true);
			expect(shown({ claudeAccount: ann, pool, useOverage: true })).toBe(false);
		});

		it('is shown whoever stored it with no run going', () => {
			store(pauseOwner(ann, null));
			expect(shown({ claudeAccount: bob, doing: { kind: 'off' } })).toBe(true);
			expect(shown({ claudeAccount: bob }, dead)).toBe(true);
		});
	});

	it('names a Feature waiting for its next try after a passing fault, from its Logbook, until that time comes', () => {
		const until = new Date(at.getTime() + 5 * 60_000);
		fileLogbook(root).write({
			at: at.toISOString(),
			feature: '7',
			kind: 'retry',
			why: 'read ECONNRESET\nat Socket',
			attempt: 1,
			of: 3,
			until: until.toISOString()
		});
		expect(readFactory(root, { alive: live, now: () => at }).retrying).toEqual(
			new Map([['7', { why: 'read ECONNRESET', attempt: 2, of: 3, until: until.toISOString() }]])
		);
		expect(readFactory(root, { alive: live, now: () => until }).retrying).toBeUndefined();
	});

	it('reads the last seven days from the ledger, the finished runs and the hand-backs, and no more', () => {
		const now = new Date(2026, 9, 30, 9, 0);
		const ledgerFile = join(root, '.factory', 'runs.jsonl');
		const lineAt = (when: Date, costUsd: number) =>
			record(ledgerFile, {
				at: when.toISOString(),
				repo: 'o/r',
				feature: '1',
				ticket: null,
				branch: 'b',
				step: 'build',
				session: 's',
				costUsd,
				outcome: 'built'
			});
		lineAt(new Date(2026, 9, 23, 23, 0), 50);
		lineAt(new Date(2026, 9, 24, 0, 0), 1);
		lineAt(new Date(2026, 9, 30, 8, 0), 2);
		const statusAt = (when: Date) =>
			new StatusFile({
				path: join(root, '.factory', 'status.json'),
				spend: fileSpend(ledgerFile),
				now: () => when,
				pid: 1,
				dailyUsd: 8
			});
		const logbook = fileLogbook(root);
		const built = (feature: string, when: Date, end: Decision & Place) => {
			began(feature, when);
			logbook.write({ ...end, feature, at: when.toISOString() });
		};
		// a draft before the week, a draft in it, and a Ticket handed to a person
		built('7', new Date(2026, 9, 22, 12), { kind: 'pullOpened', url: 'u', created: true });
		built('8', new Date(2026, 9, 26, 12), { kind: 'pullOpened', url: 'u', created: true });
		built('10', new Date(2026, 9, 28, 12), {
			kind: 'handed',
			to: 'needsInfo',
			why: 'needs info',
			ticket: '11'
		});
		// a fault that stopped the run before the Feature's Logbook could say so: only status.json has it
		statusAt(new Date(2026, 9, 27, 12)).happened({ kind: 'failed', feature: '9', why: 'red' });
		expect(readFactory(root, { alive: live, now: () => now }).week).toEqual({
			completed: 1,
			failed: 1,
			handed: 1,
			spentUsd: 3
		});
	});

	it('leaves a Build that a person stopped or a Pause ended out of the week', () => {
		const now = new Date(2026, 9, 30, 9, 0);
		const logbook = fileLogbook(root);
		const when = new Date(2026, 9, 27, 12);
		for (const [feature, end] of [
			['1', { kind: 'stopped' }],
			['2', { kind: 'paused', why: 'the usage reserve' }]
		] as const) {
			began(feature, when);
			logbook.write({ ...end, feature, at: when.toISOString() });
		}
		expect(readFactory(root, { alive: live, now: () => now }).week).toEqual({
			completed: 0,
			failed: 0,
			handed: 0,
			spentUsd: 0
		});
	});

	it('takes a fault from status.json only when its Feature has no Logbook fault for it', () => {
		const entry = (feature: string, minute: number, rest: Decision): LogbookEntry => ({
			at: new Date(2026, 9, 27, 12, minute).toISOString(),
			feature,
			...rest
		});
		const started = (feature: string, minute: number) =>
			entry(feature, minute, { kind: 'buildStarted', by: 'go', branch: 'b', workflow: null });
		const fault = (feature: string, minute: number) =>
			entry(feature, minute, { kind: 'fault', place: 'in the Review', why: 'x', passing: false });
		const event = (feature: string, minute: number) =>
			({
				kind: 'failed',
				seq: minute,
				feature,
				why: 'x',
				at: new Date(2026, 9, 27, 12, minute).toISOString()
			}) as const;
		const books = new Map<string, readonly LogbookEntry[]>([
			// the Logbook has the fault, written just before the event
			['1', [started('1', 0), fault('1', 5)]],
			// the Logbook's fault is of an earlier Build: this Build's fault only status.json has
			['2', [started('2', 0), fault('2', 5), started('2', 10)]],
			// no Logbook at all
			['3', []]
		]);
		const held = faultsNoLogbookHolds(books, [
			event('1', 6),
			event('2', 15),
			event('3', 6),
			event('4', 6)
		]);
		expect(held.map((f) => f.feature)).toEqual(['2', '3', '4']);
	});

	it('counts every Feature that ended in the week, past the ten events status.json keeps', () => {
		const now = new Date(2026, 9, 30, 9, 0);
		const at = (day: number) => new Date(2026, 9, day, 12);
		const statusAt = (when: Date) =>
			new StatusFile({
				path: join(root, '.factory', 'status.json'),
				spend: fileSpend(join(root, '.factory', 'runs.jsonl')),
				now: () => when,
				pid: 1,
				dailyUsd: 8
			});
		const logbook = fileLogbook(root);
		// three Features of four Tickets each, every one a draft pull request, as a run records them: fifteen events in all
		for (const [feature, day] of [
			['7', 25],
			['8', 26],
			['9', 27]
		] as const) {
			for (const ticket of ['1', '2', '3', '4'])
				statusAt(at(day)).happened({ kind: 'built', feature, ticket });
			statusAt(at(day)).happened({ kind: 'pull', feature, url: `https://x.test/${feature}` });
			began(feature, at(day));
			logbook.write({
				kind: 'pullOpened',
				url: `https://x.test/${feature}`,
				created: true,
				feature,
				at: at(day).toISOString()
			});
		}
		// a Feature that failed and one handed to a person, early in the week, with their events long gone from status.json
		began('10', at(24));
		began('11', at(24));
		logbook.write({
			kind: 'fault',
			place: 'in the Review',
			why: 'gh failed',
			passing: false,
			feature: '10',
			at: at(24).toISOString()
		});
		logbook.write({
			kind: 'handed',
			to: 'needsInfo',
			why: 'needs info',
			feature: '11',
			ticket: '12',
			at: at(24).toISOString()
		});
		expect(readFactory(root, { alive: live, now: () => now }).week).toEqual({
			completed: 3,
			failed: 1,
			handed: 1,
			spentUsd: 0
		});
	});

	it("adds up the current Feature's cost and the Tickets built today, from the ledger", () => {
		ledger('1', 1.5);
		ledger('1', 0.25);
		ledger('2', 9);
		status().doing(building(null));
		const view = readFactory(root, { alive: live, now: () => at });
		expect(view.featureCostUsd).toBe(1.75);
		expect(view.builtToday).toBe(3);
		status().doing({ kind: 'off' });
		expect(readFactory(root, { alive: live, now: () => at }).featureCostUsd).toBe(0);
	});

	it("gives each busy Slot's build its own Session tail and cost, oldest first", () => {
		ledger('1', 1.5);
		ledger('3', 0.5);
		log('one', [assistant({ type: 'text', text: 'from one' })]);
		log('three', [assistant({ type: 'text', text: 'from three' })]);
		const file = status();
		file.doing(building('one'));
		file.doing({ ...building('three'), feature: '3' });
		const view = readFactory(root, { alive: live, now: () => at });
		expect(view.builds?.map((b) => [b.build.feature, b.tail, b.costUsd])).toEqual([
			['1', ['from one'], 1.5],
			['3', ['from three'], 0.5]
		]);
		// the single-build fields follow the oldest, for an older reader
		expect(view.tail).toEqual(['from one']);
		expect(view.featureCostUsd).toBe(1.5);
	});

	it('reads the one build of an older file, which has no builds, as one entry', () => {
		log('old', [assistant({ type: 'text', text: 'from old' })]);
		statusFile(root, {
			at: '2026-01-01T10:00:00.000Z',
			spentTodayUsd: 0,
			dailyUsd: 60,
			pid: 42,
			recent: [],
			doing: building('old')
		});
		const view = readFactory(root, { alive: live, now: () => at });
		expect(view.builds?.map((b) => b.tail)).toEqual([['from old']]);
	});

	it('carries the title of a pull or failed event to Completed', () => {
		const file = status();
		file.happened({ kind: 'pull', feature: '1', title: 'Dark mode', url: 'https://pr/1' });
		file.happened({ kind: 'failed', feature: '2', why: 'check red' });
		const { completed } = readFactory(root, { alive: live });
		expect(completed.map((c) => (c.event.kind === 'pull' ? c.event.title : 'none'))).toEqual([
			'Dark mode',
			'none'
		]);
	});

	it('gives the status as written and says stopped only when its pid is not alive', () => {
		status().doing(building(null));
		const running = readFactory(root, { alive: (pid) => pid === 42 });
		expect(running.status?.doing).toMatchObject({ kind: 'building', ticket: '2' });
		expect(running.stopped).toBe(false);
		// whatever `doing` says, a dead pid is a stopped run
		expect(readFactory(root, { alive: dead }).stopped).toBe(true);
	});

	it('asks the machine whether the pid is alive when not told', () => {
		// a pid that has just exited, so no machine has it alive
		const exited = spawnSync(process.execPath, ['-e', '']).pid;
		statusFile(root, {
			at: '2026-01-01T10:00:00.000Z',
			spentTodayUsd: 0,
			dailyUsd: 60,
			pid: exited,
			recent: [],
			doing: { kind: 'off' }
		});
		expect(readFactory(root).stopped).toBe(true);
		statusFile(root, {
			at: '2026-01-01T10:00:00.000Z',
			spentTodayUsd: 0,
			dailyUsd: 60,
			pid: process.pid,
			recent: [],
			doing: { kind: 'off' }
		});
		expect(readFactory(root).stopped).toBe(false);
	});

	describe("each Feature's latest Build, by the fold", () => {
		const minute = (m: number) => new Date(at.getTime() + m * 60_000).toISOString();
		const write = (feature: string, m: number, entry: Decision) =>
			fileLogbook(root).write({ at: minute(m), feature, ...entry });
		const started = (feature: string, m: number) =>
			write(feature, m, {
				kind: 'buildStarted',
				by: 'go',
				branch: `nightjar/${feature}`,
				workflow: null
			});
		const opened = (feature: string, m: number) =>
			write(feature, m, {
				kind: 'pullOpened',
				url: `https://code.example/pull/${feature}`,
				created: true
			});

		it('reads a stopped Conflict fix as a stopped Pull-check fix, and a Pause as Paused', () => {
			const fixes: readonly (readonly [string, Decision])[] = [
				['1', { kind: 'conflictFix', round: 1, rounds: 2, end: 'stopped', conflicting: ['a.ts'] }],
				['2', { kind: 'pullFix', round: 1, rounds: 2, end: 'stopped', failing: [] }]
			];
			for (const [feature, fix] of fixes) {
				started(feature, 1);
				opened(feature, 2);
				write(feature, 5, fix);
			}
			started('3', 1);
			write('3', 3, { kind: 'paused', why: 'the limit' });
			const latest = readFactory(root, { alive: dead }).latest;
			expect(latest?.get('1')).toMatchObject({ kind: 'conflictFix', state: 'stopped' });
			expect(latest?.get('2')).toMatchObject({ kind: 'pullCheckFix', state: 'stopped' });
			expect(latest?.get('3')).toMatchObject({
				kind: 'build',
				state: 'paused',
				reason: 'the limit'
			});
		});

		it('reads a Build no entry ended as Building while a live process holds it, else as Failed', () => {
			started('1', 1);
			status().doing(building(null));
			expect(readFactory(root, { alive: live }).latest?.get('1')).toMatchObject({
				state: 'building'
			});
			expect(readFactory(root, { alive: dead }).latest?.get('1')).toMatchObject({
				state: 'failed',
				reason: 'the run that took it ended without an outcome'
			});
		});

		it("keeps the drafts a Feature's Logbook opened", () => {
			started('1', 1);
			opened('1', 2);
			expect(readFactory(root, { alive: dead }).drafts?.get('1')).toEqual([
				{ at: minute(2), url: 'https://code.example/pull/1', created: true }
			]);
		});
	});

	describe('the runs that started and never ended', () => {
		const logbook = () => fileLogbook(root);
		const minute = (m: number) => new Date(at.getTime() + m * 60_000).toISOString();
		// a run's start: the build begins, then working is put on, naming the process that did it when `pid` is given
		const took = (feature: string, m: number, pid?: number) => {
			logbook().write({
				at: minute(m),
				feature,
				kind: 'buildStarted',
				by: 'go',
				branch: `nightjar/${feature}`,
				workflow: null
			});
			logbook().write({
				at: minute(m),
				feature,
				kind: 'signal',
				signal: 'working',
				on: true,
				...(pid === undefined ? {} : { pid })
			});
		};
		const letGo = (feature: string, m: number) =>
			logbook().write({ at: minute(m), feature, kind: 'signal', signal: 'working', on: false });

		it('keeps a run no process holds, with the process its start names and the branch it named', () => {
			took('1', 1, 4242);
			const run = readFactory(root, { alive: dead }).unended?.get('1');
			expect(run).toMatchObject({
				startedAt: minute(1),
				pid: 4242,
				branch: 'nightjar/1'
			});
		});

		it('leaves out a run whose process is alive, and a run that ended', () => {
			took('1', 1, 4242);
			took('2', 2, 4343);
			letGo('2', 5);
			const alive = (pid: number) => pid === 4242;
			expect(readFactory(root, { alive }).unended).toBeUndefined();
			// the same runs, their process gone: only the one that never ended
			expect([...(readFactory(root, { alive: dead }).unended?.keys() ?? [])]).toEqual(['1']);
		});

		it("judges a start that names no process by the one status.json names, the run's before it", () => {
			took('1', 1);
			status().doing({ kind: 'idle', nextPollAt: at.toISOString() });
			// status.json's pid is 42
			expect(readFactory(root, { alive: (pid) => pid === 42 }).unended).toBeUndefined();
			expect([...(readFactory(root, { alive: dead }).unended?.keys() ?? [])]).toEqual(['1']);
		});

		it('is empty with no Logbook', () => {
			expect(readFactory(root, { alive: dead }).unended).toBeUndefined();
		});
	});

	it('reads an old status.json that lacks the newer fields', () => {
		statusFile(root, {
			at: at.toISOString(),
			pid: 42,
			spentTodayUsd: 1,
			dailyUsd: 8,
			doing: building('s1'),
			recent: [{ seq: 1, at: at.toISOString(), kind: 'stale', commit: 'abc' }]
		});
		const view = readFactory(root, { alive: live });
		expect(view.status?.queue).toBeUndefined();
		expect(view.status?.waitingOnYou).toBeUndefined();
		expect(view.completed).toEqual([]);
		expect(view.tail).toEqual([]);
	});

	it("reads an older file with only `doing` as one build, and follows the oldest build of a newer file's `builds`", () => {
		const old = {
			at: at.toISOString(),
			pid: 42,
			spentTodayUsd: 1,
			dailyUsd: 8,
			doing: building('s1'),
			recent: []
		};
		ledger('1', 1.5);
		ledger('7', 4);
		log('s1', [assistant({ type: 'text', text: 'from doing' })]);
		log('s7', [assistant({ type: 'text', text: 'from the newer build' })]);
		statusFile(root, old);
		let view = readFactory(root, { alive: live, now: () => at });
		expect(view.tail).toEqual(['from doing']);
		expect(view.featureCostUsd).toBe(1.5);
		// a newer file: `builds` is read, whatever `doing` says
		const other = { ...building('s7'), feature: '7' };
		statusFile(root, { ...old, doing: building(null), builds: [other] });
		view = readFactory(root, { alive: live, now: () => at });
		expect(view.tail).toEqual(['from the newer build']);
		expect(view.featureCostUsd).toBe(4);
	});

	it('tails the session: assistant text, and each Tool call by its command or file, without results', () => {
		status().doing(building('s1'));
		log('s1', [
			{ type: 'system', subtype: 'init' },
			assistant({ type: 'text', text: 'Reading the\nmarks module.' }),
			assistant({ type: 'tool_use', name: 'Read', input: { file_path: '/w/src/marks.ts' } }),
			{
				type: 'user',
				message: { content: [{ type: 'tool_result', content: 'export const marks = 1' }] }
			},
			assistant(
				{ type: 'tool_use', name: 'Bash', input: { command: 'npm run check' } },
				{ type: 'tool_use', name: 'TodoWrite', input: { todos: [] } }
			),
			{ type: 'result', result: 'done' }
		]);
		expect(readFactory(root, { alive: live }).tail).toEqual([
			'Reading the marks module.',
			'Read: /w/src/marks.ts',
			'Bash: npm run check',
			'TodoWrite'
		]);
	});

	it("marks a Helper's lines in the tail and never shows its Tool call as the Session's current one", () => {
		status().doing(building('s1'));
		log('s1', [
			assistant(
				{ type: 'tool_use', name: 'Bash', input: { command: 'npm test' } },
				{ type: 'tool_use', id: 'a1', name: 'Agent', input: { description: 'read the log' } }
			),
			{
				...assistant(
					{ type: 'text', text: 'Reading the log' },
					{ type: 'tool_use', name: 'Read', input: { file_path: 'check.log' } }
				),
				parent_tool_use_id: 'a1'
			}
		]);
		const [build] = readFactory(root, { alive: live }).builds ?? [];
		expect(build?.tail).toEqual([
			'Bash: npm test',
			'Agent: read the log',
			'[Helper] Reading the log',
			'[Helper] Read: check.log'
		]);
		expect(build?.lastCall).toBe('Agent: read the log');
	});

	it('keeps the last N readable lines, and skips a line that does not parse', () => {
		status().doing(building('s1'));
		log('s1', [
			assistant({ type: 'text', text: 'one' }),
			'{"type":"assistant","message":',
			assistant({ type: 'text', text: 'two' }),
			'not json at all',
			assistant({ type: 'text', text: 'three' }),
			'{"type":"assistant"}',
			assistant({ type: 'text', text: 'four' })
		]);
		expect(readFactory(root, { alive: live, tail: 3 }).tail).toEqual(['two', 'three', 'four']);
	});

	it('has no tail when the session has no log yet, or nothing is building', () => {
		status().doing(building('missing'));
		expect(readFactory(root, { alive: live }).tail).toEqual([]);
		status().doing({ kind: 'idle', nextPollAt: at.toISOString() });
		expect(readFactory(root, { alive: live }).tail).toEqual([]);
	});

	it('lists what completed, the pull and failed events, each with the cost of its own build', () => {
		ledger('1', 1.5);
		ledger('1', 0.5);
		ledger('2', 3);
		// a line written before ids were strings, which `record` no longer writes
		appendFileSync(runs(), `${JSON.stringify({ ...entry('4', 0.25), feature: 4 })}\n`);
		const file = status();
		file.happened({ kind: 'built', feature: '1', ticket: '9' });
		file.happened({ kind: 'pull', feature: '1', url: 'https://pr/1' });
		file.happened({ kind: 'failed', feature: '2', why: 'check red' });
		file.happened({ kind: 'needs-info', feature: '3', ticket: null, why: 'unclear' });
		file.happened({ kind: 'pull', feature: '4', url: 'https://pr/4' });
		file.happened({ kind: 'pull', feature: '5', url: 'https://pr/5' });
		const { completed } = readFactory(root, { alive: live });
		expect(completed.map((c) => [c.event.kind, c.event.feature, c.costUsd])).toEqual([
			['pull', '1', 2],
			['failed', '2', 3],
			['pull', '4', 0.25],
			['pull', '5', 0]
		]);
	});
});

describe('the Conflict work of each Feature', () => {
	it('is that of the pull request its latest Build is on, with none for a Feature no Conflict fix ran on', () => {
		const book = fileLogbook(root);
		const when = (m: number) => new Date(at.getTime() + m * 60_000).toISOString();
		const opened = (feature: string, pull: number, m: number) =>
			book.write({
				kind: 'pullOpened',
				url: `https://example.test/pull/${String(pull)}`,
				created: true,
				feature,
				at: when(m)
			});
		const fixed = (session: string, m: number, usd: number) => {
			record(runs(), { ...entry('1', usd, new Date(when(m))), step: 'conflicts', session });
			book.write({
				kind: 'conflictFix',
				round: 1,
				rounds: 3,
				conflicting: ['src/a.ts'],
				end: 'pushed',
				session,
				feature: '1',
				at: when(m)
			});
		};
		for (const f of ['1', '2']) began(f, at);
		opened('1', 3, 1);
		opened('2', 4, 1);
		fixed('c1', 2, 5);
		// built again, on a pull request of its own
		began('1', new Date(when(3)));
		opened('1', 6, 4);
		fixed('c2', 5, 1);
		const { conflicts } = readFactory(root, { alive: dead });
		expect([...(conflicts?.keys() ?? [])]).toEqual(['1']);
		expect(conflicts?.get('1')).toMatchObject({ fixes: 1, costUsd: 1 });
	});
});

describe('endedFeatures', () => {
	it('names the Features whose latest Build Failed, was Handed back or was Stopped, and no other', () => {
		const book = fileLogbook(root);
		const when = (m: number) => new Date(at.getTime() + m * 60_000).toISOString();
		for (const f of ['1', '2', '3']) began(f, new Date(at.getTime()));
		book.write({
			kind: 'fault',
			place: 'while building',
			why: 'no',
			passing: false,
			feature: '1',
			at: when(1)
		});
		book.write({ kind: 'handed', to: 'human', why: 'help', feature: '2', at: when(1) });
		book.write({
			kind: 'pullOpened',
			url: 'https://example.test/pull/3',
			created: true,
			feature: '3',
			at: when(1)
		});
		expect(endedFeatures(root).sort()).toEqual(['1', '2']);
	});
});

describe('the cost of each build', () => {
	const time = (m: number) => new Date(2026, 9, 30, 9, m);

	it('gives each Completed row only its own build, when a Feature is built again', () => {
		let now = time(0);
		const file = new StatusFile({
			path: join(root, '.factory', 'status.json'),
			spend: fileSpend(join(root, '.factory', 'runs.jsonl')),
			now: () => now,
			pid: 42,
			dailyUsd: 60
		});
		ledger('1', 1, time(5));
		now = time(10);
		file.happened({ kind: 'failed', feature: '1', why: 'check red' });
		ledger('1', 2, time(20));
		now = time(30);
		file.happened({ kind: 'pull', feature: '1', url: 'https://pr/1' });
		const { completed } = readFactory(root, { alive: live });
		expect(completed.map((c) => [c.event.kind, c.costUsd])).toEqual([
			['failed', 1],
			['pull', 2]
		]);
	});

	it('gives the current build only what it spent since it started', () => {
		ledger('1', 1, time(5));
		ledger('1', 2, time(20));
		status().doing({ ...building(null), startedAt: time(15).toISOString() });
		expect(readFactory(root, { alive: live }).featureCostUsd).toBe(2);
	});

	it('splits each build by stage and by model, over the same Sessions as its cost', () => {
		const runs = join(root, '.factory', 'runs.jsonl');
		const line = (step: 'build' | 'fix' | 'review', costUsd: number, when: Date) =>
			record(runs, {
				at: when.toISOString(),
				repo: 'o/r',
				feature: '1',
				ticket: step === 'review' ? null : '2',
				branch: 'b',
				step,
				session: step === 'review' ? 'r' : 's',
				costUsd,
				outcome: 'done',
				...(step === 'review'
					? {
							models: [
								{
									model: 'm',
									inputTokens: 1,
									outputTokens: 2,
									cacheReadTokens: 3,
									cacheWriteTokens: 4,
									costUsd
								}
							]
						}
					: {})
			});
		let now = time(0);
		const file = new StatusFile({
			path: join(root, '.factory', 'status.json'),
			spend: fileSpend(runs),
			now: () => now,
			pid: 42,
			dailyUsd: 60
		});
		line('build', 3, time(5));
		line('fix', 1, time(6));
		line('review', 0.5, time(7));
		now = time(10);
		file.happened({ kind: 'pull', feature: '1', url: 'https://pr/1' });
		line('build', 2, time(20));
		file.doing({ ...building(null), featureStartedAt: time(15).toISOString() });

		const view = readFactory(root, { alive: live });
		const cost = view.completed[0]?.cost;
		expect(cost?.stages).toEqual([
			{ stage: 'tickets', usd: 4, sessions: 2 },
			{ stage: 'review', usd: 0.5, sessions: 1 }
		]);
		expect(cost?.models.map((m) => [m.model, m.costUsd])).toEqual([['m', 0.5]]);
		expect(cost?.unrecorded).toEqual({ sessions: 2, usd: 4 });
		expect(view.featureCost?.stages).toEqual([{ stage: 'tickets', usd: 2, sessions: 1 }]);
		expect(view.featureCost?.usd).toBe(view.featureCostUsd);
	});

	it('counts the Pull-check fix rounds after a draft pull request with the build that opened it', () => {
		const runs = join(root, '.factory', 'runs.jsonl');
		const line = (step: 'build' | 'review' | 'pullChecks', outcome: string, when: Date) =>
			record(runs, {
				at: when.toISOString(),
				repo: 'o/r',
				feature: '1',
				ticket: step === 'build' ? '2' : null,
				branch: 'b',
				step,
				session: `s-${String(when.getTime())}`,
				costUsd: step === 'pullChecks' ? 0.75 : 1,
				outcome,
				...(outcome.endsWith('gave up') ? { failure: 'lasting' as const } : {})
			});
		let now = time(0);
		const file = new StatusFile({
			path: join(root, '.factory', 'status.json'),
			spend: fileSpend(runs),
			now: () => now,
			pid: 42,
			dailyUsd: 60
		});
		line('build', 'built', time(5));
		line('review', 'approve', time(6));
		now = time(10);
		file.happened({ kind: 'pull', feature: '1', url: 'https://pr/1' });
		// the Pull-check fix rounds run later, from the watch, and write no event of their own
		line('pullChecks', 'pull checks 1', time(15));
		line('pullChecks', 'pull checks 2 gave up', time(20));
		// the next build, on a request for changes, fails before it opens a pull request
		line('build', 'failed: red', time(30));
		now = time(35);
		file.happened({ kind: 'failed', feature: '1', why: 'check red' });

		const [pulled, failed] = readFactory(root, { alive: live }).completed;
		expect(pulled?.costUsd).toBe(3.5);
		expect(pulled?.cost?.stages.find((s) => s.stage === 'pullChecks')).toEqual({
			stage: 'pullChecks',
			usd: 1.5,
			sessions: 2
		});
		expect(pulled?.stages?.find((s) => s.stage === 'pullChecks')).toMatchObject({
			state: 'failed',
			sessions: 2,
			usd: 1.5
		});
		// and not with the build after it
		expect(failed?.costUsd).toBe(1);
		expect(failed?.cost?.stages.map((s) => s.stage)).toEqual(['tickets']);
	});

	it('gives each build its stages over the same Sessions, the one in flight its running stage', () => {
		const runs = join(root, '.factory', 'runs.jsonl');
		const line = (
			step: 'build' | 'fix' | 'review',
			session: string,
			outcome: string,
			when: Date,
			failure?: 'lasting'
		) =>
			record(runs, {
				at: when.toISOString(),
				repo: 'o/r',
				feature: '1',
				ticket: step === 'review' ? null : '2',
				branch: 'b',
				step,
				session,
				costUsd: 1,
				outcome,
				...(failure === undefined ? {} : { failure })
			});
		let now = time(0);
		const file = new StatusFile({
			path: join(root, '.factory', 'status.json'),
			spend: fileSpend(runs),
			now: () => now,
			pid: 42,
			dailyUsd: 60
		});
		line('build', 's', 'built', time(5));
		line('fix', 's', 'round 1 gave up', time(6), 'lasting');
		now = time(10);
		file.happened({ kind: 'failed', feature: '1', why: 'check red' });
		line('build', 't', 'built', time(20));
		line('review', 'r', 'approve', time(25));
		now = time(30);
		file.happened({ kind: 'pull', feature: '1', url: 'https://pr/1' });
		line('build', 'u', 'built', time(40));
		file.doing({
			...building(null),
			step: 'review',
			ticket: null,
			featureStartedAt: time(35).toISOString()
		});

		const view = readFactory(root, { alive: live });
		const states = (stages: readonly { stage: string; state: string }[] | undefined) =>
			stages?.map((s) => `${s.stage} ${s.state}`);
		// with no factory.json, a stage the failed build did not get to is not reached
		expect(states(view.completed[0]?.stages)).toEqual([
			'tickets failed',
			'steps notReached',
			'review notReached',
			'reviewRounds notReached',
			'pullChecks notReached',
			'feedback notReached'
		]);
		expect(states(view.completed[1]?.stages)?.slice(0, 3)).toEqual([
			'tickets passed',
			'steps notNeeded',
			'review passed'
		]);
		expect(view.featureStages?.find((s) => s.stage === 'review')).toMatchObject({
			state: 'running',
			sessions: 0
		});
		expect(view.featureStages?.[0]).toMatchObject({ stage: 'tickets', state: 'passed', usd: 1 });

		// factory.json that switches the Review off and has no Workflow: the failed build never needed them
		writeFileSync(
			join(root, 'factory.json'),
			JSON.stringify({
				tracker: { type: 'github', repo: 'o/app' },
				codeHost: { type: 'github', repo: 'o/app' },
				check: 'npm test',
				allowedCommands: ['npm test'],
				review: { enabled: false }
			})
		);
		expect(states(readFactory(root, { alive: live }).completed[0]?.stages)).toEqual([
			'tickets failed',
			'steps notNeeded',
			'review notNeeded',
			'reviewRounds notNeeded',
			'pullChecks notNeeded',
			'feedback notReached'
		]);

		// another Workflow has a Step: not reached, until the Logbook says the build ran on one with none
		writeFileSync(
			join(root, 'factory.json'),
			JSON.stringify({
				tracker: { type: 'github', repo: 'o/app' },
				codeHost: { type: 'github', repo: 'o/app' },
				check: 'npm test',
				allowedCommands: ['npm test'],
				workflows: {
					bug: { prompt: 'find the cause first' },
					ui: { steps: [{ name: 'polish', prompt: 'polish it', point: 'afterAllTickets' }] }
				}
			})
		);
		const steps = () =>
			readFactory(root, { alive: live }).completed[0]?.stages?.find((s) => s.stage === 'steps')
				?.state;
		expect(steps()).toBe('notReached');
		fileLogbook(root).write({
			kind: 'buildStarted',
			by: 'go',
			branch: 'b',
			workflow: 'bug',
			at: time(1).toISOString(),
			feature: '1'
		});
		expect(steps()).toBe('notNeeded');
	});

	it('gives the stages of a Feature the Preflight stopped, from its last Session, until a later one is recorded', () => {
		const runs = join(root, '.factory', 'runs.jsonl');
		const line = (
			feature: string,
			step: 'build' | 'preflight',
			outcome: string,
			when: Date,
			answer?: 'questions'
		) =>
			record(runs, {
				at: when.toISOString(),
				repo: 'o/r',
				feature,
				ticket: step === 'build' ? '2' : null,
				branch: 'b',
				step,
				session: `s-${feature}-${step}`,
				costUsd: 0.4,
				outcome,
				...(answer === undefined ? {} : { answer })
			});
		line('1', 'preflight', 'questions', time(5), 'questions');
		// a line from before the ledger kept `answer` says it in its outcome
		line('2', 'preflight', 'out of reach', time(6));
		// buildable stops nothing, and no answer does not either
		line('3', 'preflight', 'buildable', time(7));
		line('4', 'preflight', 'failed: it reached its budget', time(8));
		// a Feature that opened a pull request, and was stopped by its next Go's Preflight, shows only that run
		let now = time(0);
		const file = new StatusFile({
			path: join(root, '.factory', 'status.json'),
			spend: fileSpend(runs),
			now: () => now,
			pid: 42,
			dailyUsd: 60
		});
		line('5', 'build', 'built', time(1));
		now = time(2);
		file.happened({ kind: 'pull', feature: '5', url: 'https://pr/5' });
		line('5', 'preflight', 'questions', time(3), 'questions');

		const stopped = readFactory(root, { alive: live }).preflightStopped;
		expect([...(stopped?.keys() ?? [])]).toEqual(['1', '2', '5']);
		expect(stopped?.get('1')?.[0]).toEqual({
			stage: 'preflight',
			state: 'stopped',
			sessions: 1,
			usd: 0.4,
			answer: 'questions'
		});
		expect(stopped?.get('1')?.[1]).toMatchObject({ stage: 'tickets', state: 'notReached' });
		expect(stopped?.get('2')?.[0]).toMatchObject({ state: 'stopped', answer: 'out of reach' });
		expect(stopped?.get('5')?.map((s) => [s.stage, s.sessions])[0]).toEqual(['preflight', 1]);
		expect(stopped?.get('5')?.find((s) => s.stage === 'tickets')?.sessions).toBe(0);

		// the Feature's next Session ends the stop
		line('1', 'preflight', 'buildable', time(9));
		expect(readFactory(root, { alive: live }).preflightStopped?.has('1')).toBe(false);
	});

	it('has no stopped Feature when no Preflight stopped one', () => {
		ledger('1', 1);
		expect(readFactory(root, { alive: live })).not.toHaveProperty('preflightStopped');
	});

	it('has no split while nothing is building', () => {
		ledger('1', 1);
		expect(readFactory(root, { alive: live })).not.toHaveProperty('featureCost');
		expect(readFactory(root, { alive: live })).not.toHaveProperty('featureStages');
	});

	it("counts from the Feature's start, not the step's", () => {
		ledger('1', 1, time(5));
		ledger('1', 2, time(20));
		ledger('1', 4, time(40));
		status().doing({
			...building(null),
			featureStartedAt: time(15).toISOString(),
			startedAt: time(30).toISOString()
		});
		expect(readFactory(root, { alive: live }).featureCostUsd).toBe(6);
	});
});
