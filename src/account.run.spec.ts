// Which Claude account a run says it uses, and where that never goes, through runNightjar over a fake GitHub and the machine of stand-ins, whose claude names an account by its config folder and none for a token.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { oneEscape } from './fakes/github.js';
import { addProfile, machine, type Machine } from './fakes/machine.js';
import type { FakeGitHub } from './github/fake-github.js';
import { ledgerPath, readEntries } from './ledger.js';
import { logbookLines } from './logbook-command.js';
import { readLogbook } from './logbook-reader.js';
import { fileLogbook } from './logbook.js';
import { fileLoginPauses, readLoginPause, type PauseOwner } from './login-pause.js';
import { runNightjar } from './main.js';
import { readRun } from './run.js';
import { DEFAULT_SIGNAL_NAMES } from './signals.js';
import { readStatus, statusPath } from './status.js';

// the run's clock and every read's
const now = new Date('2026-11-10T09:00:00.000Z');
// a limit's reset three hours on, in the epoch seconds Claude gives
const RESETS_AT = now.getTime() / 1000 + 3 * 3600;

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
		now: () => now,
		// the run lock is read, not the machine's uptime
		bootedAt: 0
	});

const view = () => {
	const read = readRun(m.root, { env, now: () => now });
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
		// the page tells whose a stored Pause is by it
		const fingerprint = readStatus(statusPath(m.root))?.tokenFingerprint ?? '';
		expect(fingerprint).toMatch(/^[0-9a-f]{12}$/);
		expect(out.join('\n')).not.toContain(token);
		expect(out.join('\n')).not.toContain(fingerprint);
		expect(readFileSync(statusPath(m.root), 'utf8')).not.toContain(token);
		expect(view().claudeAccount).toEqual({ kind: 'token' });
	});

	it('says it bills the API key with --use-api-key, and names no Claude account', async () => {
		expect(await run(['1', '--use-api-key'], { ANTHROPIC_API_KEY: 'sk-test' })).toBe(0);
		expect(out[0]).toBe('nightjar: o/r, GitHub: ann, billing ANTHROPIC_API_KEY');
		expect(view().claudeAccount).toBeNull();
	});
});

