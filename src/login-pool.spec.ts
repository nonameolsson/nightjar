// The Login pool: which of its logins are signed in, which are one account, which the Sessions use and what is said of each, over the machine's stand-in claude.
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { defined } from './fakes/defined.js';
import { addProfile, machine, type Machine } from './fakes/machine.js';
import {
	askPool,
	firstSignedIn,
	noneSignedInWords,
	poolLoginWords,
	poolEntries,
	poolWarnings,
	sameLoginWords,
	signedOutLines
} from './login-pool.js';

const ACME = { email: 'ann@x.io', organization: 'Acme' };
const GLOBEX = { email: 'ann@work.example', organization: 'Globex' };

let m: Machine;
let home: string;
beforeEach(() => {
	m = machine();
	home = m.env.HOME ?? '';
});
afterEach(() => m.remove());

const ask = (names: readonly string[], extra: Record<string, string> = {}, waitMs?: number) =>
	askPool(names, { ...m.env, ...extra }, m.root, waitMs);

describe('the logins of the pool', () => {
	it('are asked in the order given, each in its own folder and without the token or folder of the terminal', async () => {
		addProfile(m, 'work', GLOBEX);
		addProfile(m, 'default', ACME);
		const pool = await ask(['work', 'default'], {
			CLAUDE_CODE_OAUTH_TOKEN: 'tok',
			CLAUDE_CONFIG_DIR: '/elsewhere'
		});
		expect(pool).toMatchObject([
			{ name: 'work', folder: join(home, '.claude-work'), account: { kind: 'known', ...GLOBEX } },
			{ name: 'default', folder: join(home, '.claude'), account: { kind: 'known', ...ACME } }
		]);
		expect(pool.map(({ env }) => [env.CLAUDE_CONFIG_DIR, env.CLAUDE_CODE_OAUTH_TOKEN])).toEqual([
			[join(home, '.claude-work'), undefined],
			[undefined, undefined]
		]);
		expect(firstSignedIn(pool)?.name).toBe('work');
	});

	it('take a path, as profile does, and one written twice once', async () => {
		addProfile(m, 'work', GLOBEX);
		const pool = await ask(['~/.claude-work', '~/.claude-work']);
		expect(pool.map((l) => [l.name, l.folder])).toEqual([
			['~/.claude-work', join(home, '.claude-work')]
		]);
		expect(sameLoginWords(pool)).toEqual([]);
	});

	it('are passed over when signed out, failing or hanging', async () => {
		addProfile(m, 'out', 'signed out');
		addProfile(m, 'broken', 'fails');
		addProfile(m, 'hung', 'hangs');
		const pool = await ask(['hung'], {}, 200);
		expect(firstSignedIn(pool)).toBeUndefined();
		addProfile(m, 'work', GLOBEX);
		expect(firstSignedIn(await ask(['out', 'broken', 'work']))?.name).toBe('work');
	});
});

describe('two logins on one account', () => {
	it('are one login, the first, in any case of the email', async () => {
		addProfile(m, 'work', ACME);
		addProfile(m, 'other', GLOBEX);
		addProfile(m, 'twin', { ...ACME, email: 'Ann@X.io' });
		const pool = await ask(['work', 'other', 'twin']);
		expect(pool.map((l) => l.sameAs)).toEqual([null, null, 'work']);
		expect(sameLoginWords(pool)).toEqual([
			'work and twin in your Login pool are signed in to one Claude account, ann@x.io (Acme), so they count as one login: work is used'
		]);
	});

	it('are two where the same email is in two organizations', async () => {
		addProfile(m, 'work', ACME);
		addProfile(m, 'personal', { ...ACME, organization: 'Initech' });
		const pool = await ask(['work', 'personal']);
		expect(pool.map((l) => l.sameAs)).toEqual([null, null]);
		expect(poolWarnings(pool, m.env)).toEqual([]);
	});

	it('are two where claude names no account', async () => {
		addProfile(m, 'old', { email: '', organization: '' });
		addProfile(m, 'older', { email: '', organization: '' });
		const pool = await ask(['old', 'older']);
		expect(pool.map((l) => [l.account.kind, l.signedOut, l.sameAs])).toEqual([
			['unknown', null, null],
			['unknown', null, null]
		]);
	});
});

describe('the words on a login', () => {
	it('are its account and folder, or how to sign it in', async () => {
		const work = addProfile(m, 'work', GLOBEX);
		const out = addProfile(m, 'out', 'signed out');
		const pool = await ask(['work', 'out']);
		expect(pool.map((l) => poolLoginWords(l, m.env))).toEqual([
			`ann@work.example (Globex), config ${work}`,
			`not signed in, config ${out}, so a run passes over it. To sign it in: CLAUDE_CONFIG_DIR=${out} claude auth login`
		]);
		expect(poolWarnings(pool, m.env)).toEqual([
			`login out: not signed in, config ${out}, so a run passes over it. To sign it in: CLAUDE_CONFIG_DIR=${out} claude auth login`
		]);
	});

	it('sign default in with no CLAUDE_CONFIG_DIR, taking away one the terminal sets', async () => {
		addProfile(m, 'default', 'signed out');
		const login = defined((await ask(['default']))[0]);
		expect(poolLoginWords(login, m.env)).toMatch(/To sign it in: claude auth login$/);
		expect(poolLoginWords(login, { ...m.env, CLAUDE_CONFIG_DIR: '/elsewhere' })).toMatch(
			/To sign it in: env -u CLAUDE_CONFIG_DIR claude auth login$/
		);
	});

	it('say how to sign in one that fails as a run goes, and each once none is left, two on one account once', async () => {
		const work = addProfile(m, 'work', GLOBEX);
		addProfile(m, 'twin', GLOBEX);
		addProfile(m, 'default', 'signed out');
		const pool = await ask(['work', 'twin', 'default']);
		expect(poolEntries(pool).map((login) => login.name)).toEqual(['work', 'default']);
		expect(signedOutLines(pool, 'work', true, m.env)).toEqual([
			`the login work failed to authenticate, so this run skips it from now on. Sign it in again, and the next run you start uses it: CLAUDE_CONFIG_DIR=${work} claude auth login`
		]);
		expect(signedOutLines(pool, 'work', false, m.env)).toEqual([
			'the login work failed to authenticate, and no other login in your Login pool is signed in. Sign one in, then start Nightjar again:',
			`  work: CLAUDE_CONFIG_DIR=${work} claude auth login`,
			'  default: claude auth login'
		]);
	});

	it('name each login and its command when none is signed in', async () => {
		const out = addProfile(m, 'out', 'signed out');
		addProfile(m, 'default', 'fails');
		const words = noneSignedInWords(await ask(['out', 'default']), m.env).split('\n');
		expect(words[0]).toContain(
			'no login of your Login pool (profiles in config.json) is signed in'
		);
		expect(words[1]).toBe(`out: not signed in; CLAUDE_CONFIG_DIR=${out} claude auth login`);
		expect(words[2]).toMatch(
			/^default: its claude did not say .*cannot read the config.*; claude auth login$/
		);
	});
});
