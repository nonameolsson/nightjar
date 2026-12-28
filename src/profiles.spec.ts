// The profiles found in a home folder and what is said of them, over the machine's stand-in claude.
import { mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { addProfile, machine, type Machine } from './fakes/machine.js';
import type { LoginPause, PauseOwner } from './login-pause.js';
import {
	besideTokenWords,
	ownSharedWarning,
	pauseTeller,
	sharedWarnings,
	signedInProfiles,
	type Profile
} from './profiles.js';
import type { ClaudeAccount, PauseAccount } from './status-shape.js';

const ACME = { email: 'ann@x.io', organization: 'Acme' };
const GLOBEX = { email: 'ann@work.example', organization: 'Globex' };

let m: Machine;
let home: string;
beforeEach(() => {
	m = machine();
	home = m.env.HOME ?? '';
});
afterEach(() => m.remove());

const found = () => signedInProfiles(m.env, m.root);
const names = (profiles: readonly Profile[]) => profiles.map((p) => p.name);

describe('the signed-in profiles', () => {
	it('are ~/.claude as default, then each ~/.claude-NAME, with the account of each', async () => {
		addProfile(m, 'work', GLOBEX);
		addProfile(m, 'default', ACME);
		expect(await found()).toEqual([
			{ name: 'default', folder: join(home, '.claude'), account: { kind: 'known', ...ACME } },
			{ name: 'work', folder: join(home, '.claude-work'), account: { kind: 'known', ...GLOBEX } }
		]);
	});

	it('are none in a home that holds no profile, or is not there', async () => {
		expect(await found()).toEqual([]);
		mkdirSync(home, { recursive: true });
		expect(await found()).toEqual([]);
	});

	it('leave out a folder with no .claude.json, which is not asked and gets nothing written into it', async () => {
		for (const folder of ['.claude', '.claude-old'])
			mkdirSync(join(home, folder), { recursive: true });
		writeFileSync(join(home, '.claude-notes'), 'a file');
		expect(await found()).toEqual([]);
		expect(m.calls('claude')).toBe('');
		expect(readdirSync(join(home, '.claude-old'))).toEqual([]);
		expect(readdirSync(join(home, '.claude'))).toEqual([]);
	});

	it('are asked without the token or the config folder of the terminal, as --profile runs them', async () => {
		addProfile(m, 'default', ACME);
		addProfile(m, 'work', GLOBEX);
		const env = { ...m.env, CLAUDE_CODE_OAUTH_TOKEN: 'tok', CLAUDE_CONFIG_DIR: '/elsewhere' };
		expect(names(await signedInProfiles(env, m.root))).toEqual(['default', 'work']);
		expect(m.calls('claude').trim().split('\n').sort()).toEqual([
			`auth status --json [dir= token=]`,
			`auth status --json [dir=${home}/.claude-work token=]`
		]);
	});

	it('leave out one that is signed out and one whose claude fails', async () => {
		addProfile(m, 'broken', 'fails');
		addProfile(m, 'out', 'signed out');
		addProfile(m, 'work', GLOBEX);
		expect(names(await found())).toEqual(['work']);
	});

	it('leave out one whose claude never answers', async () => {
		addProfile(m, 'hung', 'hangs');
		expect(await signedInProfiles(m.env, m.root, 200)).toEqual([]);
	});

	it('name a folder called .claude-default by its path, as --profile default is ~/.claude', async () => {
		const folder = addProfile(m, 'odd', GLOBEX);
		mkdirSync(join(home, '.claude-default'));
		writeFileSync(join(home, '.claude-default', '.claude.json'), '{}');
		expect((await found()).map((p) => [p.name, p.folder])).toEqual([
			['~/.claude-default', join(home, '.claude-default')],
			['odd', folder]
		]);
	});

	it('name a folder called .claude---x by its path, as --profile refuses a value that starts with --', async () => {
		addProfile(m, '--x', GLOBEX);
		expect(names(await found())).toEqual(['~/.claude---x']);
	});
});

const profile = (name: string, account: Profile['account']): Profile => ({
	name,
	folder: `/home/ann/.claude${name === 'default' ? '' : `-${name}`}`,
	account
});
const known = (email: string, organization: string | null) =>
	({ kind: 'known', email, organization }) as const;

describe('the warning on profiles that share an account', () => {
	it('names both, says they share one limit and gives the command that signs one in again', () => {
		expect(
			sharedWarnings([
				profile('personal', known('ann@x.io', 'Acme')),
				profile('work', known('Ann@X.io', 'Acme'))
			])
		).toEqual([
			'the profiles personal and work are signed in to one Claude account, Ann@X.io (Acme), so they share one limit. To give work another account, sign it in again: CLAUDE_CONFIG_DIR=/home/ann/.claude-work claude auth login'
		]);
	});

	it('is one per account, naming every profile on it', () => {
		const warnings = sharedWarnings([
			profile('default', known('ann@x.io', 'Acme')),
			profile('a', known('ann@work.example', 'Globex')),
			profile('b', known('ann@x.io', 'Acme')),
			profile('c', known('ann@x.io', 'Acme')),
			profile('d', known('ann@work.example', 'Globex'))
		]);
		expect(warnings).toHaveLength(2);
		expect(warnings[0]).toContain('the profiles default, b and c are signed in');
		expect(warnings[1]).toContain('the profiles a and d are signed in');
	});

	it('is left to the Login pool where all of them are in it, and given where one is not', () => {
		const profiles = [
			profile('a', known('ann@x.io', 'Acme')),
			profile('b', known('ann@x.io', 'Acme'))
		];
		const pooled = profiles.map((p) => p.folder);
		expect(sharedWarnings(profiles, new Set(pooled))).toEqual([]);
		expect(sharedWarnings(profiles, new Set(pooled.slice(1)))).toHaveLength(1);
	});

	it('is not given for one email in two organizations, or for accounts that are not known', () => {
		expect(
			sharedWarnings([
				profile('default', known('ann@x.io', 'Acme')),
				profile('work', known('ann@x.io', 'Globex')),
				profile('old', { kind: 'unknown' }),
				profile('older', { kind: 'unknown' })
			])
		).toEqual([]);
	});
});

describe('the warning a run gives', () => {
	const on = (name: string, extra: Record<string, string> = {}) =>
		ownSharedWarning(
			{ ...m.env, CLAUDE_CONFIG_DIR: join(home, `.claude-${name}`), ...extra },
			{ kind: 'known', ...ACME },
			m.root
		);

	it('is for its own profile alone', async () => {
		addProfile(m, 'personal', ACME);
		addProfile(m, 'work', ACME);
		addProfile(m, 'other', GLOBEX);
		expect(await on('personal')).toContain('the profiles personal and work are signed in');
		expect(await on('other')).toBeNull();
	});

	it('is none, and no profile is asked, on a token, on the API key or in a folder that is no profile', async () => {
		addProfile(m, 'personal', ACME);
		addProfile(m, 'work', ACME);
		expect(await on('work', { CLAUDE_CODE_OAUTH_TOKEN: 'tok' })).toBeNull();
		expect(await ownSharedWarning(m.env, null, m.root)).toBeNull();
		expect(await on('gone')).toBeNull();
		expect(m.calls('claude')).toBe('');
	});
});

describe('what a run finds and says as a Pause begins', () => {
	const now = new Date('2026-11-10T09:00:00.000Z');
	const until = '2026-11-12T09:00:00.000Z';
	const pause = (owner?: PauseOwner): LoginPause => ({
		...(owner === undefined ? {} : { owner }),
		limit: 'usage',
		window: 'weekly',
		fill: 100,
		reset: until,
		until,
		at: now.toISOString()
	});
	const owner = (account: typeof ACME): PauseOwner => ({ kind: 'account', ...account });
	const HOME = { email: 'ann@home.example', organization: 'Home' };
	let recorded: PauseAccount[];
	beforeEach(() => {
		recorded = [];
	});
	const tell = (
		account: ClaudeAccount | null,
		held: LoginPause | null,
		extra: Record<string, string> = {}
	) =>
		pauseTeller({
			env: { ...m.env, ...extra },
			cwd: m.root,
			account,
			now: () => now,
			how: { command: 'nightjar --watch', stopFirst: true },
			record: (whose) => recorded.push(whose)
		})(held);
	const offered = () => recorded.at(-1)?.profiles?.map((p) => [p.name, p.pausedUntil]);

	it('offers each profile on another account, none on the paused one, and says which has a Pause of its own', async () => {
		addProfile(m, 'default', ACME);
		addProfile(m, 'twin', { ...ACME, email: 'Ann@X.io' });
		addProfile(m, 'personal', HOME);
		const work = addProfile(m, 'work', GLOBEX);
		writeFileSync(join(work, 'nightjar-pause.json'), JSON.stringify(pause(owner(GLOBEX))));
		const lines = await tell({ kind: 'known', ...ACME }, null);
		expect(offered()).toEqual([
			['personal', null],
			['work', until]
		]);
		expect(lines[0]).toContain("This is ann@x.io's limit (Acme).");
		expect(lines[1]).toBe('  nightjar --watch --profile personal (ann@home.example)');
		expect(lines[2]).toContain('--profile work (ann@work.example, its own Pause ends ');
		expect(lines).toHaveLength(3);
		// whose limit it is was recorded before any claude was asked
		expect(recorded[0]).toEqual({ account: { kind: 'known', ...ACME } });
	});

	it('offers no login of the Login pool, on a Pause that is the whole pool’s', async () => {
		const work = addProfile(m, 'work', GLOBEX);
		const other = addProfile(m, 'other', ACME);
		addProfile(m, 'personal', HOME);
		const lines = await pauseTeller({
			env: m.env,
			cwd: m.root,
			account: { kind: 'known', ...ACME },
			pool: [
				{ folder: other, account: { kind: 'known', ...ACME } },
				{ folder: work, account: { kind: 'known', ...GLOBEX } }
			],
			now: () => now,
			how: { command: 'nightjar --watch', stopFirst: true },
			record: (whose) => recorded.push(whose)
		})({
			...pause(owner(GLOBEX)),
			logins: ['other', 'work'].map((name) => ({ name, limit: 'usage', window: 'weekly', until }))
		});
		expect(offered()).toEqual([['personal', null]]);
		expect(recorded.at(-1)?.pool).toBe(true);
		expect(lines[0]).toMatch(
			/^These are the limits of every login in your Login pool\. To go on now/
		);
	});

	it('takes a Pause another account left in a profile’s folder for none of its own', async () => {
		const work = addProfile(m, 'work', GLOBEX);
		writeFileSync(join(work, 'nightjar-pause.json'), JSON.stringify(pause(owner(HOME))));
		await tell({ kind: 'known', ...ACME }, null);
		expect(offered()).toEqual([['work', null]]);
		// one that names nobody holds every run on the folder
		writeFileSync(join(work, 'nightjar-pause.json'), JSON.stringify(pause()));
		await tell({ kind: 'known', ...ACME }, null);
		expect(offered()).toEqual([['work', until]]);
	});

	it('offers every signed-in profile on a saved token', async () => {
		addProfile(m, 'default', ACME);
		addProfile(m, 'work', GLOBEX);
		const lines = await tell({ kind: 'token' }, null, { CLAUDE_CODE_OAUTH_TOKEN: 'tok' });
		expect(offered()).toEqual([
			['default', null],
			['work', null]
		]);
		expect(lines[0]).toContain("This is a saved token's limit");
		expect(lines.join('\n')).not.toContain('tok ');
	});

	it('names the owner of the stored Pause that holds the run, not the run’s own account, and offers neither', async () => {
		addProfile(m, 'default', ACME);
		addProfile(m, 'work', GLOBEX);
		const held = pause({ kind: 'token', fingerprint: 'abc' });
		const lines = await tell({ kind: 'known', ...ACME }, held);
		expect(lines[0]).toContain("This is a saved token's limit");
		expect(offered()).toEqual([['work', null]]);
	});

	it('says no other account is signed in, not that none is, where only the run’s own is and the Pause names nobody', async () => {
		addProfile(m, 'default', ACME);
		const lines = await tell({ kind: 'known', ...ACME }, pause());
		expect(offered()).toEqual([]);
		expect(lines[0]).toContain('Which Claude account this limit is on is not known.');
		expect(lines[0]).toContain('No other account is signed in on this machine.');
	});

	it('asks no profile on the API key, which is on no account to change', async () => {
		addProfile(m, 'work', GLOBEX);
		expect(await tell(null, null)).toEqual([]);
		expect(await tell(null, pause(owner(ACME)))).toEqual(["This is ann@x.io's limit (Acme)."]);
		expect(m.calls('claude')).toBe('');
	});
});

describe('the words beside a saved token', () => {
	const env = { HOME: '/home/ann', CLAUDE_CODE_OAUTH_TOKEN: 'tok' };
	const profiles = [
		profile('default', known('ann@x.io', 'Acme')),
		profile('work', known('ann@work.example', 'Globex'))
	];

	it('name the account of the folder itself and the --profile that uses it', () => {
		expect(besideTokenWords(env, profiles)).toBe(
			'used in place of the login of /home/ann/.claude, which is ann@x.io (Acme); --profile default uses that account'
		);
		expect(
			besideTokenWords({ ...env, CLAUDE_CONFIG_DIR: '/home/ann/.claude-work' }, profiles)
		).toContain('ann@work.example (Globex); --profile work uses');
	});

	it('are none with no token, or where the folder is no signed-in profile', () => {
		expect(besideTokenWords({ HOME: '/home/ann' }, profiles)).toBeNull();
		expect(besideTokenWords({ ...env, CLAUDE_CONFIG_DIR: '/elsewhere' }, profiles)).toBeNull();
	});
});
