// With a Nightjar App set up, every gh call the Adapters make carries the repo's installation token; without one, none does. A run, `nightjar ui` and `nightjar intake` all make their Adapters here.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { KeyObject } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { makeAdapters, personOf, type Adapters } from './adapters.js';
import { writeMergedNote } from './build.js';
import { ConfigError, type Config } from './config.js';
import { passingFault } from './fault.js';
import { newRequest } from './feedback-round.js';
import { oneEscape } from './fakes/github.js';
import { FOOTER } from './fakes/footer.js';
import { appKey, FakeGitHubApp } from './github/fake-app.js';
import type { FakeGitHub } from './github/fake-github.js';
import { PassingFault } from './passing-fault.js';
import { DEFAULT_MARK, DEFAULT_SIGNAL_NAMES } from './signals.js';
import { readStatusNote, statusNoteText } from './status-note.js';
import { statusNoteOf } from './tracker.js';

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

// The one time every clock of these specs reads: the fake GitHub's and the token source's.
const NOW = Date.UTC(2026, 10, 5, 9, 0);
const clock = () => NOW;

// The seams of a run acting through `app`.
const appSeams = (app: FakeGitHubApp) => ({ gh: github.gh, request: app.request, appClock: clock });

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
		const app = new FakeGitHubApp(1234, publicKey, 'nightjar-ann', clock);
		app.install('o/r', 42);
		const adapters = await makeAdapters(CONFIG, dir, withApp(), appSeams(app));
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

	it('with reach "owner", lists the issues of each repo the App is installed on, as GitHub gives an App no list across repos', async () => {
		const app = new FakeGitHubApp(1234, publicKey, 'nightjar-ann', clock);
		app.install('o/r', 42);
		const go = { body: 'b', state: 'open' as const, labels: ['factory-go'] };
		const other = github.other('o/other');
		other.issue({ ...go, title: 'Theirs', assignees: ['bob'] });
		other.issue({ ...go, title: 'Mine', assignees: ['ann'] });
		other.issue({ ...go, title: 'An idea', labels: [], assignees: ['ann'] });
		github.other('o/empty');
		github.other('p/x').issue({ ...go, title: 'Not ours', assignees: ['ann'] });
		const { tracker, auditSignals } = await makeAdapters(
			{ ...CONFIG, tracker: { type: 'github', repo: 'o/r', reach: 'owner' } },
			dir,
			withApp(),
			appSeams(app)
		);
		expect((await tracker.assignedFeatures('ann')).map((f) => f.id)).toEqual(['1', 'o/other#2']);
		expect((await tracker.carryingGo?.())?.map((c) => c.id)).toEqual([
			'1',
			'o/other#1',
			'o/other#2'
		]);
		expect((await tracker.shelf?.('ann', 5))?.features.map((f) => f.id)).toEqual(['o/other#3']);
		await expect(auditSignals?.()).resolves.toMatchObject({ gaps: [] });
		const paths = github.calls.map((c) => c.path);
		expect(paths).not.toContain('issues');
		// a repo with no open issue costs no call
		expect(paths).not.toContain('repos/o/empty/issues');
	});

	it('reads the checks of a commit with the permissions `nightjar app` asks for, and not with those it asked for before', async () => {
		const app = new FakeGitHubApp(1234, publicKey, 'nightjar-ann', clock);
		app.install('o/r', 42);
		const { codeHost } = await makeAdapters(CONFIG, dir, withApp(), appSeams(app));
		await expect(codeHost.commitChecks?.('abc1234')).resolves.toBe('none');
		github.permitApp({ issues: 'write', pull_requests: 'write', contents: 'write' });
		await expect(codeHost.commitChecks?.('abc1234')).rejects.toThrow(
			'Resource not accessible by integration (HTTP 403)'
		);
	});

	it('makes no call as the person, and throws a passing fault, when a token is refused mid-run', async () => {
		// tokens that expire within the renewal window, so each call asks for a new one
		const app = new FakeGitHubApp(1234, publicKey, 'nightjar-ann', () => NOW - 55 * 60_000);
		app.install('o/r');
		const adapters = await makeAdapters(CONFIG, dir, withApp(), appSeams(app));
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

const BOT = 'nightjar-ann[bot]';

// Adapters acting through a Nightjar App for ann, whose config.json names her the assignee; GitHub authors each write that carries the token as the App's bot.
async function appWorld() {
	const folder = join(dir, '.config', 'nightjar');
	mkdirSync(folder, { recursive: true });
	writeFileSync(join(folder, 'config.json'), JSON.stringify({ assignee: 'ann' }));
	const app = new FakeGitHubApp(1234, publicKey, 'nightjar-ann', clock);
	app.install('o/r', 42);
	github.asApp(BOT);
	github.grant('ann', 'write');
	return makeAdapters(CONFIG, dir, withApp(), appSeams(app));
}

// Adapters acting as the person gh is signed in as, ann, with no Nightjar App.
const personWorld = () =>
	makeAdapters(
		CONFIG,
		dir,
		{ HOME: dir, PATH: process.env.PATH },
		{ gh: github.gh, request: () => Promise.reject(new Error('no App call without an App')) }
	);

// The App's own draft of Feature #1, opened through the Adapters.
async function draftOf(adapters: Adapters) {
	github.pushed('factory/1-one-escape', 'c1');
	const pull = await adapters.codeHost.createDraft({
		title: 'One escape',
		head: 'factory/1-one-escape',
		base: 'main',
		body: 'Built.'
	});
	const drafted = async () => {
		const found = await adapters.codeHost.nightjarDrafts?.();
		const draft = found?.find((d) => d.pull.id === pull.id);
		if (draft === undefined) throw new Error('the draft is not listed');
		return draft;
	};
	return { pull, drafted };
}

// A Status note as Nightjar wrote it as ann before the App: Building, with one run under Earlier runs.
const OWNERS_NOTE = statusNoteText(
	{
		state: 'building',
		sentence: 'Ticket 1 of 1: Share the escape',
		tickets: [],
		pull: null,
		next: null,
		earlier: [{ at: '2026-10-01T09:00:00.000Z', state: 'waiting', sentence: 'it had a question.' }],
		logbook: { feature: '1', session: null },
		at: '2026-10-02T09:00:00.000Z'
	},
	'UTC'
);

describe("Nightjar's words on GitHub under a Nightjar App", () => {
	it("are the App's bot's", async () => {
		const adapters = await appWorld();
		await adapters.tracker.comment('1', `Nightjar took it.${FOOTER}`);
		expect((await adapters.tracker.comments('1')).map((c) => c.author)).toEqual([BOT]);
	});

	it("carries the owner's Status note from before the App into a note of the App's own, and never edits the owner's", async () => {
		const adapters = await appWorld();
		github.say(1, 'ann', OWNERS_NOTE);
		const deps = { tracker: adapters.tracker, now: () => new Date('2026-11-05T09:00:00Z') };
		const merged = { url: 'https://github.com/o/r/pull/3', mergedAt: '2026-11-04T09:00:00Z' };
		expect(await writeMergedNote(deps, { id: '1' }, { ...merged, tickets: [] })).toBeNull();
		const [owners, apps, ...more] = await adapters.tracker.comments('1');
		expect(more).toEqual([]);
		expect([owners?.author, owners?.body]).toEqual(['ann', OWNERS_NOTE]);
		expect(apps?.author).toBe(BOT);
		const read = readStatusNote(apps?.body ?? '', '');
		expect(read.current?.state).toBe('merged');
		expect(read.earlier.map((r) => [r.state, r.sentence])).toEqual([
			['waiting', 'it had a question.'],
			['building', 'Ticket 1 of 1: Share the escape']
		]);
		// the App's note is the Feature's now, so the next write edits it
		expect(await writeMergedNote(deps, { id: '1' }, { ...merged, tickets: [] })).toBeNull();
		const after = await adapters.tracker.comments('1');
		expect(after.map((c) => c.author)).toEqual(['ann', BOT]);
		expect(after[0]?.body).toBe(OWNERS_NOTE);
		expect(statusNoteOf(after, BOT, adapters.tracker.owner)?.author).toBe(BOT);
	});

	it("counts the owner's own comment on the App's draft as engaging it, so Publish and the Pull-check fix leave it alone", async () => {
		const adapters = await appWorld();
		const { pull, drafted } = await draftOf(adapters);
		await adapters.codeHost.comment(pull, `**Nightjar review: approve**${FOOTER}`);
		expect((await drafted()).personEngaged).toBe(false);
		github.say(pull.id, 'ann', 'Why this change?');
		expect((await drafted()).personEngaged).toBe(true);
	});

	it('leaves a draft opened as the owner before the App unengaged by the Review and replies Nightjar posted there as them', async () => {
		const before = await personWorld();
		const { pull } = await draftOf(before);
		await before.codeHost.comment(pull, `Nightjar answered.${FOOTER}`);
		github.review(pull.id, { login: 'ann', body: `**Nightjar review: approve**${FOOTER}` });
		const adapters = await appWorld();
		const drafted = async () => {
			const draft = (await adapters.codeHost.nightjarDrafts?.())?.find(
				(d) => d.pull.id === pull.id
			);
			if (draft === undefined) throw new Error('the draft is not listed');
			return draft;
		};
		expect((await drafted()).personEngaged).toBe(false);
		github.say(pull.id, 'ann', 'Why this change?');
		expect((await drafted()).personEngaged).toBe(true);
	});

	it("starts a Feedback round on the owner's request for changes, and never on the App's own", async () => {
		const adapters = await appWorld();
		const { pull } = await draftOf(adapters);
		const asked = async () => {
			const [open] = (await adapters.codeHost.openPulls?.('factory/')) ?? [];
			if (open === undefined) throw new Error('the draft is not listed');
			return newRequest(open);
		};
		github.grant(BOT, 'write');
		github.review(pull.id, { login: BOT, body: `Fix it.${FOOTER}`, state: 'CHANGES_REQUESTED' });
		expect(await asked()).toBeNull();
		github.review(pull.id, { login: 'ann', body: 'Not yet.', state: 'CHANGES_REQUESTED' });
		expect(await asked()).toMatchObject({ author: 'ann', trusted: true });
	});
});

describe('personOf under a Nightjar App', () => {
	const appOnly = async () => {
		const app = new FakeGitHubApp(1234, publicKey, 'nightjar-ann', clock);
		app.install('o/r', 42);
		return makeAdapters(CONFIG, dir, withApp(), appSeams(app));
	};

	it("refuses with no assignee when the Tracker acts as the App's bot, naming config.json", async () => {
		const adapters = await appOnly();
		const fault: unknown = await personOf(adapters, withApp()).catch((f: unknown) => f);
		expect(fault).toBeInstanceOf(ConfigError);
		expect(String(fault)).toContain(
			`Nightjar acts on GitHub as ${BOT}, which is no person, so it cannot tell whose Features to build: set "assignee" in ${join(dir, '.config', 'nightjar', 'config.json')}`
		);
	});

	it("is config.json's assignee", async () => {
		expect(await personOf(await appWorld(), withApp())).toBe('ann');
	});

	it('is the login of a Tracker that acts as its person beside the App, as one that is not GitHub’s does', async () => {
		const adapters = await appOnly();
		const tracker = { ...adapters.tracker, me: () => Promise.resolve('bob') };
		expect(await personOf({ ...adapters, tracker }, withApp())).toBe('bob');
	});
});

describe('makeAdapters without a Nightjar App', () => {
	it('builds for the signed-in person with no assignee', async () => {
		expect(await personOf(await personWorld(), { HOME: dir })).toBe('ann');
	});

	it("keeps the signed-in person's own words theirs: no owner, and their comment engages no draft", async () => {
		const adapters = await personWorld();
		expect(adapters.tracker.owner).toBeUndefined();
		const { pull, drafted } = await draftOf(adapters);
		github.say(pull.id, 'ann', `Nightjar's words.${FOOTER}`);
		expect((await drafted()).personEngaged).toBe(false);
	});

	it('runs every gh call as the person gh is signed in as, with no token of its own', async () => {
		const adapters = await personWorld();
		expect(await adapters.tracker.me()).toBe('ann');
		await drive(adapters);
		expect(github.calls.filter((c) => c.token !== undefined)).toEqual([]);
		expect(adapters.app).toBeUndefined();
		expect(adapters.checked('ann')).toBe('gh as ann on o/r');
	});
});
