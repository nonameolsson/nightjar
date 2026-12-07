// `nightjar mcp`'s tools over mock .factory/ files in a temporary folder and a FakeTracker: no login, no run alive.
import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { FakeTracker } from './fakes/tracker.js';
import { FakeCodeHost } from './fakes/code-host.js';
import { fileLogbook, type Decision } from './logbook.js';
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

const log = (feature: string, minute: number, decision: Decision) =>
	fileLogbook(root).write({ at: t(minute), feature, ...decision });

const started = (feature: string, minute: number) =>
	log(feature, minute, {
		kind: 'buildStarted',
		by: 'go',
		branch: `factory/${feature}`,
		base: 'main',
		workflow: null
	});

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

const depsWith = (tracker: FakeTracker | null): McpDeps => ({
	root,
	env: { HOME: root },
	remote: () =>
		Promise.resolve(
			tracker === null
				? { kind: 'failed', reason: 'factory.json is missing' }
				: { kind: 'hosts', tracker, codeHost: new FakeCodeHost() }
		),
	repos: () => [],
	alive: () => false,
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
		expect(a.text).toContain('no Build in this repo');
	});

	it('takes over a Failed Feature: needs a person on, the Go off', async () => {
		failedBuild('5');
		const tracker = new FakeTracker().add({ id: '5', title: 'Five', signals: ['go'] });
		const a = await signalAction(depsWith(tracker), 'takeOver', '5');
		expect(a.text).toBe('Taken over: #5.');
		expect(tracker.items.get('5')?.signals).toEqual(['human']);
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
