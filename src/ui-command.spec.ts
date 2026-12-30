// `nightjar ui` as a command: its arguments, the repo root it finds, and a port that is taken.
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { createServer, type Server } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { USAGE } from './args.js';
import { defined } from './fakes/defined.js';
import { FakeGitHub } from './github/fake-github.js';
import { GitHubTracker } from './github/tracker.js';
import { writeShortlistFile } from './shortlist-file.js';
import { DEFAULT_SIGNAL_NAMES } from './signals.js';
import { answerKey } from './step-state.js';
import { fileLogbook } from './logbook.js';
import { runNightjar } from './main.js';
import { statusFile } from './fakes/status.js';
import { personConfigMark } from './person-config.js';
import { statusNoteText } from './status-note.js';
import { noteStepsOf } from './step-ticks.js';
import { writeSurveyFile } from './survey-file.js';

let dir: string;
let out: string[];
let err: string[];
let held: Server | null;
beforeEach(() => {
	dir = realpathSync(mkdtempSync(join(tmpdir(), 'nightjar-ui-command-')));
	spawnSync('git', ['init', '-q'], { cwd: dir });
	out = [];
	err = [];
	held = null;
	vi.spyOn(console, 'log').mockImplementation((...a: unknown[]) => void out.push(a.join(' ')));
	vi.spyOn(console, 'error').mockImplementation((...a: unknown[]) => void err.push(a.join(' ')));
});
afterEach(async () => {
	vi.restoreAllMocks();
	await new Promise((done) => (held === null ? done(null) : held.close(done)));
	rmSync(dir, { recursive: true, force: true });
});

const host = (cwd: string) => ({
	os: { platform: 'linux' as const, kernel: '' },
	env: { PATH: process.env.PATH },
	cwd
});

// the port a started `nightjar ui` says it serves on
const servedPort = () => {
	const line = out.find((l) => l.includes('http://127.0.0.1:'));
	return Number(/127\.0\.0\.1:(\d+)/.exec(line ?? '')?.[1]);
};

// starting the command and drawing its page take far longer than waitFor's 1 s under the full check
const BUSY = { timeout: 60_000 };
const listening = () => vi.waitFor(() => expect(servedPort()).toBeGreaterThan(0), BUSY);

