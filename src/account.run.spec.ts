// Which Claude account a run says it uses, and where that never goes, through runNightjar over a fake GitHub and the machine of stand-ins, whose claude names an account by its config folder and none for a token.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { oneEscape } from './fakes/github.js';
import { addProfile, machine, type Machine } from './fakes/machine.js';
import type { FakeGitHub } from './github/fake-github.js';
import { readLoginPause, type PauseOwner } from './login-pause.js';
import { runNightjar } from './main.js';
import { readRun } from './run.js';
import { readStatus, statusPath } from './status.js';

let out: string[];
let m: Machine;
let github: FakeGitHub;
let env: Record<string, string>;
let bare: string;

const git = (cwd: string, ...args: string[]) =>
	spawnSync('git', args, { cwd, env, encoding: 'utf8' }).stdout;

beforeEach(() => {
	out = [];
	vi.spyOn(console, 'log').mockImplementation((...a: unknown[]) => void out.push(a.join(' ')));
	vi.spyOn(console, 'error').mockImplementation((...a: unknown[]) => void out.push(a.join(' ')));
	m = machine();
	env = { ...m.env, PATH: `${m.env.PATH ?? ''}:${process.env.PATH ?? ''}` };
	github = oneEscape();
	// git reaches o/r's address in a folder of the machine's
	const hosted = join(m.base, 'gh');
	bare = join(hosted, 'r.git');
	mkdirSync(bare, { recursive: true });
	writeFileSync(
		join(m.base, 'gitconfig'),
		`[user]\n\tname = Test\n\temail = test@example.com\n[url "${hosted}/"]\n\tinsteadOf = git@github.com:o/\n\tinsteadOf = https://github.com/o/\n`
	);
	git(bare, 'init', '-q', '--bare', '-b', 'main');
	m.writeConfig({
		tracker: { type: 'github', repo: 'o/r' },
		codeHost: { type: 'github', repo: 'o/r' },
		check: 'true',
		allowedCommands: ['true']
	});
	writeFileSync(join(m.root, '.gitignore'), '.factory/\n');
	git(m.root, 'add', '.');
	git(m.root, 'commit', '-q', '-m', 'first');
	git(m.root, 'push', '-q', 'origin', 'main');
	git(m.root, 'remote', 'set-head', 'origin', 'main');
});
afterEach(() => {
	vi.restoreAllMocks();
	m.remove();
});

const run = (argv: string[], extra: Record<string, string> = {}) =>
	runNightjar(argv, {
		os: { platform: 'linux', kernel: '' },
		cwd: m.root,
		env: { ...env, ...extra },
		gh: github.gh,
		// the run lock is read, not the machine's uptime
		bootedAt: 0
	});

const view = () => {
	const read = readRun(m.root, { env });
	if (!read.supported) throw new Error('status.json reads as unsupported');
	return read;
};

describe('the first line of a run', () => {
	it('names the Tracker account and the Claude account, each by what it is', async () => {
		expect(await run(['1'])).toBe(0);
		expect(out[0]).toBe('nightjar: o/r, GitHub: ann, Claude: ann@x.io (Acme)');
		expect(view().claudeAccount).toEqual({
			kind: 'known',
			email: 'ann@x.io',
			organization: 'Acme'
		});
		expect(view().trackerAccount?.name).toBe('ann');
	});

	it('says a token’s account is not known and how to pick one by name, prints neither the token nor a fingerprint of it, and writes no token to status.json', async () => {
		const token = 'sk-ant-oat01-secret';
		expect(await run(['1'], { CLAUDE_CODE_OAUTH_TOKEN: token })).toBe(0);
		expect(out[0]).toBe(
			'nightjar: o/r, GitHub: ann, Claude: a saved token, account not known (--profile NAME picks an account by name)'
		);
		const status = readFileSync(join(m.root, '.factory', 'status.json'), 'utf8');
		const fingerprint = createHash('sha256').update(token).digest('hex').slice(0, 6);
		expect(out.join('\n')).not.toContain(token);
		expect(out.join('\n')).not.toContain(fingerprint);
		expect(status).not.toContain(token);
		// the page tells whose a stored Pause is by it
		expect(readStatus(statusPath(m.root))?.tokenFingerprint).toMatch(new RegExp(`^${fingerprint}`));
		expect(view().claudeAccount).toEqual({ kind: 'token' });
	});

	it('says it bills the API key with --use-api-key, and names no Claude account', async () => {
		expect(await run(['1', '--use-api-key'], { ANTHROPIC_API_KEY: 'sk-test' })).toBe(0);
		expect(out[0]).toBe('nightjar: o/r, GitHub: ann, billing ANTHROPIC_API_KEY');
		expect(view().claudeAccount).toBeNull();
	});
});

it('tags the limit readings of a run with --profile work with the work folder', async () => {
	const resetsAt = Math.floor(Date.now() / 1000) + 3 * 3600;
	expect(await run(['1', '--profile', 'work'], { FAKE_CLAUDE_WARNING: String(resetsAt) })).toBe(0);
	expect(out[0]).toBe('nightjar: o/r, GitHub: ann, Claude: ann@work.example (Globex)');
	expect(readStatus(statusPath(m.root))?.warnings).toMatchObject([
		{ resetsAt, login: join(m.env.HOME ?? '', '.claude-work', 'nightjar-pause.json') }
	]);
});

