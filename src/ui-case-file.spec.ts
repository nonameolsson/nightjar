// `nightjar ui`'s Case file: the route that serves a Feature's Case file as Markdown, and the button on the Feature's page that copies it. Over a mock .factory/ in a real git repo, with a fake Tracker and Code host.
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Script } from 'node:vm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Remote } from './case-file-remote.js';
import { CASE_FILE_SECTIONS, gatherCaseFile, renderCaseFile } from './case-file.js';
import { FakeCodeHost } from './fakes/code-host.js';
import { FakeTracker } from './fakes/tracker.js';
import { ledgerPath, record } from './ledger.js';
import { fileLogbook } from './logbook.js';
import { runNightjar } from './main.js';
import type { Entry } from './spend.js';
import { logbookPage, startUi, type Ui } from './ui.js';
import { readLogbook } from './logbook-reader.js';
import { readFactory } from './status-reader.js';
import { remoteFrom } from './ui-tracker.js';

let home: string;
let dir: string;
let ui: Ui | null;
let out: string[];

const git = (cwd: string, ...args: string[]) =>
	execFileSync('git', args, {
		cwd,
		env: {
			...process.env,
			HOME: home,
			GIT_AUTHOR_NAME: 'Test',
			GIT_AUTHOR_EMAIL: 'test@example.com',
			GIT_COMMITTER_NAME: 'Test',
			GIT_COMMITTER_EMAIL: 'test@example.com'
		}
	})
		.toString()
		.trim();

beforeEach(() => {
	home = realpathSync(mkdtempSync(join(tmpdir(), 'nightjar-ui-case-')));
	dir = join(home, 'app');
	mkdirSync(dir);
	git(dir, 'init', '-q', '-b', 'main');
	writeFileSync(join(dir, 'README.md'), 'the start\n');
	git(dir, 'add', '-A');
	git(dir, 'commit', '-q', '-m', 'the start');
	git(dir, 'update-ref', 'refs/remotes/origin/main', 'HEAD');
	ui = null;
	out = [];
	vi.spyOn(console, 'log').mockImplementation((...a: unknown[]) => void out.push(a.join(' ')));
});
afterEach(async () => {
	vi.restoreAllMocks();
	await ui?.close();
	rmSync(home, { recursive: true, force: true });
});

const ENV = () => ({ PATH: process.env.PATH, HOME: home });
const NOW = new Date(2026, 9, 30, 9, 30);
const at = (minute: number) => new Date(2026, 9, 30, 9, minute).toISOString();

// a Build of Feature #1 that began and built Ticket #2
const recorded = () => {
	fileLogbook(dir).write({
		at: at(0),
		feature: '1',
		kind: 'buildStarted',
		by: 'go',
		branch: 'factory/1-one',
		base: 'main',
		workflow: null
	});
	const line: Entry = {
		at: at(4),
		repo: 'o/app',
		feature: '1',
		ticket: '2',
		branch: 'factory/1-one',
		step: 'build',
		session: 'session-1',
		costUsd: 3,
		outcome: 'built',
		durationMs: 62_000
	};
	record(ledgerPath(dir), line);
};

const open = async (remote?: () => Promise<Remote>) => {
	ui = await startUi({
		root: dir,
		port: 0,
		now: () => NOW,
		alive: () => false,
		env: ENV(),
		...(remote === undefined ? {} : { remote })
	});
	return ui;
};

const get = async (path: string, method = 'GET') => {
	const got = await fetch(`http://127.0.0.1:${String(ui?.port)}${path}`, { method });
	return { status: got.status, type: got.headers.get('content-type'), text: await got.text() };
};

const OFFLINE = () => Promise.resolve<Remote>({ kind: 'offline' });

// a Tracker with Feature #1 over its Ticket #2, and a Code host with no pull request
const hosts = () => {
	const tracker = new FakeTracker('ann')
		.add({ id: '1', title: 'One thing', children: ['2'], assignees: ['ann'], signals: ['go'] })
		.add({ id: '2', title: 'First', signals: ['ready'] });
	return { tracker, codeHost: new FakeCodeHost() };
};

// the body of one section: the lines from its heading to the next
function section(text: string, name: string): string {
	const start = text.indexOf(`\n## ${name}\n`);
	if (start < 0) throw new Error(`no section ${name}`);
	const rest = text.slice(start + name.length + 5);
	const end = rest.indexOf('\n## ');
	return end < 0 ? rest : rest.slice(0, end);
}

