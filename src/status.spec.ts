import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { stepsOf } from './cause.js';
import { memorySpend } from './fakes/spend.js';
import { readStatus, StatusFile, type Doing, type TicketProgress } from './status.js';

let dir: string;
beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), 'nightjar-status-'));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const at = new Date(2026, 9, 30, 9, 0);
const spend = memorySpend();
const file = (path: string, now = () => at) =>
	new StatusFile({ path, spend, now, pid: 42, dailyUsd: 60 });

describe('StatusFile', () => {
	const slot = (feature: string): Doing => ({
		kind: 'building',
		feature,
		ticket: null,
		step: 'build',
		round: null,
		rounds: null,
		session: null,
		startedAt: at.toISOString()
	});

	it('keeps when a wait began while the number ahead changes, and keeps its end once the command starts', () => {
		const path = join(dir, 'status.json');
		let now = at;
		const status = file(path, () => now);
		status.doing(slot('1'));
		status.waiting('1', { run: 'check', on: 'turn', ahead: 2 });
		now = new Date(at.getTime() + 60_000);
		status.waiting('1', { run: 'check', on: 'turn', ahead: 1 });
		expect(readStatus(path)?.builds?.[0]?.wait).toEqual({
			run: 'check',
			on: 'turn',
			ahead: 1,
			since: at.toISOString(),
			words: 'Waiting to run the check, 1 ahead'
		});
		status.waiting('1', null);
		expect(readStatus(path)?.builds?.[0]).not.toHaveProperty('wait');
		expect(readStatus(path)?.builds?.[0]?.waitedUntil).toBe(now.toISOString());
		// a Slot's work ends with all it said of a wait
		status.finished('1');
		status.doing(slot('1'));
		expect(readStatus(path)?.builds?.[0]).not.toHaveProperty('waitedUntil');
	});

	it('reads a status file without the wait as it did before, and one whose wait is no wait as none', () => {
		const path = join(dir, 'status.json');
		file(path).doing(slot('1'));
		const written = readFileSync(path, 'utf8');
		expect(written).not.toContain('wait');
		expect(readStatus(path)?.doing).toEqual(slot('1'));
		const broken = z.looseObject({ builds: z.array(z.looseObject({})) }).parse(JSON.parse(written));
		writeFileSync(
			path,
			JSON.stringify({ ...broken, builds: [{ ...broken.builds[0], wait: 'soon' }] })
		);
		expect(readStatus(path)?.builds).toEqual([slot('1')]);
	});

	it('writes its format and its number of Slots, and keeps both on every rewrite', () => {
		const path = join(dir, 'status.json');
		const status = new StatusFile({ path, spend, now: () => at, pid: 42, dailyUsd: 60, slots: 3 });
		status.doing({ kind: 'idle', nextPollAt: at.toISOString() });
		expect(readStatus(path)).toMatchObject({ format: 2, slots: 3 });
		status.happened({ kind: 'built', feature: '1', ticket: '2' });
		status.doing({ kind: 'off' });
		expect(readStatus(path)).toMatchObject({ format: 2, slots: 3 });
	});

	it('writes no slots when it is not told its number, and still writes its format', () => {
		const path = join(dir, 'status.json');
		file(path).doing({ kind: 'off' });
		const written = readStatus(path);
		expect(written?.format).toBe(2);
		expect(written).not.toHaveProperty('slots');
	});

	it('writes the Tracker account the run is signed in as, and keeps it on every rewrite and when the run stops', () => {
		const path = join(dir, 'status.json');
		const trackerAccount = { name: 'ann', id: '1234567' };
		const status = new StatusFile({
			path,
			spend,
			now: () => at,
			pid: 42,
			dailyUsd: 60,
			trackerAccount
		});
		status.doing({ kind: 'idle', nextPollAt: at.toISOString() });
		expect(readStatus(path)?.trackerAccount).toEqual(trackerAccount);
		status.happened({ kind: 'built', feature: '1', ticket: '2' });
		status.refreshed([], { items: [], trackerCannotList: false });
		expect(readStatus(path)?.trackerAccount).toEqual(trackerAccount);
		status.doing({ kind: 'off' });
		expect(readStatus(path)?.trackerAccount).toEqual(trackerAccount);
	});

	it.each([
		[{ kind: 'known', email: 'ann@work.example', organization: 'Acme' }],
		[{ kind: 'known', email: 'ann@work.example', organization: null }],
		[{ kind: 'token' }],
		[{ kind: 'unknown' }]
	] as const)(
		'writes the Claude account %j on every rewrite and when the run stops',
		(claudeAccount) => {
			const path = join(dir, 'status.json');
			const status = new StatusFile({
				path,
				spend,
				now: () => at,
				pid: 42,
				dailyUsd: 60,
				claudeAccount
			});
			status.doing({ kind: 'idle', nextPollAt: at.toISOString() });
			expect(readStatus(path)?.claudeAccount).toEqual(claudeAccount);
			status.doing({ kind: 'off' });
			expect(readStatus(path)?.claudeAccount).toEqual(claudeAccount);
			// a run that bills the API key, or an older Nightjar, writes none
			file(path).doing({ kind: 'off' });
			expect(readStatus(path)).not.toHaveProperty('claudeAccount');
		}
	);

	it('writes whose limit a Pause is on for as long as the Pause lasts, and leaves out a profile that is not one', () => {
		const path = join(dir, 'status.json');
		const status = file(path);
		const home = { kind: 'known', email: 'ann@home.example', organization: null } as const;
		const whose = {
			account: { kind: 'token' },
			profiles: [{ name: 'personal', account: home, pausedUntil: null }]
		} as const;
		// said of no Pause, it is not kept
		status.pausedOn(whose);
		expect(readStatus(path)?.pauseAccount).toBeUndefined();
		status.doing({ kind: 'paused', why: 'x', until: null, limit: 'usage' });
		status.pausedOn(whose);
		expect(readStatus(path)?.pauseAccount).toEqual(whose);
		// the Pause's own data, which others read too, names nobody
		expect(JSON.stringify(readStatus(path)?.pause)).not.toContain('ann');
		const raw = z.record(z.string(), z.unknown()).parse(JSON.parse(readFileSync(path, 'utf8')));
		writeFileSync(
			path,
			JSON.stringify({ ...raw, pauseAccount: { ...whose, profiles: [{ name: 7 }] } })
		);
		expect(readStatus(path)?.pauseAccount).toEqual({ ...whose, profiles: [] });
		status.unpaused();
		expect(readStatus(path)).not.toHaveProperty('pauseAccount');
	});

	it("writes the fingerprint of the Sessions' saved token on every rewrite, and none without one", () => {
		const path = join(dir, 'status.json');
		const run = { path, spend, now: () => at, pid: 42, dailyUsd: 60 };
		const status = new StatusFile({ ...run, tokenFingerprint: 'abc123' });
		status.doing({ kind: 'idle', nextPollAt: at.toISOString() });
		status.doing({ kind: 'off' });
		expect(readStatus(path)?.tokenFingerprint).toBe('abc123');
		file(path).doing({ kind: 'off' });
		expect(readStatus(path)).not.toHaveProperty('tokenFingerprint');
	});

	it("writes the Claude login the run's Sessions use on every rewrite, and none without one", () => {
		const path = join(dir, 'status.json');
		const login = '/home/ann/.claude-work/nightjar-pause.json';
		const status = new StatusFile({ path, spend, now: () => at, pid: 42, dailyUsd: 60, login });
		status.doing({ kind: 'idle', nextPollAt: at.toISOString() });
		expect(readStatus(path)?.login).toBe(login);
		status.doing({ kind: 'off' });
		expect(readStatus(path)?.login).toBe(login);
		file(path).doing({ kind: 'off' });
		expect(readStatus(path)).not.toHaveProperty('login');
	});

	it('writes the Usage reserve the run keeps on every rewrite, and none when it keeps none', () => {
		const path = join(dir, 'status.json');
		const status = new StatusFile({
			path,
			spend,
			now: () => at,
			pid: 42,
			dailyUsd: 60,
			usageReserve: 20
		});
		status.doing({ kind: 'idle', nextPollAt: at.toISOString() });
		expect(readStatus(path)?.usageReserve).toBe(20);
		status.doing({ kind: 'off' });
		expect(readStatus(path)?.usageReserve).toBe(20);
		file(path).doing({ kind: 'off' });
		expect(readStatus(path)).not.toHaveProperty('usageReserve');
	});

	it('writes that the run may spend past the plan, and the latest reading of it doing so until the window resets', () => {
		const path = join(dir, 'status.json');
		let now = at;
		const status = new StatusFile({
			path,
			spend,
			now: () => now,
			pid: 42,
			dailyUsd: 60,
			useOverage: true
		});
		status.doing({ kind: 'idle', nextPollAt: at.toISOString() });
		expect(readStatus(path)?.useOverage).toBe(true);
		expect(readStatus(path)).not.toHaveProperty('spendingOverage');
		const resetsAt = at.getTime() / 1000 + 3 * 3600;
		status.overageRead({ window: 'fiveHour', fill: 100, resetsAt });
		expect(readStatus(path)?.spendingOverage).toEqual({
			window: 'fiveHour',
			fill: 100,
			resetsAt,
			readAt: at.toISOString()
		});
		// a later write keeps it; a restarted run reads it back; the reset ends it
		status.doing({ kind: 'off' });
		expect(readStatus(path)?.spendingOverage).toMatchObject({ resetsAt });
		new StatusFile({ path, spend, now: () => at, pid: 43, dailyUsd: 60, useOverage: true }).doing({
			kind: 'off'
		});
		expect(readStatus(path)?.spendingOverage).toMatchObject({ resetsAt });
		now = new Date(at.getTime() + 4 * 3_600_000);
		status.doing({ kind: 'off' });
		expect(readStatus(path)).not.toHaveProperty('spendingOverage');
		expect(readStatus(path)?.useOverage).toBe(true);
	});

	it('says no more that the run spends past the plan once none of its Sessions does, before the window resets', () => {
		const path = join(dir, 'status.json');
		const status = new StatusFile({
			path,
			spend,
			now: () => at,
			pid: 42,
			dailyUsd: 60,
			useOverage: true
		});
		status.overageRead({ window: 'fiveHour', fill: 100, resetsAt: at.getTime() / 1000 + 3600 });
		status.overageEnded();
		expect(readStatus(path)).not.toHaveProperty('spendingOverage');
		expect(readStatus(path)?.useOverage).toBe(true);
	});

	it('writes no useOverage for a run that may not spend past the plan, and drops a reading a run that may not left in the file', () => {
		const path = join(dir, 'status.json');
		const allowed = new StatusFile({
			path,
			spend,
			now: () => at,
			pid: 42,
			dailyUsd: 60,
			useOverage: true
		});
		allowed.overageRead({ window: 'fiveHour', fill: 100, resetsAt: at.getTime() / 1000 + 3600 });
		file(path).doing({ kind: 'off' });
		const written = readStatus(path);
		expect(written).not.toHaveProperty('useOverage');
		expect(written).not.toHaveProperty('spendingOverage');
	});

	it('writes the settings in force from the moment they change, and the fault of a file that does not load until it loads again (docs/adr/0067)', () => {
		const path = join(dir, 'status.json');
		const status = new StatusFile({
			path,
			spend,
			now: () => at,
			pid: 42,
			dailyUsd: 60,
			usageReserve: 20,
			useOverage: true,
			slots: 1,
			turns: 3
		});
		status.overageRead({ window: 'fiveHour', fill: 100, resetsAt: at.getTime() / 1000 + 3600 });
		status.settingsRead({ dailyUsd: 80, usageReserve: 10, slots: 2, turns: 5 });
		const changed = readStatus(path);
		expect(changed).toMatchObject({ dailyUsd: 80, usageReserve: 10, slots: 2, turns: 5 });
		// a run that may no longer spend past the plan does not say that it does
		expect(changed).not.toHaveProperty('useOverage');
		expect(changed).not.toHaveProperty('spendingOverage');
		expect(changed).not.toHaveProperty('settingsFault');
		status.settingsRead({ dailyUsd: 80, slots: 2, settingsFault: 'config.json is not JSON' });
		status.doing({ kind: 'idle', nextPollAt: at.toISOString() });
		expect(readStatus(path)).toMatchObject({
			dailyUsd: 80,
			settingsFault: 'config.json is not JSON'
		});
		status.settingsRead({ dailyUsd: 80, slots: 2 });
		expect(readStatus(path)).not.toHaveProperty('settingsFault');
	});

	it('writes the flags the run was started with and what it took only then, and keeps both on every rewrite', () => {
		const path = join(dir, 'status.json');
		const flags = { parallel: 3, poll: 45, profile: 'work' };
		const startedWith = {
			assignee: 'ann',
			profiles: ['work', 'default'],
			app: { id: 1, keyFile: '/home/ann/app.pem' }
		};
		const factoryAtStart = { check: 'npm test', publish: false, allowedCommands: ['npm test'] };
		const status = new StatusFile({
			path,
			spend,
			now: () => at,
			pid: 42,
			dailyUsd: 60,
			flags,
			startedWith,
			factoryAtStart
		});
		status.settingsRead({ dailyUsd: 80 });
		status.doing({ kind: 'off' });
		expect(readStatus(path)).toMatchObject({ flags, startedWith, factoryAtStart });
	});

	it('reads a Login pool a run started with that is no list of names as none, and keeps the rest', () => {
		const path = join(dir, 'status.json');
		file(path).doing({ kind: 'idle', nextPollAt: at.toISOString() });
		const raw = z.record(z.string(), z.unknown()).parse(JSON.parse(readFileSync(path, 'utf8')));
		for (const profiles of ['work', [7]]) {
			writeFileSync(path, JSON.stringify({ ...raw, startedWith: { assignee: 'ann', profiles } }));
			expect(readStatus(path)?.startedWith).toEqual({ assignee: 'ann' });
		}
	});

	it('reads a file without the flags and what a run started with as before', () => {
		const path = join(dir, 'status.json');
		file(path).doing({ kind: 'idle', nextPollAt: at.toISOString() });
		const written = readStatus(path);
		expect(written).toMatchObject({ pid: 42, dailyUsd: 60, run: 'idle' });
		expect(written).not.toHaveProperty('flags');
		expect(written).not.toHaveProperty('startedWith');
	});

	it('is no longer paused once a Pause ended before its time: building while a build runs, else looking for work', () => {
		const path = join(dir, 'status.json');
		const status = file(path);
		const until = new Date(at.getTime() + 3_600_000).toISOString();
		status.doing({ kind: 'paused', why: 'the day is over', until });
		status.unpaused();
		expect(readStatus(path)).toMatchObject({ run: 'idle', doing: { kind: 'idle' } });
		expect(readStatus(path)).not.toHaveProperty('pause');
	});

	it('writes an id of null as null, so a client can compare by name', () => {
		const path = join(dir, 'status.json');
		const trackerAccount = { name: 'ann@contoso.com', id: null };
		new StatusFile({ path, spend, now: () => at, pid: 42, dailyUsd: 60, trackerAccount }).doing({
			kind: 'off'
		});
		expect(readStatus(path)?.trackerAccount).toEqual(trackerAccount);
	});

	it('writes no account when the run has none', () => {
		const path = join(dir, 'status.json');
		file(path).doing({ kind: 'off' });
		expect(readStatus(path)).not.toHaveProperty('trackerAccount');
	});

	it('flags newer code in codeMoved, and keeps it on later writes', () => {
		const path = join(dir, 'status.json');
		const status = file(path);
		status.codeMoved('0.3.0');
		expect(readStatus(path)?.codeMoved).toBe('0.3.0');
		status.doing({ kind: 'off' });
		expect(readStatus(path)?.codeMoved).toBe('0.3.0');
	});

	it('writes what Nightjar does now, with the day spent so far', () => {
		const path = join(dir, 'nested', 'status.json');
		spend.record({
			at: new Date(2026, 9, 30, 8).toISOString(),
			repo: 'o/r',
			feature: '1',
			ticket: '2',
			branch: 'factory/1-a',
			step: 'build',
			session: 's',
			costUsd: 0.4,
			outcome: 'built'
		});
		file(path).doing({
			kind: 'building',
			feature: '262',
			ticket: '263',
			step: 'fix',
			round: 2,
			rounds: 3,
			session: 'abc',
			startedAt: at.toISOString()
		});
		const building = {
			kind: 'building',
			feature: '262',
			ticket: '263',
			step: 'fix',
			round: 2,
			rounds: 3,
			session: 'abc',
			startedAt: at.toISOString()
		};
		expect(readStatus(path)).toEqual({
			format: 2,
			at: at.toISOString(),
			pid: 42,
			spentTodayUsd: 0.4,
			dailyUsd: 60,
			doing: building,
			run: 'building',
			builds: [building],
			recent: [],
			codeMoved: null
		});
		// written by a rename, so a reader never meets half a file
		expect(readdirSync(join(dir, 'nested'))).toEqual(['status.json']);
	});

	it('keeps the last ten events, numbered, and goes on numbering after a restart', () => {
		const path = join(dir, 'status.json');
		const first = file(path);
		first.doing({ kind: 'idle', nextPollAt: at.toISOString() });
		for (let t = 1; t <= 11; t += 1)
			first.happened({ kind: 'built', feature: '1', ticket: String(t) });
		const recent = readStatus(path)?.recent ?? [];
		expect(recent).toHaveLength(10);
		expect(recent[0]).toEqual({
			kind: 'built',
			feature: '1',
			ticket: '2',
			seq: 2,
			at: at.toISOString()
		});
		expect(recent.at(-1)?.seq).toBe(11);

		const second = file(path);
		second.happened({ kind: 'pull', feature: '1', url: 'https://pr/9' });
		const after = readStatus(path);
		expect(after?.recent.at(-1)).toMatchObject({ kind: 'pull', seq: 12 });
		// what Nightjar does is not carried over: a new process says it afresh
		expect(after?.doing).toEqual({ kind: 'off' });
	});

	it('keeps the last hand-back of each Feature and Ticket after the events move on, and over a restart', () => {
		const path = join(dir, 'status.json');
		const first = file(path);
		first.doing({ kind: 'idle', nextPollAt: at.toISOString() });
		first.happened({
			kind: 'needs-info',
			feature: '1',
			ticket: '2',
			why: 'asked',
			next: ['Answer']
		});
		first.happened({ kind: 'needs-info', feature: '1', ticket: '2', why: 'asked again' });
		first.happened({
			kind: 'needs-info',
			feature: '1',
			ticket: null,
			why: '1 Ticket waits',
			cause: 'question'
		});
		first.happened({
			kind: 'failed',
			feature: '5',
			why: 'the network went away',
			next: ['Fix'],
			cause: 'passing'
		});
		for (let t = 1; t <= 11; t += 1)
			first.happened({ kind: 'built', feature: '9', ticket: String(t) });
		const when = at.toISOString();
		// each keeps the Cause its event recorded; one with none, as an older run's, keeps none
		const kept = [
			{ feature: '1', ticket: '2', why: 'asked again', at: when },
			{ feature: '1', ticket: null, why: '1 Ticket waits', cause: 'question', at: when },
			{
				feature: '5',
				ticket: null,
				why: 'the network went away',
				next: ['Fix'],
				cause: 'passing',
				at: when
			}
		];
		expect(readStatus(path)?.recent.some((e) => e.kind === 'needs-info')).toBe(false);
		expect(readStatus(path)?.handedBack).toEqual(kept);

		const second = file(path);
		second.doing({ kind: 'idle', nextPollAt: at.toISOString() });
		expect(readStatus(path)?.handedBack).toEqual(kept);
	});

	it('keeps what a hand-back for its Review recorded, in the event and the hand-back, and reads an event without it', () => {
		const path = join(dir, 'status.json');
		const status = file(path);
		const recorded = {
			open: [
				{
					axis: 'spec' as const,
					text: 'It escapes twice.',
					path: 'src/a.ts',
					line: 3,
					fix: 'agent' as const
				}
			],
			rounds: { used: 2, limit: 2 },
			head: 'abc1234',
			reviewUsd: 5.5
		};
		status.happened({
			kind: 'needs-info',
			feature: '1',
			ticket: null,
			why: 'its Review still asks for changes',
			...recorded
		});
		status.happened({ kind: 'needs-info', feature: '2', ticket: null, why: 'it built nothing' });
		const read = readStatus(path);
		expect(read?.recent[0]).toMatchObject(recorded);
		expect(read?.handedBack?.[0]).toMatchObject({ feature: '1', ...recorded });
		expect(read?.handedBack?.[1]?.open).toBeUndefined();
		const older = read?.recent[1];
		expect(older?.kind === 'needs-info' ? older.rounds : 'not a hand-back').toBeUndefined();
	});

	it('keeps the Blocking Features a hand-back recorded, in the event and the hand-back, and none for another', () => {
		const path = join(dir, 'status.json');
		const status = file(path);
		status.happened({
			kind: 'needs-info',
			feature: '1',
			ticket: null,
			why: 'its Tickets wait on another Feature: #10',
			blocking: ['10']
		});
		status.happened({ kind: 'needs-info', feature: '2', ticket: null, why: 'it built nothing' });
		const read = readStatus(path);
		expect(read?.recent[0]).toMatchObject({ blocking: ['10'] });
		expect(read?.handedBack?.[0]).toMatchObject({ feature: '1', blocking: ['10'] });
		expect(read?.handedBack?.[1]?.blocking).toBeUndefined();
	});

	it('keeps the steps a hand-back recorded, in the event and the hand-back, and reads one written before steps were as one step of its Cause', () => {
		const path = join(dir, 'status.json');
		const status = file(path);
		const steps = [
			{ cause: 'review' as const, issues: [0] },
			{ cause: 'tripwire' as const, tripwires: [{ file: 'package.json', content: 'abc123' }] }
		];
		status.happened({
			kind: 'needs-info',
			feature: '1',
			ticket: null,
			why: 'its Review left issues for a person to settle',
			cause: 'review',
			steps
		});
		status.happened({
			kind: 'needs-info',
			feature: '2',
			ticket: null,
			why: 'a Tripwire',
			cause: 'tripwire'
		});
		const read = readStatus(path);
		const [event, older] = read?.recent ?? [];
		expect(event?.kind === 'needs-info' ? stepsOf(event) : []).toEqual(steps);
		expect(older?.kind === 'needs-info' ? stepsOf(older) : []).toEqual([{ cause: 'tripwire' }]);
		expect(read?.handedBack?.map(stepsOf)).toEqual([steps, [{ cause: 'tripwire' }]]);
	});

	it('reads a recorded Open issue that is not one as absent, and keeps the rest', () => {
		const path = join(dir, 'status.json');
		const status = file(path);
		status.happened({ kind: 'needs-info', feature: '1', ticket: null, why: 'asked' });
		const edited = JSON.stringify({
			...readStatus(path),
			recent: [
				{
					kind: 'needs-info',
					feature: '1',
					ticket: null,
					why: 'asked',
					seq: 1,
					at: at.toISOString(),
					open: [{ text: 'fine', fix: 'agent' }, { text: 'no fixer' }, 7],
					rounds: 'two'
				}
			]
		});
		writeFileSync(path, edited);
		const [event] = readStatus(path)?.recent ?? [];
		expect(event).toMatchObject({ open: [{ text: 'fine', fix: 'agent' }] });
		expect(event?.kind === 'needs-info' ? event.rounds : 'not a hand-back').toBeUndefined();
	});

	it("drops a Feature's own hand-back when it builds again, and keeps its Tickets'", () => {
		const path = join(dir, 'status.json');
		const status = file(path);
		status.happened({ kind: 'needs-info', feature: '1', ticket: '2', why: 'asked' });
		status.happened({ kind: 'needs-info', feature: '1', ticket: null, why: '1 Ticket waits' });
		const building: Doing = {
			kind: 'building',
			feature: '1',
			ticket: null,
			step: 'setup',
			round: null,
			rounds: null,
			session: null,
			startedAt: at.toISOString()
		};
		const whys = () => readStatus(path)?.handedBack?.map((h) => h.why);
		status.doing(building);
		expect(whys()).toEqual(['asked']);
		// a later step of the same build keeps what the build itself said
		status.happened({ kind: 'needs-info', feature: '1', ticket: null, why: 'nothing' });
		status.doing({ ...building, step: 'review' });
		expect(whys()).toEqual(['asked', 'nothing']);
	});

	it("drops a Ticket's hand-back when that Ticket builds again", () => {
		const path = join(dir, 'status.json');
		const status = file(path);
		status.happened({ kind: 'needs-info', feature: '1', ticket: '2', why: 'asked' });
		status.happened({ kind: 'needs-info', feature: '1', ticket: '3', why: 'unclear' });
		status.doing({
			kind: 'building',
			feature: '1',
			ticket: '2',
			step: 'build',
			round: null,
			rounds: null,
			session: null,
			startedAt: at.toISOString()
		});
		expect(readStatus(path)?.handedBack?.map((h) => h.why)).toEqual(['unclear']);
	});

	it('writes the Queue and Waiting on you with when they were refreshed, and drops them when the run is off', () => {
		const path = join(dir, 'status.json');
		const status = file(path);
		status.doing({ kind: 'idle', nextPollAt: at.toISOString() });
		expect(readStatus(path)?.queue).toBeUndefined();
		const waitingOnYou = {
			items: [{ kind: 'ticket' as const, id: '4', title: 'Retries', why: 'needs info' }],
			trackerCannotList: true
		};
		status.refreshed([{ id: '7', title: 'Saved filters' }], waitingOnYou);
		expect(readStatus(path)).toMatchObject({
			queue: [{ id: '7', title: 'Saved filters' }],
			waitingOnYou,
			refreshedAt: at.toISOString()
		});
		// a later write keeps them
		status.happened({ kind: 'stale', commit: 'abc' });
		expect(readStatus(path)?.queue).toHaveLength(1);
		status.doing({ kind: 'off' });
		const off = readStatus(path);
		expect(off?.queue).toBeUndefined();
		expect(off?.waitingOnYou).toBeUndefined();
		expect(off?.refreshedAt).toBeUndefined();
	});

	it('writes optional Ticket counts with the Queue and Waiting on you, and a file without them still reads', () => {
		const path = join(dir, 'status.json');
		const status = file(path);
		status.doing({ kind: 'idle', nextPollAt: at.toISOString() });
		const counts = { total: 3, closed: 1 };
		status.refreshed([{ id: '7', title: 'Saved filters', ticketCounts: counts }], {
			items: [
				{ kind: 'feature', id: '8', title: 'Exports', why: 'needs info', ticketCounts: null }
			],
			trackerCannotList: false
		});
		const read = readStatus(path);
		expect(read?.queue?.[0]?.ticketCounts).toEqual(counts);
		expect(read?.waitingOnYou?.items[0]?.ticketCounts).toBeNull();
		status.refreshed([{ id: '7', title: 'Saved filters' }], {
			items: [],
			trackerCannotList: false
		});
		expect(readStatus(path)?.queue).toEqual([{ id: '7', title: 'Saved filters' }]);
	});

	it("lists the building Feature's Tickets that need info or a person in Waiting on you as the build runs, and drops them with the Feature", () => {
		const path = join(dir, 'status.json');
		const status = file(path);
		const feature = { kind: 'feature' as const, id: '10', title: 'Asks', why: 'needs info' };
		// the last Feature's Ticket, which must not show while another Feature builds
		const old = { kind: 'ticket' as const, id: '3', title: 'Old', why: 'needs a person' };
		status.doing({ kind: 'idle', nextPollAt: at.toISOString() });
		status.refreshed([], { items: [feature, old], trackerCannotList: false });
		const building = (tickets: TicketProgress[]): Doing => ({
			kind: 'building',
			feature: '20',
			ticket: '21',
			step: 'build',
			round: null,
			rounds: null,
			session: null,
			startedAt: at.toISOString(),
			tickets
		});
		status.doing(
			building([
				{ id: '21', title: 'Now', state: 'building' },
				{ id: '22', title: 'Asks', state: 'waiting', why: 'needs info' },
				{ id: '23', title: 'Stuck', state: 'waiting', why: 'needs a person' },
				{ id: '24', title: 'After', state: 'waiting', why: 'blocked by #21' }
			])
		);
		expect(readStatus(path)?.waitingOnYou?.items).toEqual([
			feature,
			{ kind: 'ticket', id: '22', title: 'Asks', why: 'needs info', feature: '20' },
			{ kind: 'ticket', id: '23', title: 'Stuck', why: 'needs a person', feature: '20' }
		]);
		// updated as the build runs
		status.doing(
			building([
				{ id: '21', title: 'Now', state: 'built' },
				{ id: '22', title: 'Asks', state: 'building' },
				{ id: '23', title: 'Stuck', state: 'waiting', why: 'needs a person' }
			])
		);
		expect(readStatus(path)?.waitingOnYou?.items).toEqual([
			feature,
			{ kind: 'ticket', id: '23', title: 'Stuck', why: 'needs a person', feature: '20' }
		]);
		// the Feature is over: what the loop last said shows again
		status.doing({ kind: 'idle', nextPollAt: at.toISOString() });
		expect(readStatus(path)?.waitingOnYou?.items).toEqual([feature, old]);
	});

	it("starts a new run without the last run's Queue", () => {
		const path = join(dir, 'status.json');
		file(path).refreshed([{ id: '7', title: 'Saved filters' }], {
			items: [],
			trackerCannotList: true
		});
		file(path).doing({ kind: 'idle', nextPollAt: at.toISOString() });
		expect(readStatus(path)?.queue).toBeUndefined();
	});

	it('reads no file, or a broken one, as no status', () => {
		expect(readStatus(join(dir, 'none.json'))).toBeNull();
		const broken = join(dir, 'broken.json');
		writeFileSync(broken, '{"at":');
		expect(readStatus(broken)).toBeNull();
		expect(file(broken)).toBeInstanceOf(StatusFile);
	});

	describe('several Slots', () => {
		const build = (feature: string, over: Partial<Extract<Doing, { kind: 'building' }>> = {}) =>
			({
				kind: 'building',
				feature,
				ticket: null,
				step: 'setup',
				round: null,
				rounds: null,
				session: null,
				startedAt: at.toISOString(),
				...over
			}) satisfies Doing;

		it('writes one entry per busy Slot in builds, oldest first, and the oldest in doing', () => {
			const path = join(dir, 'status.json');
			const status = file(path);
			status.doing(build('12'));
			status.doing(build('15'));
			const read = readStatus(path);
			expect(read?.run).toBe('building');
			expect(read?.builds?.map((b) => b.feature)).toEqual(['12', '15']);
			expect(read?.doing).toEqual(build('12'));
			// the older Feature's later update keeps its place
			status.doing(build('12', { step: 'build' }));
			expect(readStatus(path)?.builds?.map((b) => b.feature)).toEqual(['12', '15']);
			// the oldest ends: the next oldest is what `doing` holds
			status.finished('12');
			expect(readStatus(path)?.doing).toEqual(build('15'));
			expect(readStatus(path)?.builds).toEqual([build('15')]);
		});

		it("changes only its own entry when a Slot's step, round or Session moves", () => {
			const path = join(dir, 'status.json');
			const status = file(path);
			status.doing(build('12'));
			status.doing(build('15'));
			const other = build('15', { ticket: '16', step: 'fix', round: 1, rounds: 3, session: 's2' });
			status.doing(other);
			status.doing(build('12', { ticket: '13', step: 'build', session: 's1' }));
			expect(readStatus(path)?.builds).toEqual([
				build('12', { ticket: '13', step: 'build', session: 's1' }),
				other
			]);
		});

		it('writes run paused with the builds that still run, and the pause', () => {
			const path = join(dir, 'status.json');
			const status = file(path);
			status.doing(build('12'));
			status.doing(build('15'));
			status.finished('15');
			const until = new Date(at.getTime() + 60_000).toISOString();
			status.doing({ kind: 'paused', why: 'usage limit', until });
			const read = readStatus(path);
			expect(read?.run).toBe('paused');
			expect(read?.builds).toEqual([build('12')]);
			expect(read?.doing).toEqual(build('12'));
			expect(read?.pause).toEqual({ why: 'usage limit', until });
			// a running Session's update does not end the pause
			status.doing(build('12', { step: 'build' }));
			expect(readStatus(path)?.run).toBe('paused');
			// with its last build over, doing is the pause, as before
			status.finished('12');
			expect(readStatus(path)?.builds).toEqual([]);
			expect(readStatus(path)?.doing).toEqual({ kind: 'paused', why: 'usage limit', until });
			// a Feature that starts once the pause is over ends it
			status.doing(build('20'));
			expect(readStatus(path)?.run).toBe('building');
			expect(readStatus(path)?.pause).toBeUndefined();
		});

		it('writes the Pause as data beside its words: the limit, its window and fill, its reset and the work it cut off', () => {
			const path = join(dir, 'status.json');
			const status = file(path);
			const until = new Date(at.getTime() + 3 * 3_600_000).toISOString();
			const detail = {
				limit: 'usage',
				window: 'weekly',
				fill: 100,
				reset: until,
				work: { feature: '12', ticket: '13', kept: false }
			} as const;
			status.doing({ kind: 'paused', why: 'Claude’s weekly usage limit', until, ...detail });
			expect(readStatus(path)?.pause).toEqual({
				why: 'Claude’s weekly usage limit',
				until,
				...detail
			});
			// with no build left, doing is the same pause
			expect(readStatus(path)?.doing).toEqual({
				kind: 'paused',
				why: 'Claude’s weekly usage limit',
				until,
				...detail
			});
		});

		it('writes the warning reading of each usage window with the time it was read, and keeps the latest of each', () => {
			const path = join(dir, 'status.json');
			let now = at;
			const status = file(path, () => now);
			const resetsAt = (at.getTime() + 2 * 3_600_000) / 1000;
			status.limitRead({ window: 'fiveHour', fill: 80, resetsAt });
			now = new Date(at.getTime() + 60_000);
			status.limitRead({ window: 'weekly', fill: 91, resetsAt: resetsAt + 86_400 });
			now = new Date(at.getTime() + 120_000);
			status.limitRead({ window: 'fiveHour', fill: 85, resetsAt });
			expect(readStatus(path)?.warnings).toEqual([
				{
					window: 'weekly',
					fill: 91,
					resetsAt: resetsAt + 86_400,
					readAt: new Date(at.getTime() + 60_000).toISOString()
				},
				{
					window: 'fiveHour',
					fill: 85,
					resetsAt,
					readAt: new Date(at.getTime() + 120_000).toISOString()
				}
			]);
		});

		it('keeps the reading of each login of a Login pool apart, and drops one of a login the next run is not on', () => {
			const path = join(dir, 'status.json');
			const account = { kind: 'unknown' } as const;
			const pool = [
				{ name: 'work', paths: ['/w'], account },
				{ name: 'home', paths: ['/h'], account }
			];
			const o = { path, spend, now: () => at, pid: 42, dailyUsd: 60, login: '/w' };
			const resetsAt = (at.getTime() + 2 * 3_600_000) / 1000;
			const read = (login: string, loginName: string, fill: number) =>
				({ window: 'fiveHour', fill, resetsAt, login, loginName }) as const;
			const status = new StatusFile({ ...o, pool });
			status.limitRead(read('/w', 'work', 80));
			status.limitRead(read('/h', 'home', 75));
			status.limitRead(read('/w', 'work', 90));
			const fills = () => readStatus(path)?.warnings?.map((w) => [w.login, w.loginName, w.fill]);
			expect(fills()).toEqual([
				['/h', 'home', 75],
				['/w', 'work', 90]
			]);
			expect(readStatus(path)?.pool).toEqual(pool);
			// a login the run found signed out is marked, on every rewrite after it too
			const skips = pool.map((l) => (l.name === 'work' ? { ...l, signedOut: true } : l));
			status.poolRead(skips);
			status.doing({ kind: 'off' });
			expect(readStatus(path)?.pool).toEqual(skips);
			// a restarted run on the pool keeps both, one on a single login its own alone
			new StatusFile({ ...o, pool }).doing({ kind: 'off' });
			expect(fills()).toHaveLength(2);
			new StatusFile({ ...o, login: '/h' }).doing({ kind: 'off' });
			expect(fills()).toEqual([['/h', 'home', 75]]);
			expect(readStatus(path)).not.toHaveProperty('pool');
		});

		it('gives each login of the pool its Pause until that ends, and each running Session its login', () => {
			const path = join(dir, 'status.json');
			const account = { kind: 'unknown' } as const;
			let now = at;
			const status = new StatusFile({ path, spend, now: () => now, pid: 42, dailyUsd: 60 });
			const until = new Date(at.getTime() + 3_600_000).toISOString();
			const pause = { limit: 'usage', window: 'fiveHour', until } as const;
			status.poolRead([
				{ name: 'work', paths: ['/w'], account, pause },
				{ name: 'home', paths: ['/h'], account, pause: null }
			]);
			const build = (feature: string, session: string) =>
				status.doing({
					kind: 'building',
					feature,
					ticket: null,
					step: 'review',
					round: null,
					rounds: null,
					session,
					startedAt: at.toISOString()
				});
			build('1', 'a');
			build('2', 'b');
			status.sessionOn('1', 'a', 'work');
			status.sessionOn('2', 'b', 'work');
			status.sessionOn('1', 'a', 'home');
			const read = () => readStatus(path);
			expect(read()?.pool?.map((l) => l.pause)).toEqual([pause, null]);
			expect(read()?.builds?.map((b) => b.login)).toEqual(['home', 'work']);
			expect(read()?.doing).toMatchObject({ feature: '1', login: 'home' });
			// a Session that has not started on a login names none
			build('1', 'c');
			expect(read()?.builds?.[0]).not.toHaveProperty('login');
			status.finished('2');
			build('2', 'b');
			expect(read()?.builds?.[1]).not.toHaveProperty('login');
			now = new Date(at.getTime() + 3_600_001);
			status.unpaused();
			expect(read()?.pool?.map((l) => l.pause)).toEqual([null, null]);
		});

		it('carries a warning to the next run, and drops it once its window has reset', () => {
			const path = join(dir, 'status.json');
			const resetsAt = (at.getTime() + 2 * 3_600_000) / 1000;
			file(path).limitRead({ window: 'fiveHour', fill: 80, resetsAt });
			// another run's file starts from what the last one wrote
			let now = new Date(at.getTime() + 3_600_000);
			const next = file(path, () => now);
			next.doing({ kind: 'off' });
			expect(readStatus(path)?.warnings).toHaveLength(1);
			now = new Date(at.getTime() + 3 * 3_600_000);
			next.doing({ kind: 'idle', nextPollAt: now.toISOString() });
			expect(readStatus(path)).not.toHaveProperty('warnings');
		});

		it('drops the warnings and the overage reading of another login when a run starts', () => {
			const path = join(dir, 'status.json');
			const resetsAt = (at.getTime() + 2 * 3_600_000) / 1000;
			const as = (login?: string) =>
				new StatusFile({
					path,
					spend,
					now: () => at,
					pid: 42,
					dailyUsd: 60,
					useOverage: true,
					...(login === undefined ? {} : { login })
				});
			const first = as('/home/a/.claude');
			first.limitRead({ window: 'weekly', fill: 99, resetsAt });
			first.overageRead({ window: 'fiveHour', fill: 100, resetsAt });
			expect(readStatus(path)?.warnings?.[0]).toMatchObject({ login: '/home/a/.claude' });
			// the same login keeps them
			as('/home/a/.claude').doing({ kind: 'off' });
			expect(readStatus(path)?.warnings).toHaveLength(1);
			expect(readStatus(path)?.spendingOverage).toBeDefined();
			// another login does not inherit them
			as('/home/b/.claude').doing({ kind: 'off' });
			expect(readStatus(path)).not.toHaveProperty('warnings');
			expect(readStatus(path)).not.toHaveProperty('spendingOverage');
		});

		it('drops a warning that gave no reset five hours after it was read, so the next run does not keep it for good', () => {
			const path = join(dir, 'status.json');
			file(path).limitRead({ window: 'fiveHour', fill: 92, resetsAt: null });
			let now = new Date(at.getTime() + 4 * 3_600_000);
			const next = file(path, () => now);
			next.doing({ kind: 'off' });
			expect(readStatus(path)?.warnings).toHaveLength(1);
			now = new Date(at.getTime() + 5 * 3_600_000);
			next.doing({ kind: 'idle', nextPollAt: now.toISOString() });
			expect(readStatus(path)).not.toHaveProperty('warnings');
		});

		it("keeps the run's pause and its end when another Slot's Feature pauses inside it, so the pause still ends", () => {
			const path = join(dir, 'status.json');
			let now = at;
			const status = file(path, () => now);
			status.doing(build('12'));
			status.doing(build('15'));
			const until = new Date(at.getTime() + 60_000).toISOString();
			// the queue pauses the run on #15's usage limit, while #12 still finishes
			status.doing({ kind: 'paused', why: 'usage limit', until });
			// #12's Session reaches the limit too, and its Feature writes a pause with no time
			status.doing({ kind: 'paused', why: 'usage limit again', until: null });
			expect(readStatus(path)?.pause).toEqual({ why: 'usage limit', until });
			// once the time passes the pause ends, though #12 still runs
			now = new Date(at.getTime() + 61_000);
			status.doing(build('12', { step: 'build' }));
			expect(readStatus(path)?.run).toBe('building');
			expect(readStatus(path)?.pause).toBeUndefined();
			// a Feature's pause with no run's pause held stands, until the queue gives it a time
			status.doing({ kind: 'paused', why: 'day over', until: null });
			expect(readStatus(path)?.pause).toEqual({ why: 'day over', until: null });
			const later = new Date(now.getTime() + 60_000).toISOString();
			status.doing({ kind: 'paused', why: 'day over', until: later });
			expect(readStatus(path)?.pause).toEqual({ why: 'day over', until: later });
		});

		it('writes the run as idle or off with no builds', () => {
			const path = join(dir, 'status.json');
			const status = file(path);
			status.doing(build('12'));
			status.doing({ kind: 'idle', nextPollAt: at.toISOString() });
			expect(readStatus(path)).toMatchObject({ run: 'idle', builds: [] });
			status.doing(build('12'));
			status.doing({ kind: 'off' });
			expect(readStatus(path)).toMatchObject({ run: 'off', builds: [], doing: { kind: 'off' } });
		});

		it("lists every building Feature's waiting Tickets in Waiting on you", () => {
			const path = join(dir, 'status.json');
			const status = file(path);
			status.refreshed([], { items: [], trackerCannotList: false });
			const waiting = (id: string): TicketProgress[] => [
				{ id, title: `T${id}`, state: 'waiting', why: 'needs info' }
			];
			status.doing(build('12', { tickets: waiting('13') }));
			status.doing(build('15', { tickets: waiting('16') }));
			expect(readStatus(path)?.waitingOnYou?.items.map((i) => i.id)).toEqual(['13', '16']);
		});
	});

	it('says whether the run is --watch, so a view can tell when the next poll comes', () => {
		const path = join(dir, 'status.json');
		const file = new StatusFile({
			path,
			spend,
			now: () => new Date(2026, 9, 30, 9),
			pid: 42,
			dailyUsd: 60,
			watching: true
		});
		file.doing({ kind: 'off' });
		expect(readStatus(path)?.watching).toBe(true);
	});
});