describe('nightjar ui', () => {
	it('is listed by nightjar help', () => {
		expect(USAGE).toMatch(/\bui\b.*--port/);
	});

	it('serves the .factory/ of the repo root of the current directory, until it is told to stop', async () => {
		mkdirSync(join(dir, '.factory'));
		statusFile(dir, {
			at: '2026-10-30T08:00:00.000Z',
			// the page lists what completed whether or not this pid is alive
			pid: 42,
			spentTodayUsd: 0,
			dailyUsd: 8,
			doing: { kind: 'idle', nextPollAt: '2026-10-30T08:02:00.000Z' },
			recent: [
				{ seq: 1, at: '2026-10-30T07:50:00.000Z', kind: 'failed', feature: '77', why: 'nope' }
			]
		});
		const sub = join(dir, 'packages', 'app');
		mkdirSync(sub, { recursive: true });
		const stop = new AbortController();
		const done = runNightjar(['ui', '--port', '0'], { ...host(sub), stop: stop.signal });
		await listening();
		const page = await (await fetch(`http://127.0.0.1:${String(servedPort())}/`)).text();
		expect(page).toContain('failed: nope');
		stop.abort();
		expect(await done).toBe(0);
	});

	it("reads the Queue and Waiting on you from factory.json's Tracker while nightjar is off, and writes nothing to it", async () => {
		writeFileSync(
			join(dir, 'factory.json'),
			JSON.stringify({
				tracker: { type: 'github', repo: 'o/app' },
				codeHost: { type: 'github', repo: 'o/app' },
				check: 'npm test',
				allowedCommands: ['npm test']
			})
		);
		const github = new FakeGitHub('o/app', 'ann');
		const feature = github.issue({
			title: 'Saved filters',
			body: '',
			state: 'open',
			labels: ['factory-go'],
			assignees: ['ann']
		});
		const ticket = github.issue({
			title: 'A Ticket',
			body: '### Acceptance criteria\n\n- [ ] it works\n',
			state: 'open',
			labels: ['ready-for-agent'],
			assignees: ['ann']
		});
		github.addSubIssue(feature, ticket);
		github.issue({
			title: 'Audit log',
			body: '',
			state: 'open',
			labels: ['needs-info'],
			assignees: ['ann']
		});
		const stop = new AbortController();
		const done = runNightjar(['ui', '--port', '0'], {
			...host(dir),
			// no config.json of the person's own: the page shows the signed-in person's Features
			env: { PATH: process.env.PATH, XDG_CONFIG_HOME: dir },
			gh: github.gh,
			stop: stop.signal
		});
		await listening();
		const url = `http://127.0.0.1:${String(servedPort())}/`;
		await vi.waitFor(
			async () => expect(await (await fetch(url)).text()).toContain('Tracker read'),
			BUSY
		);
		const page = await (await fetch(url)).text();
		expect(page).toContain('Saved filters');
		expect(page).toContain('Audit log');
		expect(page).not.toContain('not known while nightjar is off');
		expect(github.writes()).toEqual([]);
		stop.abort();
		expect(await done).toBe(0);
	});

	it("makes a Survey candidate's Feature on factory.json's Tracker when the person presses Make this the Feature, with no Signal on it", async () => {
		writeFileSync(
			join(dir, 'factory.json'),
			JSON.stringify({
				tracker: { type: 'github', repo: 'o/app' },
				codeHost: { type: 'github', repo: 'o/app' },
				check: 'npm test',
				allowedCommands: ['npm test']
			})
		);
		const name = 'survey-2026-12-09';
		writeSurveyFile(dir, name, {
			at: '2026-12-09T13:00:00.000Z',
			path: null,
			days: 90,
			costUsd: 2,
			summary: 'Tax is tangled into invoices.',
			perFile: [{ file: 'src/invoice.ts', lines: 1200, commits: 30, tested: true }],
			together: [],
			candidates: [
				{
					title: 'Pull tax out',
					kind: 'logic split across files',
					files: ['src/invoice.ts'],
					why: 'They change together.',
					adr: null,
					featureFile:
						'# Pull tax out\n\nWhy.\n\n## Ticket 1: Move it\n\n### Acceptance criteria\n\n- [ ] tax is its own module\n'
				}
			]
		});
		const github = new FakeGitHub('o/app', 'ann');
		const stop = new AbortController();
		const done = runNightjar(['ui', '--port', '0'], {
			...host(dir),
			env: { PATH: process.env.PATH, XDG_CONFIG_HOME: dir },
			gh: github.gh,
			stop: stop.signal
		});
		await listening();
		const url = `http://127.0.0.1:${String(servedPort())}`;
		// the first drawing of the page reads the repo, which has taken more than 10 s in a full run of the check
		await vi.waitFor(
			async () => expect(await (await fetch(`${url}/`)).text()).toContain('data-smake="1"'),
			BUSY
		);
		const answer = await fetch(`${url}/survey/make?survey=${name}&rank=1`, { method: 'POST' });
		expect(answer.status).toBe(200);
		// the Feature and its one Ticket: the Ticket is ready, the Feature carries no Signal
		expect(github.labelsOf(1)).toEqual([]);
		expect(github.labelsOf(2)).toEqual(['ready-for-agent']);
		await vi.waitFor(
			async () =>
				expect(await (await fetch(`${url}/`)).text()).toContain(
					'Made the Feature <a class="ext" href="https://github.com/o/app/issues/1" '
				),
			BUSY
		);
		stop.abort();
		expect(await done).toBe(0);
	});

	it("closes an issue the Shortlist proposes to close on factory.json's Tracker when the person presses Close, with their comment", async () => {
		writeFileSync(
			join(dir, 'factory.json'),
			JSON.stringify({
				tracker: { type: 'github', repo: 'o/app' },
				codeHost: { type: 'github', repo: 'o/app' },
				check: 'npm test',
				allowedCommands: ['npm test']
			})
		);
		const github = new FakeGitHub('o/app', 'ann');
		const issue = github.issue({
			title: 'Dark mode',
			body: '',
			state: 'open',
			labels: [],
			assignees: []
		});
		const [item] = await new GitHubTracker('o/app', github.gh, DEFAULT_SIGNAL_NAMES).openItems();
		const { id, title, author, trusted, updatedAt } = defined(item);
		const state = { updatedAt, labels: [], signals: [], milestone: null, tickets: [] };
		const made = new Date(2026, 0, 2, 9);
		writeShortlistFile(dir, made, {
			at: made.toISOString(),
			session: 's-1',
			costUsd: 1,
			summary: '',
			pulls: [],
			pullsUnread: [],
			next: [],
			close: [
				{ issue: id, title, author, trusted, state, evidence: null, as: 'doubled', why: 'See #9.' }
			],
			dropped: []
		});
		const stop = new AbortController();
		const done = runNightjar(['ui', '--port', '0'], {
			...host(dir),
			env: { PATH: process.env.PATH, XDG_CONFIG_HOME: dir },
			gh: github.gh,
			stop: stop.signal
		});
		await listening();
		const url = `http://127.0.0.1:${String(servedPort())}`;
		await vi.waitFor(
			async () => expect(await (await fetch(`${url}/`)).text()).toContain('data-slask='),
			BUSY
		);
		const answer = await fetch(
			`${url}/shortlist/close?shortlist=shortlist-2026-01-02&issue=${id}`,
			{
				method: 'POST',
				body: JSON.stringify({ comment: 'Issue 9 covers it.' })
			}
		);
		expect(answer.status).toBe(200);
		expect(github.closedAs(issue)).toBe('not_planned');
		// the comment, then the close, and no other write
		expect(github.writes().map((w) => w.method)).toEqual(['POST', 'PATCH']);
		stop.abort();
		expect(await done).toBe(0);
	});

	it("ticks the step in the Feature's Status note on factory.json's Tracker when the person presses Keep this change, posting no comment", async () => {
		writeFileSync(
			join(dir, 'factory.json'),
			JSON.stringify({
				tracker: { type: 'github', repo: 'o/app' },
				codeHost: { type: 'github', repo: 'o/app' },
				check: 'npm test',
				allowedCommands: ['npm test']
			})
		);
		const github = new FakeGitHub('o/app', 'ann');
		const feature = github.issue({
			title: 'Saved filters',
			body: '',
			state: 'open',
			labels: ['ready-for-human'],
			assignees: ['ann']
		});
		const steps = [
			{ cause: 'check' as const },
			{ cause: 'tripwire' as const, tripwires: [{ file: 'package.json', content: 'a' }] }
		];
		const id = String(feature);
		github.say(
			feature,
			'ann',
			statusNoteText({
				state: 'waiting',
				sentence: 'The check fails.',
				steps: noteStepsOf(steps, { feature: id, pull: 'https://github.com/o/app/pull/9' }),
				tickets: [],
				pull: null,
				next: null,
				earlier: [],
				logbook: { feature: id, session: null }
			})
		);
		const book = fileLogbook(dir);
		const at = '2026-10-30T08:00:00.000Z';
		book.write({
			at,
			feature: id,
			kind: 'buildStarted',
			by: 'go',
			branch: 'factory/1',
			base: 'main',
			workflow: null
		});
		book.write({
			at,
			feature: id,
			kind: 'handed',
			to: 'human',
			why: 'the check fails',
			cause: 'check',
			steps
		});
		const stop = new AbortController();
		const done = runNightjar(['ui', '--port', '0'], {
			...host(dir),
			env: { PATH: process.env.PATH, XDG_CONFIG_HOME: dir },
			gh: github.gh,
			stop: stop.signal
		});
		await listening();
		const answer = await fetch(`http://127.0.0.1:${String(servedPort())}/features/${id}/tripwire`, {
			method: 'POST',
			body: '{"file":"package.json","call":"keep"}'
		});
		expect(answer.status).toBe(200);
		await vi.waitFor(() => expect(github.writes().length).toBeGreaterThan(0), BUSY);
		// one edit of the note Nightjar wrote, which notifies no one
		expect(github.writes()).toMatchObject([{ method: 'PATCH' }]);
		expect(String(github.writes()[0]?.fields.body)).toContain('2. ☑ **Keep or undo');
		stop.abort();
		expect(await done).toBe(0);
	});

	it('posts an answer in words to an issue with no Choices as a comment on the pull request', async () => {
		writeFileSync(
			join(dir, 'factory.json'),
			JSON.stringify({
				tracker: { type: 'github', repo: 'o/app' },
				codeHost: { type: 'github', repo: 'o/app' },
				check: 'npm test',
				allowedCommands: ['npm test']
			})
		);
		const github = new FakeGitHub('o/app', 'ann');
		const feature = github.issue({
			title: 'Export CSV',
			body: '',
			state: 'open',
			labels: ['ready-for-human'],
			assignees: ['ann']
		});
		const id = String(feature);
		const issue = { text: 'Say why it is 30 days.', fix: 'person' } as const;
		const book = fileLogbook(dir);
		const at = '2026-10-30T08:00:00.000Z';
		book.write({
			at,
			feature: id,
			kind: 'buildStarted',
			by: 'go',
			branch: 'factory/1',
			base: 'main',
			workflow: null
		});
		// GitHub takes a pull request's comments as an issue's
		const pull = github.issue({
			title: 'Export CSV',
			body: '',
			state: 'open',
			labels: [],
			assignees: []
		});
		const url = `https://github.com/o/app/pull/${String(pull)}`;
		book.write({ at, feature: id, kind: 'pullOpened', url, created: true });
		book.write({ at, feature: id, kind: 'handed', to: 'human', why: 'w', open: [issue] });
		const stop = new AbortController();
		const done = runNightjar(['ui', '--port', '0'], {
			...host(dir),
			env: { PATH: process.env.PATH, XDG_CONFIG_HOME: dir },
			gh: github.gh,
			stop: stop.signal
		});
		await listening();
		const answer = await fetch(
			`http://127.0.0.1:${String(servedPort())}/features/${id}/reply?question=${encodeURIComponent(answerKey(issue))}`,
			{ method: 'POST', body: '{"letter":"","note":"The law asks for it."}' }
		);
		expect(await answer.text()).toBe('{"ok":true,"said":"The law asks for it."}');
		expect(github.writes()).toMatchObject([
			{ method: 'POST', fields: { body: '> Say why it is 30 days.\n\nThe law asks for it.' } }
		]);
		stop.abort();
		expect(await done).toBe(0);
	});

	it('serves the page when the Tracker cannot be built, and says why', async () => {
		const stop = new AbortController();
		const done = runNightjar(['ui', '--port', '0'], { ...host(dir), stop: stop.signal });
		await listening();
		const url = `http://127.0.0.1:${String(servedPort())}/`;
		await vi.waitFor(
			async () => expect(await (await fetch(url)).text()).toContain('could not read the Tracker'),
			BUSY
		);
		stop.abort();
		expect(await done).toBe(0);
	});

	it('says the port is taken, and exits 2', async () => {
		held = createServer();
		await new Promise<void>((ready) => held?.listen(0, '127.0.0.1', ready));
		const where = held.address();
		if (where === null || typeof where === 'string')
			throw new Error('the held port has no address');
		const taken = where.port;
		const code = await runNightjar(['ui', '--port', String(taken)], host(dir));
		expect(code).toBe(2);
		expect(err.join('\n')).toContain(`port ${String(taken)} is taken`);
	});

	it('has no flag to widen where it listens', async () => {
		for (const argv of [
			['--host', '0.0.0.0'],
			['--port'],
			['--port', 'x'],
			['--port', '70000'],
			['5']
		]) {
			err = [];
			expect(await runNightjar(['ui', ...argv], host(dir))).toBe(2);
			expect(err.join('\n')).toContain('nightjar ui');
		}
	});

	it('refuses an --allow-host that is not a lowercase DNS name, and serves nothing', async () => {
		for (const name of [
			'localhost',
			'127.0.0.1',
			'10.0.0.1',
			'*.ts.net',
			'https://box.ts.net',
			'box.ts.net:443',
			'Box.ts.net',
			'box'
		]) {
			err = [];
			expect(await runNightjar(['ui', '--allow-host', name], host(dir))).toBe(2);
			expect(err.join('\n')).toContain('--allow-host needs a lowercase DNS name');
		}
		err = [];
		expect(await runNightjar(['ui', '--allow-host'], host(dir))).toBe(2);
		expect(err.join('\n')).toContain('--allow-host needs a value');
	});

	it('answers the one --allow-host name and no other, and still listens on 127.0.0.1', async () => {
		const stop = new AbortController();
		const done = runNightjar(['ui', '--port', '0', '--allow-host', 'box.tail1.ts.net'], {
			...host(dir),
			stop: stop.signal
		});
		await listening();
		expect(out.join('\n')).toContain('also answers https://box.tail1.ts.net');
		// whoever the proxy lets through can write what the page writes: the Go, a reply on a pull request in the person's name, and their limits
		expect(out.join('\n')).toContain(
			'anyone it lets through can give the Go, reply on your pull requests as you, close an issue your Shortlist proposes to close and change your limits'
		);
		const port = servedPort();
		const get = (hostHeader: string) =>
			new Promise<number>((answer, fail) => {
				const req = request(
					{ host: '127.0.0.1', port, path: '/', headers: { host: hostHeader } },
					(res) => {
						res.resume();
						answer(res.statusCode ?? 0);
					}
				);
				req.on('error', fail);
				req.end();
			});
		expect(await get('box.tail1.ts.net')).toBe(200);
		expect(await get('box.tail1.ts.net:8443')).toBe(200);
		expect(await get(`127.0.0.1:${String(port)}`)).toBe(200);
		expect(await get('other.tail1.ts.net')).toBe(403);
		expect(await get('evil.box.tail1.ts.net')).toBe(403);
		expect(await get('box.tail1.ts.net:x')).toBe(403);
		stop.abort();
		expect(await done).toBe(0);
	});

	it('without --allow-host refuses any Host but this machine', async () => {
		const stop = new AbortController();
		const done = runNightjar(['ui', '--port', '0'], { ...host(dir), stop: stop.signal });
		await listening();
		const status = await new Promise<number>((answer, fail) => {
			const req = request(
				{
					host: '127.0.0.1',
					port: servedPort(),
					path: '/',
					headers: { host: 'box.tail1.ts.net' }
				},
				(res) => {
					res.resume();
					answer(res.statusCode ?? 0);
				}
			);
			req.on('error', fail);
			req.end();
		});
		expect(status).toBe(403);
		stop.abort();
		expect(await done).toBe(0);
	});

	it('refuses a wrong Stuck time or Costly share in the person’s own config, naming the file and the field, and serves nothing', async () => {
		mkdirSync(join(dir, 'nightjar'));
		const file = join(dir, 'nightjar', 'config.json');
		writeFileSync(file, JSON.stringify({ stuckMinutes: 0, costlyShare: 80 }));
		const code = await runNightjar(['ui', '--port', '0'], {
			...host(dir),
			env: { PATH: process.env.PATH, XDG_CONFIG_HOME: dir }
		});
		expect(code).toBe(2);
		const said = err.join('\n');
		expect(said).toContain(`${file}: stuckMinutes: `);
		expect(said).toContain(`${file}: costlyShare: `);
		expect(servedPort()).toBeNaN();
	});

	it('shows a Build as Stuck by a stuckMinutes saved on the Settings page, with no restart, and keeps the last good one when the file breaks', async () => {
		mkdirSync(join(dir, '.factory'));
		const now = new Date('2026-10-30T08:00:00.000Z');
		const ago = (minutes: number) => new Date(now.getTime() - minutes * 60_000).toISOString();
		statusFile(dir, {
			at: ago(0),
			pid: process.pid,
			spentTodayUsd: 0,
			dailyUsd: 8,
			doing: {
				kind: 'building',
				feature: '8',
				title: 'Saved filters',
				ticket: '9',
				step: 'build',
				round: null,
				rounds: null,
				session: null,
				startedAt: ago(30),
				featureStartedAt: ago(30)
			}
		});
		fileLogbook(dir).write({
			at: ago(30),
			feature: '8',
			kind: 'buildStarted',
			by: 'go',
			branch: 'factory/8',
			base: 'main',
			workflow: null
		});
		const env = { PATH: process.env.PATH, HOME: dir, XDG_CONFIG_HOME: dir };
		const file = join(dir, 'nightjar', 'config.json');
		mkdirSync(join(dir, 'nightjar'));
		writeFileSync(file, '{ "stuckMinutes": 600 }');
		const stop = new AbortController();
		const done = runNightjar(['ui', '--port', '0'], {
			...host(dir),
			env,
			now: () => now,
			stop: stop.signal
		});
		await listening();
		const url = `http://127.0.0.1:${String(servedPort())}`;
		const stuck = async () =>
			(await (await fetch(`${url}/`)).text()).includes('<i class="tmark" data-trouble="stuck"');
		expect(await stuck()).toBe(false);
		const saved = await fetch(`${url}/settings/person`, {
			method: 'POST',
			body: JSON.stringify({ held: personConfigMark(env), changes: { stuckMinutes: 5 } })
		});
		expect(saved.status).toBe(200);
		expect(await stuck()).toBe(true);
		writeFileSync(file, '{ "stuckMinutes": ');
		expect(await stuck()).toBe(true);
		stop.abort();
		expect(await done).toBe(0);
	});

	it("gives a save of Repo settings factory.json's Code host, and says git's own fault where there is no origin", async () => {
		writeFileSync(
			join(dir, 'factory.json'),
			JSON.stringify({
				tracker: { type: 'github', repo: 'o/app' },
				codeHost: { type: 'github', repo: 'o/app' },
				check: 'npm test',
				allowedCommands: ['npm test']
			})
		);
		const github = new FakeGitHub('o/app', 'ann');
		const stop = new AbortController();
		const done = runNightjar(['ui', '--port', '0'], {
			...host(dir),
			env: { PATH: process.env.PATH, HOME: dir, XDG_CONFIG_HOME: dir },
			gh: github.gh,
			stop: stop.signal
		});
		await listening();
		const url = `http://127.0.0.1:${String(servedPort())}/settings`;
		expect(await (await fetch(url)).text()).toContain('data-set-form="repo"');
		const saved = await fetch(`${url}/repo`, {
			method: 'POST',
			body: JSON.stringify({ changes: { check: { was: 'npm test', value: 'make check' } } })
		});
		expect(saved.status).toBe(502);
		expect(await saved.text()).toContain('git fetch');
		expect(github.writes()).toEqual([]);
		stop.abort();
		expect(await done).toBe(0);
	});

	it('refuses outside a git checkout', async () => {
		const loose = realpathSync(mkdtempSync(join(tmpdir(), 'nightjar-ui-loose-')));
		try {
			// the temp dir may itself sit in a checkout on some machines; GIT_CEILING_DIRECTORIES keeps git from climbing
			const code = await runNightjar(['ui'], {
				...host(loose),
				env: { PATH: process.env.PATH, GIT_CEILING_DIRECTORIES: tmpdir() }
			});
			expect(code).toBe(2);
			expect(err.join('\n')).toContain('not inside a git checkout');
		} finally {
			rmSync(loose, { recursive: true, force: true });
		}
	});
});