describe('nightjar ui: /features/<id>/case-file.md', () => {
	it('answers text/markdown with the Case file nightjar diagnose prints from the same .factory/', async () => {
		recorded();
		await open(OFFLINE);

		const served = await get('/features/1/case-file.md');
		const code = await runNightjar(['diagnose', '--offline', '1'], {
			os: { platform: 'linux', kernel: '' },
			env: ENV(),
			cwd: dir,
			alive: () => false,
			now: () => NOW
		});

		expect(served.status).toBe(200);
		expect(served.type).toBe('text/markdown; charset=utf-8');
		expect(code).toBe(0);
		// the command prints the document without its last newline
		expect(served.text.trimEnd()).toBe(out.join('\n'));
		expect(served.text.split('\n')[0]).toBe('# Case file of #1');
		expect([...served.text.matchAll(/^## (.*)$/gm)].map((m) => m[1])).toEqual([
			...CASE_FILE_SECTIONS
		]);
	});

	it('holds what the Tracker and the Code host the page holds say, as the module renders it', async () => {
		recorded();
		const held = hosts();
		const remote = () => Promise.resolve<Remote>({ kind: 'hosts', ...held });
		await open(remote);

		const served = await get('/features/1/case-file.md');
		const found = await gatherCaseFile({
			root: dir,
			feature: '1',
			env: ENV(),
			alive: () => false,
			now: () => NOW,
			remote: { kind: 'hosts', ...held }
		});
		if (found === null) throw new Error('no Case file was gathered');

		expect(served.text).toBe(renderCaseFile(found));
		expect(section(served.text, 'Tracker')).toContain('- Feature: #1 `One thing`');
	});

	it('answers 404 for a Feature nothing was recorded for, and for a path it does not serve', async () => {
		recorded();
		await open(OFFLINE);

		expect((await get('/features/7/case-file.md')).status).toBe(404);
		expect((await get('/features/1/case-file.txt')).status).toBe(404);
		expect((await get('/features/1/case-file.md/more')).status).toBe(404);
		expect((await get('/features/1/case-file.md?repo=nope')).status).toBe(404);
	});

	it('answers a HEAD with its headers and no body', async () => {
		recorded();
		await open(OFFLINE);

		const head = await get('/features/1/case-file.md', 'HEAD');

		expect(head.status).toBe(200);
		expect(head.type).toBe('text/markdown; charset=utf-8');
		expect(head.text).toBe('');
	});

	it('still serves the Case file, saying it could not read, when the page cannot open the Tracker', async () => {
		recorded();
		await open(() => Promise.reject(new Error('gh: not signed in')));

		const served = await get('/features/1/case-file.md');

		expect(served.status).toBe(200);
		expect(section(served.text, 'Tracker').trim()).toBe('could not read: gh: not signed in');
		expect(section(served.text, 'Pull request').trim()).toBe('could not read: gh: not signed in');
		expect(section(served.text, 'Logbook')).toContain('Logbook of #1');
		expect([...served.text.matchAll(/^## (.*)$/gm)].map((m) => m[1])).toEqual([
			...CASE_FILE_SECTIONS
		]);
	});

	it('still serves the Case file, saying it could not read, when one Tracker read fails', async () => {
		recorded();
		const held = hosts();
		vi.spyOn(held.tracker, 'tickets').mockRejectedValue(new Error('tickets are down'));
		await open(() => Promise.resolve({ kind: 'hosts', ...held }));

		const served = await get('/features/1/case-file.md');
		const tracker = section(served.text, 'Tracker');

		expect(served.status).toBe(200);
		expect(tracker).toContain('- Feature: #1 `One thing`');
		expect(tracker).toContain('could not read: tickets are down');
	});

	it('says the page holds no Tracker or Code host when it was given none', async () => {
		recorded();
		await open();

		const served = await get('/features/1/case-file.md');

		expect(served.status).toBe(200);
		expect(section(served.text, 'Tracker').trim()).toBe(
			'could not read: this page holds no Tracker or Code host'
		);
	});

	it('reads through a page that holds its Tracker and Code host whole, or none', async () => {
		const held = hosts();
		expect(await remoteFrom(() => Promise.resolve({ hosts: held }))()).toEqual({
			kind: 'hosts',
			...held
		});
		expect(await remoteFrom(() => Promise.resolve({}))()).toEqual({
			kind: 'failed',
			reason: 'this page holds no Tracker or Code host'
		});
	});
});

describe("a Feature's page: the Copy Case file button", () => {
	const buttonOf = (html: string) =>
		/<button type="button" class="copy" data-case-file="([^"]*)">Copy Case file<\/button>/.exec(
			html
		)?.[1];

	it('is a button that holds the Case file route, with a line beside it that says the copy happened', async () => {
		recorded();
		await open(OFFLINE);

		const page = await get('/features/1');

		expect(page.status).toBe(200);
		expect(buttonOf(page.text)).toBe('/features/1/case-file.md');
		expect(page.text).toContain(
			'Copy Case file</button><span class="hint sr" role="status"></span>'
		);
	});

	it('carries the repo of a Feature that builds in another repo, so the copy is that repo’s Case file', () => {
		recorded();
		const html = logbookPage(
			readLogbook(dir, '1'),
			readFactory(dir),
			undefined,
			undefined,
			undefined,
			'o/other'
		);

		expect(buttonOf(html)).toBe('/features/1/case-file.md?repo=o%2Fother');
	});

	it('is left off a Feature Nightjar recorded nothing for, which has no Case file to copy', async () => {
		recorded();
		await open(OFFLINE);

		const page = await get('/features/9');

		expect(page.status).toBe(200);
		expect(page.text).not.toContain('Copy Case file');
		expect((await get('/features/9/case-file.md')).status).toBe(404);
	});

	it('is followed by a script that the engine can read, which copies what the route serves', async () => {
		recorded();
		await open(OFFLINE);

		const page = await get('/features/1');
		const scripts = [...page.text.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1] ?? '');

		for (const code of scripts) expect(() => new Script(code)).not.toThrow();
		expect(scripts.join('\n')).toContain('button[data-case-file]');
		expect(scripts.join('\n')).toContain('dataset.caseFile');
		expect(scripts.join('\n')).toContain('Copying…');
		expect(scripts.join('\n')).toContain('case-file-copy');
	});
});
