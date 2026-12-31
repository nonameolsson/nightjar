// `nightjar mcp`'s tools over mock .factory/ files in a temporary folder and a FakeTracker: no login, no run alive.
import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { FakeTracker } from './fakes/tracker.js';
import { FakeCodeHost } from './fakes/code-host.js';
import type { CodeHost } from './code-host.js';
import { fileSpend, ledgerPath } from './ledger.js';
import { fileLogbook, type Decision } from './logbook.js';
import { repoLine } from './repo-line.js';
import { StatusFile } from './status.js';
import {
	caseFile,
	featureOf,
	logbook,
	session,
	signalAction,
	status,
	stop,
	type McpDeps
} from './mcp.js';
import { STOP_ENDED } from './ui-fleet-actions.js';

let root: string;
let woken: string[];
beforeEach(() => {
	root = realpathSync(mkdtempSync(join(tmpdir(), 'nightjar-mcp-')));
	woken = [];
});
afterEach(() => {
	rmSync(root, { recursive: true, force: true });
});

const t = (minute: number) => new Date(Date.UTC(2026, 9, 30, 9, minute)).toISOString();

const log = (feature: string, minute: number, decision: Decision, at = root) =>
	fileLogbook(at).write({ at: t(minute), feature, ...decision });

const started = (feature: string, minute: number, at = root) =>
	log(
		feature,
		minute,
		{
			kind: 'buildStarted',
			by: 'go',
			branch: `factory/${feature}`,
			base: 'main',
			workflow: null
		},
		at
	);

const failedBuild = (feature: string) => {
	started(feature, 0);
	log(feature, 12, {
		kind: 'fault',
		place: 'while building Ticket #3',
		why: 'the Session ran out of budget',
		passing: false
	});
};

const draftBuild = (feature: string) => {
	started(feature, 30);
	log(feature, 50, {
		kind: 'pullOpened',
		url: `https://github.com/o/app/pull/${feature}`,
		created: true
	});
};

const depsWith = (
	tracker: FakeTracker | null,
	o: { codeHost?: CodeHost; repos?: string[]; alive?: boolean } = {}
): McpDeps => ({
	root,
	env: { HOME: root },
	remote: () =>
		Promise.resolve(
			tracker === null
				? { kind: 'failed', reason: 'factory.json is missing' }
				: { kind: 'hosts', tracker, codeHost: o.codeHost ?? new FakeCodeHost() }
		),
	repos: () => (o.repos ?? []).map((at, i) => ({ name: `o/other${String(i)}`, root: at })),
	alive: () => o.alive ?? false,
	stopWaitMs: 50,
	wake: (r) => void woken.push(r)
});

describe('featureOf', () => {
	it('takes an id as a client gives it, and nothing else', () => {
		expect(featureOf('#42')).toBe('42');
		expect(featureOf(' PROJ-7 ')).toBe('PROJ-7');
		expect(featureOf('../etc')).toBeNull();
		expect(featureOf('')).toBeNull();
	});
});

describe('status', () => {
	it('says that nothing ran where .factory/ holds nothing', () => {
		const a = status(depsWith(null));
		expect(a.text).toContain('No run has started in this repo.');
		expect(a.data).toMatchObject({ run: 'off', features: [], waitingOnYou: [] });
	});

	it('says what a build waits for before its command, in the words every view uses', () => {
		const file = new StatusFile({
			path: join(root, '.factory', 'status.json'),
			spend: fileSpend(ledgerPath(root)),
			now: () => new Date(Date.UTC(2026, 9, 30, 12, 0)),
			pid: 42,
			dailyUsd: 20
		});
		file.doing({
			kind: 'building',
			feature: '5',
			title: 'Five',
			ticket: null,
			step: 'build',
			round: null,
			rounds: null,
			session: null,
			startedAt: t(30),
			featureStartedAt: t(30)
		});
		file.waiting('5', { run: 'check', on: 'turn', ahead: 0 });
		const a = status(depsWith(null, { alive: true }));
		expect(a.text).toContain('Building; Waiting to run the check, next in line');
		expect(a.data?.features).toMatchObject([
			{ feature: '5', wait: { words: 'Waiting to run the check, next in line' } }
		]);
	});

	it("lists each Feature's latest Build with why it ended and its draft", () => {
		failedBuild('5');
		draftBuild('6');
		const a = status(depsWith(null));
		expect(a.text).toContain('- #5: Failed; the Session ran out of budget');
		expect(a.text).toContain('- #6: Draft opened; https://github.com/o/app/pull/6');
		expect(a.data?.features).toEqual([
			expect.objectContaining({ feature: '6', state: 'draftOpened' }),
			expect.objectContaining({ feature: '5', state: 'failed' })
		]);
	});
});

describe('logbook, session and case_file', () => {
	it('prints a Logbook, and refuses an id that is none or has nothing recorded', () => {
		failedBuild('5');
		expect(logbook(depsWith(null), '#5').text).toContain('Logbook of #5');
		expect(logbook(depsWith(null), '9')).toMatchObject({ isError: true });
		expect(logbook(depsWith(null), '; rm -rf /')).toMatchObject({ isError: true });
	});

	it('refuses a Session with no Transcript, and an id that is a path', () => {
		expect(session(depsWith(null), 's-1', false)).toMatchObject({ isError: true });
		expect(session(depsWith(null), '../../x', false).text).toContain('No Transcript');
	});

	it('prints the Case file offline, with no Tracker call', async () => {
		failedBuild('5');
		const a = await caseFile(depsWith(null), '5', true);
		expect(a.isError).toBeUndefined();
		expect(a.text).toContain('#5');
	});
});

