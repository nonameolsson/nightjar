// With a Nightjar App set up, every gh call the Adapters make carries the repo's installation token; without one, none does. A run, `nightjar ui` and `nightjar intake` all make their Adapters here.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { KeyObject } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { makeAdapters, type Adapters } from './adapters.js';
import type { Config } from './config.js';
import { passingFault } from './fault.js';
import { oneEscape } from './fakes/github.js';
import { appKey, FakeGitHubApp } from './github/fake-app.js';
import type { FakeGitHub } from './github/fake-github.js';
import { PassingFault } from './passing-fault.js';
import { DEFAULT_MARK, DEFAULT_SIGNAL_NAMES } from './signals.js';

let dir: string;
let keyFile: string;
let publicKey: KeyObject;
let github: FakeGitHub;
beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), 'nightjar-adapters-app-'));
	({ keyFile, publicKey } = appKey(dir));
	github = oneEscape();
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const CONFIG: Config = {
	tracker: { type: 'github', repo: 'o/r' },
	codeHost: { type: 'github', repo: 'o/r' },
	check: 'make check',
	allowedCommands: [],
	signals: DEFAULT_SIGNAL_NAMES,
	mark: DEFAULT_MARK,
	issueStatus: false
};

const withApp = () => ({
	HOME: dir,
	PATH: process.env.PATH,
	NIGHTJAR_APP_ID: '1234',
	NIGHTJAR_APP_KEY_FILE: keyFile
});

// Reads and writes on the Tracker and the Code host as a run does.
async function drive(adapters: Adapters): Promise<void> {
	const { tracker } = adapters;
	const [feature] = await tracker.assignedFeatures('ann');
	expect(feature?.id).toBe('1');
	await tracker.tickets('1');
	await tracker.comments('1');
	await tracker.addSignal('1', 'working');
	await tracker.comment('1', 'Nightjar took it.');
	await tracker.removeSignal('1', 'working');
	await adapters.prepareSignals();
	await adapters.reachCodeHost();
	await adapters.codeHost.openPull('factory/1-one-escape');
}

describe('makeAdapters with a Nightjar App', () => {
	it("runs every gh call with the repo's installation token, and acts as the App's bot", async () => {
		const app = new FakeGitHubApp(1234, publicKey);
		app.install('o/r', 42);
		const adapters = await makeAdapters(CONFIG, dir, withApp(), {
			gh: github.gh,
			request: app.request
		});
		expect(await adapters.tracker.me()).toBe('nightjar-ann[bot]');
		await drive(adapters);
		expect(github.calls.length).toBeGreaterThan(5);
		expect(github.calls.filter((c) => c.token !== 'ghs_1')).toEqual([]);
		// one installation lookup and one token, kept for every call after
		expect(app.tokens).toBe(1);
		expect(adapters.app?.repos).toEqual(['o/r']);
		expect(adapters.checked('nightjar-ann[bot]')).toBe(
			'the Nightjar App as nightjar-ann[bot] on o/r'
		);
	});

	it('makes no call as the person, and throws a passing fault, when a token is refused mid-run', async () => {
		// tokens that expire within the renewal window, so each call asks for a new one
		const app = new FakeGitHubApp(1234, publicKey, 'nightjar-ann', () => Date.now() - 55 * 60_000);
		app.install('o/r');
		const adapters = await makeAdapters(CONFIG, dir, withApp(), {
			gh: github.gh,
			request: app.request
		});
		await adapters.tracker.comments('1');
		const before = github.calls.length;
		app.refuse(403);
		const fault: unknown = await adapters.tracker.comments('1').catch((f: unknown) => f);
		expect(fault).toBeInstanceOf(PassingFault);
		expect(passingFault(fault)).toBe(true);
		expect(String(fault)).toMatch(/GitHub refused to get an installation token .*HTTP 403/);
		expect(github.calls).toHaveLength(before);
		expect(github.calls.every((c) => c.token !== undefined)).toBe(true);
	});

	it('is a config fault when only half the App is given', async () => {
		await expect(
			makeAdapters(CONFIG, dir, { HOME: dir, NIGHTJAR_APP_ID: '1234' }, { gh: github.gh })
		).rejects.toThrow('NIGHTJAR_APP_ID is set but NIGHTJAR_APP_KEY_FILE is not');
	});
});

describe('makeAdapters without a Nightjar App', () => {
	it('runs every gh call as the person gh is signed in as, with no token of its own', async () => {
		const adapters = await makeAdapters(
			CONFIG,
			dir,
			{ HOME: dir, PATH: process.env.PATH },
			{
				gh: github.gh,
				request: () => Promise.reject(new Error('no App call without an App'))
			}
		);
		expect(await adapters.tracker.me()).toBe('ann');
		await drive(adapters);
		expect(github.calls.filter((c) => c.token !== undefined)).toEqual([]);
		expect(adapters.app).toBeUndefined();
		expect(adapters.checked('ann')).toBe('gh as ann on o/r');
	});
});