describe('a run where two profiles are signed in to one account', () => {
	const ACME = { email: 'ann@x.io', organization: 'Acme' };
	const warned = () => out.filter((line) => line.includes('are signed in to one Claude account'));
	beforeEach(() => {
		addProfile(m, 'personal', ACME);
		addProfile(m, 'twin', ACME);
		addProfile(m, 'work', { email: 'ann@work.example', organization: 'Globex' });
	});

	it('warns once when it is on one of them, though another profile’s claude hangs', async () => {
		addProfile(m, 'hung', 'hangs');
		expect(await run(['1', '--profile', 'personal'])).toBe(0);
		expect(warned()).toEqual([
			`nightjar: the profiles personal and twin are signed in to one Claude account, ann@x.io (Acme), so they share one limit. To give twin another account, sign it in again: CLAUDE_CONFIG_DIR=${join(m.env.HOME ?? '', '.claude-twin')} claude auth login`
		]);
		expect(JSON.stringify(github.calls)).not.toMatch(/ann@x\.io|Acme/);
	});

	it('says nothing of them when it is on another', async () => {
		expect(await run(['1', '--profile', 'work'])).toBe(0);
		expect(out[0]).toContain('Claude: ann@work.example (Globex)');
		expect(warned()).toEqual([]);
	});
});

describe('a Pause stored in the config folder', () => {
	const until = new Date(Date.now() + 3 * 24 * 3600_000).toISOString();
	const file = () => join(m.env.HOME ?? '', '.claude', 'nightjar-pause.json');
	const store = (owner?: PauseOwner) => {
		mkdirSync(dirname(file()), { recursive: true });
		const pause = { limit: 'usage', window: 'weekly', fill: 100, reset: until, until, at: until };
		writeFileSync(file(), JSON.stringify(owner === undefined ? pause : { owner, ...pause }));
		return readFileSync(file(), 'utf8');
	};
	const passed = () => out.filter((line) => line.includes('going on past a stored pause'));
	// the account the folder was signed in to before ann@x.io of Acme
	const before = { kind: 'account', email: 'ann@old.example', organization: 'Initech' } as const;

	it('of the account the folder was signed in to before lets the run work, which says so once and leaves the file', async () => {
		const stored = store(before);
		expect(await run(['1'])).toBe(0);
		expect(passed()).toHaveLength(1);
		expect(passed()[0]).toContain("another Claude account's, ann@old.example (Initech)");
		expect(github.calls.some((c) => c.method === 'POST' && c.path === 'repos/o/r/pulls')).toBe(
			true
		);
		expect(readFileSync(file(), 'utf8')).toBe(stored);
		// what others read says nothing of it
		expect(JSON.stringify(github.calls)).not.toMatch(/ann@old\.example|Initech/);
	});

	it('of another account gives way to a limit the run reaches itself, though it ends later', async () => {
		store(before);
		const resetsAt = Math.floor(Date.now() / 1000) + 3 * 3600;
		expect(await run(['1'], { FAKE_CLAUDE_LIMIT: String(resetsAt) })).toBe(1);
		expect(readLoginPause(file(), new Date())).toMatchObject({
			owner: { kind: 'account', email: 'ann@x.io', organization: 'Acme' },
			until: new Date(resetsAt * 1000).toISOString()
		});
	});

	it('from an older Nightjar, which names nobody, or of the run’s own account holds the run until its reset', async () => {
		for (const owner of [
			undefined,
			{ kind: 'account', email: 'Ann@x.io', organization: 'Acme' } as const
		]) {
			out = [];
			const stored = store(owner);
			expect(await run(['1'])).toBe(1);
			expect(out.join('\n')).toContain("paused: Claude's weekly usage limit was reached");
			expect(passed()).toEqual([]);
			expect(readFileSync(file(), 'utf8')).toBe(stored);
		}
	});

	it('is stored for a saved token under its fingerprint, never the token', async () => {
		const token = 'sk-ant-oat01-secret';
		const resetsAt = Math.floor(Date.now() / 1000) + 3 * 3600;
		const env = { CLAUDE_CODE_OAUTH_TOKEN: token, FAKE_CLAUDE_LIMIT: String(resetsAt) };
		expect(await run(['1'], env)).toBe(1);
		expect(readLoginPause(file(), new Date())?.owner?.kind).toBe('token');
		expect(readFileSync(file(), 'utf8')).not.toContain(token);
	});
});

// what a person may paste into an issue, or what others read there
describe('the Claude account’s email and organization', () => {
	const PRIVATE = /ann@x\.io|Acme/;

	it.each([
		['a build that opened its draft', {}, 0],
		[
			'a build a Pause on the usage limit cut off',
			{ FAKE_CLAUDE_LIMIT: String(Math.floor(Date.now() / 1000) + 3 * 3600) },
			1
		]
	])(
		'reach no Status note, pull request, commit, Logbook or Case file after %s',
		async (_name, extra, code) => {
			expect(await run(['1'], extra)).toBe(code);
			// the run knew them, and said them on this machine
			expect(out[0]).toMatch(PRIVATE);
			expect(view().claudeAccount).toMatchObject({ email: 'ann@x.io', organization: 'Acme' });

			const written = github.calls.filter((c) => c.method !== 'GET');
			expect(written.some((c) => c.path === 'repos/o/r/issues/1/comments')).toBe(true);
			expect(written.some((c) => /^repos\/o\/r\/pulls/.test(c.path))).toBe(code === 0);
			expect(JSON.stringify(github.calls)).not.toMatch(PRIVATE);
			expect(git(bare, 'log', '--all', '--format=%an %ae %B')).not.toMatch(PRIVATE);

			const logbooks = join(m.root, '.factory', 'logbook');
			const files = readdirSync(logbooks);
			expect(files).toContain('1.jsonl');
			for (const file of files) {
				expect(readFileSync(join(logbooks, file), 'utf8')).not.toMatch(PRIVATE);
			}

			out = [];
			expect(await run(['diagnose', '1'])).toBe(0);
			expect(out.join('\n')).toContain('# Case file of #1');
			expect(out.join('\n')).not.toMatch(PRIVATE);
		}
	);
});