describe('give_go and take_over', () => {
	it("gives the Go on a Failed Feature as the page does, and wakes its repo's run", async () => {
		failedBuild('5');
		const tracker = new FakeTracker().add({ id: '5', title: 'Five', signals: ['human'] });
		const a = await signalAction(depsWith(tracker), 'giveGo', '#5');
		expect(a).toMatchObject({ text: 'Go given: #5.' });
		expect(tracker.items.get('5')?.signals).toEqual(['go']);
		expect(woken).toEqual([root]);
	});

	it('refuses the Go on a Feature that carries it, or whose draft is open, and writes nothing', async () => {
		failedBuild('5');
		draftBuild('6');
		const tracker = new FakeTracker()
			.add({ id: '5', title: 'Five', signals: ['go'] })
			.add({ id: '6', title: 'Six' });
		expect(await signalAction(depsWith(tracker), 'giveGo', '5')).toMatchObject({
			isError: true
		});
		const six = await signalAction(depsWith(tracker), 'giveGo', '6');
		expect(six.text).toContain('its latest Build: Draft opened');
		expect(tracker.items.get('6')?.signals).toEqual([]);
		expect(woken).toEqual([]);
	});

	it('refuses a Feature never built here', async () => {
		const tracker = new FakeTracker().add({ id: '7', title: 'Seven' });
		const a = await signalAction(depsWith(tracker), 'giveGo', '7');
		expect(a.text).toContain('its latest Build: no Build');
	});

	it('refuses Take over on a Feature whose draft merged, as the page does', async () => {
		draftBuild('6');
		const tracker = new FakeTracker().add({ id: '6', title: 'Six' });
		const merged = new FakeCodeHost();
		merged.mergedPulls = (branch) =>
			Promise.resolve(branch === 'factory/6' ? [{ head: 'a1', mergeCommit: 'b2' }] : []);
		expect(await signalAction(depsWith(tracker), 'takeOver', '6')).toMatchObject({
			text: 'Taken over: #6.'
		});
		const again = new FakeTracker().add({ id: '6', title: 'Six' });
		const a = await signalAction(depsWith(again, { codeHost: merged }), 'takeOver', '6');
		expect(a).toMatchObject({ isError: true });
		// the merge stands the Feature in Merged, where the Fleet offers nothing
		expect(a.text).toContain('the Feature is not in a state this is offered on now');
		expect(again.items.get('6')?.signals).toEqual([]);
	});

	it('refuses the Go on a Feature that is Building in another repo the person builds in', async () => {
		failedBuild('5');
		const other = realpathSync(mkdtempSync(join(tmpdir(), 'nightjar-mcp-other-')));
		try {
			started('5', 30, other);
			new StatusFile({
				path: join(other, '.factory', 'status.json'),
				spend: fileSpend(ledgerPath(other)),
				now: () => new Date(Date.UTC(2026, 9, 30, 12, 0)),
				pid: 42,
				dailyUsd: 20
			}).doing({
				kind: 'building',
				feature: '5',
				title: 'Five',
				ticket: null,
				step: 'build',
				round: null,
				rounds: null,
				session: null,
				startedAt: t(30),
				featureStartedAt: t(30)
			});
			const tracker = new FakeTracker().add({ id: '5', title: 'Five' });
			const a = await signalAction(
				depsWith(tracker, { repos: [other], alive: true }),
				'giveGo',
				'5'
			);
			expect(a).toMatchObject({ isError: true });
			expect(tracker.items.get('5')?.signals).toEqual([]);
		} finally {
			rmSync(other, { recursive: true, force: true });
		}
	});

	it('takes over a Failed Feature: needs a person on, the Go off', async () => {
		failedBuild('5');
		const tracker = new FakeTracker().add({ id: '5', title: 'Five', signals: ['go'] });
		const a = await signalAction(depsWith(tracker), 'takeOver', '5');
		expect(a.text).toBe('Taken over: #5.');
		expect(tracker.items.get('5')?.signals).toEqual(['human']);
		// recorded, so a Conflict fix leaves its draft alone (docs/adr/1601)
		expect(fileLogbook(root).read('5')?.at(-1)).toMatchObject({ kind: 'takenOver' });
	});

	it('records a Take over in the repo the Feature builds in, and never in another that has its number', async () => {
		const other = realpathSync(mkdtempSync(join(tmpdir(), 'nightjar-mcp-other-')));
		try {
			failedBuild('5');
			started('5', 0, other);
			const last = (at: string) => fileLogbook(at).read('5')?.at(-1)?.kind;
			const home = new FakeTracker().add({ id: '5', title: 'Five' });
			await signalAction(depsWith(home, { repos: [other] }), 'takeOver', '5');
			expect(last(root)).toBe('takenOver');
			// the other repo's #5 is another Feature, which a Conflict fix may still take (docs/adr/1601)
			expect(last(other)).toBe('buildStarted');

			started('5', 20);
			const away = new FakeTracker().add({
				id: '5',
				title: 'Five',
				body: `${repoLine('o/other0')}\n\nThe spec.`
			});
			await signalAction(depsWith(away, { repos: [other] }), 'takeOver', '5');
			expect(last(other)).toBe('takenOver');
			expect(last(root)).toBe('buildStarted');
		} finally {
			rmSync(other, { recursive: true, force: true });
		}
	});

	it('says why where there is no Tracker to write to', async () => {
		failedBuild('5');
		const a = await signalAction(depsWith(null), 'giveGo', '5');
		expect(a).toMatchObject({ isError: true });
		expect(a.text).toContain('factory.json is missing');
	});
});

describe('stop', () => {
	it('refuses where no run holds the Feature in a Slot', async () => {
		failedBuild('5');
		const a = await stop(depsWith(null), '5');
		expect(a).toMatchObject({ isError: true });
		expect(a.text).toContain(STOP_ENDED);
	});
});