it('tags the limit readings of a run with --profile work with the work folder', async () => {
	const warning = { FAKE_CLAUDE_WARNING: String(RESETS_AT) };
	expect(await run(['1', '--profile', 'work'], warning)).toBe(0);
	expect(out[0]).toBe('nightjar: o/r, GitHub: ann, Claude: ann@work.example (Globex)');
	const login = join(m.env.HOME ?? '', '.claude-work', 'nightjar-pause.json');
	const status = readStatus(statusPath(m.root));
	expect(status?.warnings).toMatchObject([{ resetsAt: RESETS_AT, login }]);
	// the page of the run looks for its Pause there too
	expect(status?.login).toBe(login);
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

describe('a run with a Login pool', () => {
	const ACME = { email: 'ann@x.io', organization: 'Acme' };
	const GLOBEX = { email: 'ann@work.example', organization: 'Globex' };
	const folder = (name: string) => join(m.env.HOME ?? '', `.claude-${name}`);
	const settings = (person: Record<string, unknown>) => {
		const config = join(m.env.HOME ?? '', '.config', 'nightjar');
		mkdirSync(config, { recursive: true });
		writeFileSync(join(config, 'config.json'), JSON.stringify(person));
	};
	const pool = (...profiles: string[]) => settings({ profiles });
	// the config folder and the token each Session ran with, each pair once
	const sessions = () => {
		const calls = m.calls('claude').matchAll(/^(.*) \[dir=(.*) token=(.*)\]$/gm);
		const ran = [...calls].filter(([, args = '']) => !/^(auth status|--version)/.test(args));
		return [...new Set(ran.map(([, , dir = '', token = '']) => `${dir} ${token}`))];
	};
	const TOKEN = { CLAUDE_CODE_OAUTH_TOKEN: 'tok-1' };

	it('starts its Sessions on the first login that is signed in, with no saved token, and says which it passed over', async () => {
		const out1 = addProfile(m, 'out', 'signed out');
		addProfile(m, 'work', GLOBEX);
		addProfile(m, 'personal', ACME);
		pool('out', 'work', 'personal');
		expect(await run(['1'], TOKEN)).toBe(0);
		expect(out[0]).toBe('nightjar: o/r, GitHub: ann, Claude: ann@work.example (Globex)');
		expect(sessions()).toEqual([`${folder('work')} `]);
		expect(out.filter((l) => l.startsWith('nightjar: login '))).toEqual([
			`nightjar: login out: not signed in, config ${out1}, so a run passes over it. To sign it in: CLAUDE_CONFIG_DIR=${out1} claude auth login`
		]);
		const status = readStatus(statusPath(m.root));
		expect(status?.login).toBe(join(folder('work'), 'nightjar-pause.json'));
		expect(status?.startedWith?.profiles).toEqual(['out', 'work', 'personal']);
		expect(JSON.stringify(github.calls)).not.toMatch(/ann@work\.example|Globex/);
	});

	it('does not start when none is signed in, and says how to sign each in', async () => {
		addProfile(m, 'out', 'signed out');
		addProfile(m, 'gone', 'signed out');
		pool('out', 'gone');
		expect(await run(['1'], TOKEN)).toBe(2);
		expect(out.join('\n')).toContain('no login of your Login pool (profiles in config.json)');
		expect(out.join('\n')).toContain(`CLAUDE_CONFIG_DIR=${folder('gone')} claude auth login`);
		expect(sessions()).toEqual([]);
	});

	it('says once that two logins on one account count as one', async () => {
		addProfile(m, 'personal', ACME);
		addProfile(m, 'twin', ACME);
		pool('twin', 'personal');
		expect(await run(['1'])).toBe(0);
		expect(out.filter((l) => l.includes('signed in to one Claude account'))).toEqual([
			'nightjar: twin and personal in your Login pool are signed in to one Claude account, ann@x.io (Acme), so they count as one login: twin is used'
		]);
		expect(sessions()).toEqual([`${folder('twin')} `]);
		// once it has stopped its page shows one login, not two, and a Pause stored in the other folder
		expect(view().pool).toEqual([]);
		expect(view().loginPause).toBeNull();
		const until = new Date(RESETS_AT * 1000).toISOString();
		fileLoginPauses(join(folder('personal'), 'nightjar-pause.json'), {
			kind: 'account',
			...ACME
		}).write(
			{ limit: 'usage', window: 'fiveHour', fill: 100, reset: until, until, at: now.toISOString() },
			now
		);
		expect(view().pool).toEqual([]);
		expect(view().loginPause).toMatchObject({ limit: 'usage', reset: until });
	});

	const PRIVATE = /ann@|Acme|Globex|Initech/;
	// three logins whose stand-in claude keeps its Sessions, and refuses one it cannot find or that started in another folder
	const threeLogins = () => {
		addProfile(m, 'work', GLOBEX);
		addProfile(m, 'personal', ACME);
		addProfile(m, 'third', { email: 'ann@third.example', organization: 'Initech' });
		for (const name of ['work', 'personal', 'third']) {
			mkdirSync(join(folder(name), 'projects', 'p'), { recursive: true });
		}
		pool('work', 'personal', 'third');
	};
	const storedOn = (name: string) => readLoginPause(join(folder(name), 'nightjar-pause.json'), now);
	const logbook = () => {
		const kept = join(m.root, '.factory', 'logbook');
		return readdirSync(kept)
			.map((file) => readFileSync(join(kept, file), 'utf8'))
			.join('\n');
	};

	// each move the Logbook holds: the login left, the login taken and why
	const moves = () =>
		(fileLogbook(m.root).read('1') ?? []).flatMap((e) =>
			e.kind === 'loginMoved' ? [[e.from, e.to, e.why]] : []
		);

	it('names each login by its entry in the Logbook, the ledger and status.json, and shows no email or organization to anyone else', async () => {
		threeLogins();
		// the first login's limit moves the first Session; the pull request, its comments and the Status note follow
		const limit = { FAKE_CLAUDE_LIMIT: String(RESETS_AT), FAKE_CLAUDE_LIMIT_DIR: 'claude-work$' };
		expect(await run(['1'], limit)).toBe(0);
		expect(moves()).toEqual([['work', 'personal', 'usage']]);
		const ran = readEntries(ledgerPath(m.root)).map((e) => e.login);
		expect(new Set(ran)).toEqual(new Set(['personal']));
		const book = logbookLines(readLogbook(m.root, '1'), DEFAULT_SIGNAL_NAMES).join('\n');
		expect(book).toMatch(
			/Moved from the login work to the login personal: the login work is paused on Claude's five-hour usage limit until /
		);
		expect(book).toContain(', login personal');
		// the state of each login, which stays on the person's machine
		expect(view().pool.map((l) => [l.name, l.state])).toEqual([
			['work', 'paused'],
			['personal', 'free'],
			['third', 'free']
		]);
		expect(readStatus(statusPath(m.root))?.pool?.map((l) => l.pause?.limit ?? null)).toEqual([
			'usage',
			null,
			null
		]);

		const posted = JSON.stringify(github.calls);
		expect(posted).toContain('repos/o/r/pulls');
		const kept = join(m.base, 'case.md');
		expect(await run(['diagnose', '1', '--offline', '--out', kept])).toBe(0);
		const caseFile = readFileSync(kept, 'utf8');
		expect(caseFile).toContain('login personal');
		const ledger = readFileSync(ledgerPath(m.root), 'utf8');
		for (const text of [posted, logbook(), book, caseFile, ledger])
			expect(text).not.toMatch(PRIVATE);
	});

	it('goes on at once with a Session a limit cuts off on the next login, by its transcript’s path, in its worktree and its fix round too', async () => {
		threeLogins();
		// red until a second Session of the Ticket has added its line, so one fix round runs
		const check = 'test "$(wc -l < built.txt)" -ge 2';
		m.writeConfig({
			tracker: { type: 'github', repo: 'o/r' },
			codeHost: { type: 'github', repo: 'o/r' },
			check,
			allowedCommands: ['true']
		});
		git(m.root, 'commit', '-q', '-am', 'check');
		git(m.root, 'push', '-q', 'origin', 'main');
		const limit = {
			FAKE_CLAUDE_LIMIT: String(RESETS_AT),
			FAKE_CLAUDE_LIMIT_DIR: 'claude-(work|personal)$'
		};
		// one run, with no wait: neither login's limit pauses it
		expect(await run(['1'], limit)).toBe(0);
		expect(out.join('\n')).not.toMatch(/paused: /);
		expect(out.filter((l) => l.includes('its Session goes on'))).toEqual([
			expect.stringContaining('its Session goes on with the login personal'),
			expect.stringContaining('its Session goes on with the login third')
		]);
		expect(storedOn('work')?.owner).toMatchObject({ email: 'ann@work.example' });
		expect(storedOn('personal')?.owner).toMatchObject({ email: 'ann@x.io' });
		expect(storedOn('third')).toBeNull();
		// no piece of work was given up or tried again
		expect(logbook()).not.toMatch(/thrownAway|sessionResumed/);

		const calls = m.calls('claude').matchAll(/--resume (\S+)[^]*?\[dir=(\S*) token=/g);
		const [cut = ''] = readdirSync(join(folder('work'), 'projects', 'p'));
		const transcript = join(folder('work'), 'projects', 'p', cut);
		expect([...calls].map(([, name, dir]) => [dir, name])).toEqual([
			[folder('personal'), transcript],
			// the cut Session again, then its fix round
			[folder('third'), transcript],
			[folder('third'), transcript]
		]);
		expect(JSON.stringify(github.calls)).not.toMatch(PRIVATE);
	});

	it('pauses only when every login is paused, names each by its entry, and goes on with the kept Session on the login that frees', async () => {
		threeLogins();
		const limit = { FAKE_CLAUDE_LIMIT: String(RESETS_AT) };
		expect(await run(['1'], limit)).toBe(1);
		const words =
			/No login in your Login pool is free: work on Claude's five-hour usage limit until [^;]+; personal on [^;]+; third on [^;]+\. The login work is free first/;
		expect(out.join('\n')).toMatch(words);
		expect(out.join('\n')).toContain('These are the limits of every login in your Login pool.');
		expect(logbook()).toMatch(words);
		expect(logbook()).not.toMatch(PRIVATE);
		expect(JSON.stringify(github.calls)).toMatch(words);
		expect(JSON.stringify(github.calls)).not.toMatch(PRIVATE);
		expect(view().loginPause?.logins?.map((login) => login.name)).toEqual([
			'work',
			'personal',
			'third'
		]);

		// held at its start while they all are, with no Session started
		const before = m.calls('claude').split('--session-id').length;
		out = [];
		expect(await run(['1'])).toBe(1);
		expect(out.join('\n')).toMatch(words);
		expect(m.calls('claude').split('--session-id')).toHaveLength(before);

		rmSync(join(folder('personal'), 'nightjar-pause.json'));
		expect(view().loginPause).toBeNull();
		expect(await run(['1'])).toBe(0);
		expect(logbook()).toContain('sessionResumed');
		expect(m.calls('claude')).toMatch(/--resume [^]*\[dir=\S*\.claude-personal token=\]\n?[^]*$/);
	});

	describe('and a login that fails to authenticate', () => {
		// the logins whose Sessions fail, by a pattern over their config folders
		const expired = (dir: string) => ({ FAKE_CLAUDE_EXPIRED: '1', FAKE_CLAUDE_EXPIRED_DIR: dir });
		const signIn = (name: string) => `CLAUDE_CONFIG_DIR=${folder(name)} claude auth login`;
		// the login each Session ran on, in order
		const ranOn = () =>
			[...m.calls('claude').matchAll(/^-p [^]*?\[dir=\S*\.claude-(\S*) token=/gm)].map(
				([, name]) => name
			);
		// what others read holds no account, and no login's folder
		const expectPrivate = () => {
			for (const text of [JSON.stringify(github.calls), logbook()]) {
				expect(text).not.toMatch(PRIVATE);
				expect(text).not.toMatch(/\.claude-/);
			}
		};

		it('goes on with its Session on the next login, starts none on it again, and says once how to sign it in', async () => {
			threeLogins();
			expect(await run(['1'], expired('claude-work$'))).toBe(0);
			const [first, ...later] = ranOn();
			expect(first).toBe('work');
			expect(later.length).toBeGreaterThan(1);
			expect(new Set(later)).toEqual(new Set(['personal']));
			expect(m.calls('claude')).toContain(`--resume ${join(folder('work'), 'projects', 'p')}`);
			expect(out.filter((l) => l.includes('failed to authenticate'))).toEqual([
				`nightjar: the login work failed to authenticate, so this run skips it from now on. Sign it in again, and the next run you start uses it: ${signIn('work')}`
			]);
			expect(out).toContain(
				'nightjar: the login work is signed out; its Session goes on with the login personal'
			);
			expect(moves()).toEqual([['work', 'personal', 'signedOut']]);
			expect(logbook()).not.toMatch(/thrownAway|sessionResumed/);
			expect(existsSync(join(folder('work'), 'nightjar-pause.json'))).toBe(false);
			expect(readStatus(statusPath(m.root))?.pool?.map((l) => [l.name, l.signedOut])).toEqual([
				['work', true],
				['personal', undefined],
				['third', undefined]
			]);
			expectPrivate();
		});

		it('pauses, its work kept, when a Pause holds the others, and uses it again once started again', async () => {
			threeLogins();
			const others = {
				FAKE_CLAUDE_LIMIT: String(RESETS_AT),
				FAKE_CLAUDE_LIMIT_DIR: 'claude-(personal|third)$'
			};
			expect(await run(['1'], { ...expired('claude-work$'), ...others })).toBe(1);
			expect(out.join('\n')).toMatch(
				/No login in your Login pool is free: personal on [^;]+; third on [^;]+\. The login personal is free first/
			);
			expect(out.join('\n')).not.toContain('is signed in any more');
			expectPrivate();

			// signed in again, it is the free one
			const before = ranOn().length;
			expect(await run(['1'])).toBe(0);
			expect(new Set(ranOn().slice(before))).toEqual(new Set(['work']));
			expect(logbook()).toContain('sessionResumed');
		});

		it.each([['--watch'], ['--once'], ['1']])(
			'ends the run once every login is signed out, the Go back on, and says how to sign each in, with %s',
			async (arg) => {
				threeLogins();
				addProfile(m, 'third', 'signed out');
				expect(await run([arg], expired('.*'))).toBe(1);
				expect(ranOn()).toEqual(['work', 'personal']);
				const words =
					'no login in your Login pool is signed in any more (work, personal, third); sign one in on the machine that runs Nightjar, then start Nightjar again';
				expect(out.join('\n')).toContain(words);
				expect(out.includes(`nightjar: stopped: ${words}`)).toBe(arg === '--watch');
				const last = out.findIndex((l) => l.includes('the login personal failed'));
				expect(out[last]).toContain('no other login in your Login pool is signed in');
				expect(out.slice(last + 1, last + 4)).toEqual(
					['work', 'personal', 'third'].map((name) => `nightjar:   ${name}: ${signIn(name)}`)
				);
				expect(github.labelsOf(1)).toEqual(['nightjar', 'factory-go']);
				// the Status note opens with them
				expect(JSON.stringify(github.calls)).toContain(`**Paused**: N${words.slice(1)}.`);
				expectPrivate();
			}
		);

		it('ends the same way where the run could use no other login of the pool from its start', async () => {
			addProfile(m, 'work', GLOBEX);
			addProfile(m, 'out', 'signed out');
			pool('out', 'work');
			expect(await run(['1'], expired('.*'))).toBe(1);
			expect(out.join('\n')).toContain('is signed in any more (out, work);');
			expect(out).toContain(`nightjar:   out: ${signIn('out')}`);
			expectPrivate();
		});
	});

	it('says a move between two Sessions on the terminal and in the Logbook, with the Usage reserve that made it', async () => {
		threeLogins();
		settings({ profiles: ['work', 'personal', 'third'], usageReserve: 20 });
		await run(['1'], { FAKE_CLAUDE_WARNING: String(RESETS_AT) });
		expect(moves()[0]).toEqual(['work', 'personal', 'reserve']);
		expect(out.join('\n')).toMatch(
			/the login work is paused on your Usage reserve of the five-hour window until .+; the work goes on from the login work to the login personal/
		);
		expect(out.join('\n').replace(out[0] ?? '', '')).not.toMatch(PRIVATE);
	});

	it('offers beside a Pause no login of the pool, one signed in again since the run started too', async () => {
		threeLogins();
		addProfile(m, 'third', 'signed out');
		addProfile(m, 'spare', { email: 'ann@spare.example', organization: '' });
		pool('work', 'third');
		// the run has asked its pool by its first line
		vi.spyOn(console, 'log').mockImplementation((...a: unknown[]) => {
			if (out.length === 0)
				addProfile(m, 'third', { email: 'ann@third.example', organization: '' });
			out.push(a.join(' '));
		});
		expect(await run(['1'], { FAKE_CLAUDE_LIMIT: String(RESETS_AT) })).toBe(1);
		const said = out.join('\n');
		expect(said).toContain('--profile spare');
		expect(said).not.toMatch(/--profile (work|third)/);
		// the page shows the last run's pool, once no run goes, by the person's own list
		expect(view().pool.map((l) => [l.name, l.state])).toEqual([
			['work', 'paused'],
			['third', 'free']
		]);
	});

	it('is in no Logbook, ledger or status.json of a run without one', async () => {
		expect(await run(['1'])).toBe(0);
		expect(logbook()).not.toContain('loginMoved');
		expect(readFileSync(ledgerPath(m.root), 'utf8')).not.toContain('"login"');
		expect(readStatus(statusPath(m.root))).not.toHaveProperty('pool');
		expect(view().pool).toEqual([]);
	});

	describe('and useOverage', () => {
		const mayOverage = { profiles: ['work', 'personal', 'third'], useOverage: true };
		const overage = { FAKE_CLAUDE_OVERAGE: String(RESETS_AT) };
		const spends = () => out.filter((l) => l.includes('spends paid overage'));

		it('spends none while another login is free, as it moves into it and as the next run starts', async () => {
			threeLogins();
			settings(mayOverage);
			expect(await run(['1'], { ...overage, FAKE_CLAUDE_OVERAGE_DIR: 'claude-work$' })).toBe(0);
			expect(out.filter((l) => l.includes('its Session goes on'))).toEqual([
				expect.stringMatching(
					/the login work is paused on paid overage .+ with the login personal$/
				)
			]);
			expect(readStatus(statusPath(m.root))).not.toHaveProperty('spendingOverage');
			const stored = storedOn('work');
			expect(stored?.limit).toBe('overage');
			// the Feature is built, so the next run starts no Session: it leaves the Pause as it starts
			await run(['--once']);
			expect(storedOn('work')).toEqual(stored);
		});

		it('spends it on the first login once a run finds every login held, and pauses there without the setting', async () => {
			threeLogins();
			expect(await run(['1'], overage)).toBe(1);
			expect(['work', 'personal', 'third'].map((name) => storedOn(name)?.limit)).toEqual([
				'overage',
				'overage',
				'overage'
			]);
			expect(readStatus(statusPath(m.root))).not.toHaveProperty('spendingOverage');
			expect(view().loginPause?.logins).toHaveLength(3);

			settings(mayOverage);
			const before = m.calls('claude').length;
			expect(await run(['1'], overage)).toBe(0);
			const ran = m
				.calls('claude')
				.slice(before)
				.matchAll(/^-p [^]*?\[dir=(\S*) token=/gm);
			expect(new Set([...ran].map(([, dir]) => dir))).toEqual(new Set([folder('work')]));
			expect(readStatus(statusPath(m.root))?.spendingOverage).toMatchObject({ loginName: 'work' });
			expect(storedOn('work')?.limit).toBe('overage');
			expect(view().loginPause).toBeNull();
			expect(JSON.stringify(github.calls)).not.toMatch(PRIVATE);
		});

		it('goes from the last login’s limit into overage on the first, in one run', async () => {
			threeLogins();
			settings(mayOverage);
			expect(await run(['1'], overage)).toBe(0);
			expect(out.join('\n')).not.toMatch(/paused: /);
			expect(spends()).toEqual([expect.stringContaining('goes on with the login work, which')]);
		});
	});

	it('is ignored under --profile, which runs the one login it names', async () => {
		addProfile(m, 'work', GLOBEX);
		addProfile(m, 'personal', ACME);
		addProfile(m, 'out', 'signed out');
		pool('out', 'work');
		expect(await run(['1', '--profile', 'personal'], TOKEN)).toBe(0);
		expect(sessions()).toEqual([`${folder('personal')} `]);
		expect(out.join('\n')).not.toMatch(/login out|Login pool/);
	});

	it('is ignored under --use-api-key, which asks no login', async () => {
		pool('out', 'work');
		expect(await run(['1', '--use-api-key'], { ANTHROPIC_API_KEY: 'sk-test' })).toBe(0);
		expect(out[0]).toBe('nightjar: o/r, GitHub: ann, billing ANTHROPIC_API_KEY');
		expect(sessions()).toEqual([' ']);
		expect(m.calls('claude')).not.toContain('auth status');
	});
});

describe('a Pause stored in the config folder', () => {
	const until = new Date(now.getTime() + 3 * 24 * 3600_000).toISOString();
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

	it('is said to be another account’s whole on a terminal too, above the block that cuts a line to its width', async () => {
		store(before);
		const { isTTY } = process.stdout;
		vi.spyOn(process.stdout, 'write').mockImplementation((text) => out.push(String(text)) > 0);
		process.stdout.isTTY = true;
		try {
			expect(await run(['1'])).toBe(0);
		} finally {
			process.stdout.isTTY = isTTY;
		}
		expect(passed()).toHaveLength(1);
		expect(passed()[0]).toContain("another Claude account's, ann@old.example (Initech)");
		// the block starts by hiding the cursor
		const block = out.findIndex((text) => text.includes('\x1b[?25l'));
		expect(block).toBeGreaterThan(out.indexOf(passed()[0] ?? ''));
	});

	it('of another account gives way to a limit the run reaches itself, though it ends later', async () => {
		store(before);
		expect(await run(['1'], { FAKE_CLAUDE_LIMIT: String(RESETS_AT) })).toBe(1);
		expect(readLoginPause(file(), now)).toMatchObject({
			owner: { kind: 'account', email: 'ann@x.io', organization: 'Acme' },
			until: new Date(RESETS_AT * 1000).toISOString()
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
		const env = { CLAUDE_CODE_OAUTH_TOKEN: token, FAKE_CLAUDE_LIMIT: String(RESETS_AT) };
		expect(await run(['1'], env)).toBe(1);
		expect(readLoginPause(file(), now)?.owner?.kind).toBe('token');
		expect(readFileSync(file(), 'utf8')).not.toContain(token);
	});
});

describe('a run that pauses on the usage limit', () => {
	const HOME = { email: 'ann@home.example', organization: 'Initech' };
	const limit = { FAKE_CLAUDE_LIMIT: String(RESETS_AT) };
	const after = () => out.slice(out.findIndex((l) => l.includes("'s limit")));

	it('says whose limit it is and the command for each profile on another account', async () => {
		addProfile(m, 'default', { email: 'ann@x.io', organization: 'Acme' });
		addProfile(m, 'personal', HOME);
		expect(await run(['1'], limit)).toBe(1);
		expect(after().slice(0, 2)).toEqual([
			"nightjar: This is ann@x.io's limit (Acme). To go on now, start it on another account:",
			'nightjar:   nightjar 1 --profile personal (ann@home.example)'
		]);
		expect(out.join('\n')).not.toContain('--profile default');
	});

	it('says so again when the stored Pause holds the next run, with --once too', async () => {
		addProfile(m, 'personal', HOME);
		expect(await run(['1'], limit)).toBe(1);
		for (const [argv, command] of [
			[['1'], 'nightjar 1'],
			[['--once'], 'nightjar --once']
		] as const) {
			out = [];
			expect(await run([...argv])).toBe(1);
			expect(out.join('\n')).toContain("paused: Claude's five-hour usage limit was reached");
			expect(after()[1]).toBe(`nightjar:   ${command} --profile personal (ann@home.example)`);
		}
	});

	it.each([['1'], ['--once']])(
		"says it is a saved token's when a token's Pause on the Usage reserve refuses the build a Session, with %s",
		async (arg) => {
			// stored once the build is under way, as by another run in the same config folder: by the setup command, after the run looked and before the first Session
			const reset = new Date(RESETS_AT * 1000).toISOString();
			const pause = JSON.stringify({
				owner: { kind: 'token', fingerprint: '0123456789ab' },
				limit: 'reserve',
				window: 'fiveHour',
				fill: 85,
				reserve: 20,
				reset,
				until: reset,
				at: now.toISOString()
			});
			const login = join(m.env.HOME ?? '', '.claude');
			mkdirSync(login, { recursive: true });
			const file = join(login, 'nightjar-pause.json');
			writeFileSync(join(m.base, 'pause.json'), pause);
			m.writeConfig({
				tracker: { type: 'github', repo: 'o/r' },
				codeHost: { type: 'github', repo: 'o/r' },
				check: 'true',
				setup: `cp '${join(m.base, 'pause.json')}' '${file}'`,
				allowedCommands: ['true']
			});
			git(m.root, 'commit', '-q', '-am', 'setup');
			git(m.root, 'push', '-q', 'origin', 'main');
			expect(await run([arg])).toBe(1);
			expect(out.join('\n')).toContain("This is a saved token's limit");
			expect(out.join('\n')).not.toContain("ann@x.io's limit");
			expect(readFileSync(file, 'utf8')).toBe(pause);
		}
	);

	it('says how to sign another account in when there is none', async () => {
		expect(await run(['1'], limit)).toBe(1);
		expect(after()[0]).toContain('No other account is signed in on this machine.');
		expect(after()[1]).toBe('nightjar:   CLAUDE_CONFIG_DIR=~/.claude-NAME claude auth login');
	});
});

// what a person may paste into an issue, or what others read there
describe('the Claude account’s email and organization', () => {
	const PRIVATE = /ann@x\.io|Acme|ann@home\.example|Initech|--profile personal/;
	beforeEach(() => {
		addProfile(m, 'personal', { email: 'ann@home.example', organization: 'Initech' });
	});

	it.each([
		['a build that opened its draft', {}, 0],
		['a build a Pause on the usage limit cut off', { FAKE_CLAUDE_LIMIT: String(RESETS_AT) }, 1]
	])(
		'reach no Status note, pull request, commit, Logbook or Case file after %s',
		async (_name, extra, code) => {
			expect(await run(['1'], extra)).toBe(code);
			// the run knew them, and said them on this machine
			expect(out[0]).toMatch(PRIVATE);
			expect(out.join('\n').includes('--profile personal')).toBe(code === 1);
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
