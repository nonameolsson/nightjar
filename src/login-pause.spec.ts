// A Claude login's stored Pause: where it lives, who reads it, and when it is forgotten (docs/adr/0019).
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { tokenFingerprint } from './account.js';
import { pauseWords } from './limit.js';
import {
	fileLoginPauses,
	loginPauseData,
	loginPauseOf,
	loginPausePath,
	ownerAccount,
	passedPauseWords,
	pausedLogins,
	pauseHeld,
	pauseOwner,
	pickLogin,
	poolPause,
	poolPauses,
	readLoginPause,
	poolStates,
	readPausedLogins,
	readerPausePaths,
	reservePauseOf,
	sharedLoginPauses,
	type LoginPause
} from './login-pause.js';

const folders: string[] = [];
afterEach(() => {
	for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true });
});
const folder = () => {
	const made = mkdtempSync(join(tmpdir(), 'nightjar-login-pause-'));
	folders.push(made);
	return made;
};

const now = new Date('2026-11-30T11:55:00.000Z');
const later = (minutes: number) => new Date(now.getTime() + minutes * 60_000);
const pause = (minutes: number): LoginPause => ({
	limit: 'usage',
	window: 'fiveHour',
	fill: 100,
	reset: later(minutes).toISOString(),
	until: later(minutes).toISOString(),
	at: now.toISOString()
});

describe('where a login keeps its Pause', () => {
	it("is in the login's own config folder, the one `CLAUDE_CONFIG_DIR` names", () => {
		expect(loginPausePath({ CLAUDE_CONFIG_DIR: '/srv/claude', HOME: '/home/ann' })).toBe(
			'/srv/claude/nightjar-pause.json'
		);
	});

	it('is ~/.claude with no `CLAUDE_CONFIG_DIR`, under the HOME it is given', () => {
		expect(loginPausePath({ HOME: '/home/ann' })).toBe('/home/ann/.claude/nightjar-pause.json');
	});

	it('is the profile’s folder when a profile picks the login, as the Sessions are given it', () => {
		const env = { CLAUDE_CONFIG_DIR: '/srv/claude', HOME: '/home/ann' };
		expect(loginPausePath(env, 'work')).toBe('/home/ann/.claude-work/nightjar-pause.json');
		expect(loginPausePath(env, 'default')).toBe('/home/ann/.claude/nightjar-pause.json');
	});

	it("is the person's own `profile` for a reader, who has no `--profile` to go by", () => {
		const config = folder();
		const env = { XDG_CONFIG_HOME: config, CLAUDE_CONFIG_DIR: '/srv/claude', HOME: '/home/ann' };
		// no config.json: the terminal's login
		expect(readerPausePaths(env)).toEqual(['/srv/claude/nightjar-pause.json']);
		mkdirSync(join(config, 'nightjar'));
		writeFileSync(join(config, 'nightjar', 'config.json'), '{ "profile": "work" }');
		expect(readerPausePaths(env)).toEqual(['/home/ann/.claude-work/nightjar-pause.json']);
		// or each login of their Login pool
		writeFileSync(join(config, 'nightjar', 'config.json'), '{ "profiles": ["home", "work"] }');
		expect(readerPausePaths(env)).toEqual([
			'/home/ann/.claude-home/nightjar-pause.json',
			'/home/ann/.claude-work/nightjar-pause.json'
		]);
		// a config.json that does not read leaves the terminal's login, never a fault
		writeFileSync(join(config, 'nightjar', 'config.json'), '{ "profile": ');
		expect(readerPausePaths(env)).toEqual(['/srv/claude/nightjar-pause.json']);
	});
});

describe('the Pauses of a Login pool', () => {
	const store = () => fileLoginPauses(join(folder(), 'nightjar-pause.json'));

	it('hold nobody while one login is free, then until the first of them ends, each named beside it', () => {
		const [work, home] = [store(), store()];
		const pool = poolPauses([
			{ name: 'work', pauses: work },
			{ name: 'default', pauses: home }
		]);
		work.write({ ...pause(300), window: 'weekly' }, now);
		expect(pool.read(now)).toBeNull();
		home.write({ ...pause(60), limit: 'reserve', reserve: 20, reset: null }, now);
		expect(pool.read(now)).toEqual({
			...pause(60),
			limit: 'reserve',
			reserve: 20,
			logins: [
				{ name: 'work', limit: 'usage', window: 'weekly', until: later(300).toISOString() },
				{ name: 'default', limit: 'reserve', window: 'fiveHour', until: later(60).toISOString() }
			]
		});
		// the login that is free holds the pool no longer, and the other keeps its own
		expect(pool.read(later(61))).toBeNull();
		pool.forget(later(61));
		expect(work.read(later(61))).toEqual({ ...pause(300), window: 'weekly' });
	});

	it('are never stored for the pool, and lift only the Pauses on that limit', () => {
		const [work, home] = [store(), store()];
		const pool = poolPauses([
			{ name: 'work', pauses: work },
			{ name: 'default', pauses: home }
		]);
		pool.write(pause(30), now);
		expect([work.read(now), home.read(now)]).toEqual([null, null]);
		work.write(pause(300), now);
		home.write({ ...pause(60), limit: 'reserve' }, now);
		pool.lift(now, 'reserve');
		expect([work.read(now), home.read(now)]).toEqual([pause(300), null]);
	});

	it('hold nobody under useOverage while a login can spend paid overage, whose own Pause stays', () => {
		const [work, home] = [store(), store()];
		const settings = { useOverage: false };
		const pool = poolPauses(
			[
				{ name: 'work', pauses: work },
				{ name: 'default', pauses: home }
			],
			() => settings.useOverage
		);
		work.write(pause(300), now);
		home.write({ ...pause(60), limit: 'overage' }, now);
		expect(pool.read(now)?.logins).toHaveLength(2);
		settings.useOverage = true;
		expect(pool.read(now)).toBeNull();
		expect(home.read(now)?.limit).toBe('overage');
		home.write({ ...pause(60), limit: 'overage', overageUsedUp: true }, now);
		expect(pool.read(now)?.until).toBe(later(60).toISOString());
	});

	it('pick the first free login, then under useOverage the first that can spend paid overage, never one on another limit', () => {
		const on = (limit: LoginPause['limit'], overageUsedUp = false) => ({
			pause: { ...pause(60), limit, ...(overageUsedUp ? { overageUsedUp } : {}) }
		});
		const free = { pause: null };
		expect(pickLogin([on('overage'), free], true)).toEqual({ index: 1, spends: false });
		const held = [on('usage'), on('reserve'), on('overage', true), on('overage'), on('overage')];
		expect(pickLogin(held, true)).toEqual({ index: 3, spends: true });
		expect(pickLogin(held, false)).toBeNull();
		expect(pickLogin(held.slice(0, 3), true)).toBeNull();
	});

	it('pass over a login the run found signed out, which neither holds the pool nor frees it, and hold nobody once all are', () => {
		const [work, home] = [store(), store()];
		const out = new Set(['work']);
		const useOverage = { on: false };
		const pool = poolPauses(
			[
				{ name: 'work', pauses: work },
				{ name: 'default', pauses: home }
			],
			() => useOverage.on,
			(name) => out.has(name)
		);
		expect(pool.read(now)).toBeNull();
		home.write({ ...pause(60), limit: 'overage' }, now);
		// the one login left is named, as the pool holds more than it
		expect(pool.read(now)?.logins?.map((login) => login.name)).toEqual(['default']);
		work.write(pause(30), now);
		expect(pool.read(now)?.until).toBe(later(60).toISOString());
		useOverage.on = true;
		expect(pool.read(now)).toBeNull();
		useOverage.on = false;
		out.add('default');
		expect(pool.read(now)).toBeNull();
		const signedOut = { pause: null, signedOut: true };
		expect(pickLogin([signedOut, { pause: null }], false)).toEqual({ index: 1, spends: false });
		expect(pickLogin([signedOut, signedOut], true)).toBeNull();
	});

	it('of one login are that login’s own, with no list', () => {
		expect(poolPause([{ name: 'work', pause: pause(30) }])).toEqual(pause(30));
		expect(poolPause([])).toBeNull();
	});

	it('hold a login that two folders are signed in to by either folder’s, the longer first', () => {
		const [first, second] = [store(), store()];
		const login = sharedLoginPauses([first, second]);
		second.write(pause(60), now);
		expect(login.read(now)).toEqual(pause(60));
		login.write(pause(30), now);
		expect(first.read(now)).toEqual(pause(30));
		expect(second.read(now)).toEqual(pause(60));
		expect(login.read(now)).toEqual(pause(60));
	});
});

describe('the logins a reader looks at', () => {
	const ann = { kind: 'known', email: 'ann@example.com', organization: null } as const;
	const bo = { kind: 'known', email: 'bo@example.com', organization: null } as const;
	const setUp = () => {
		const home = folder();
		const env = { XDG_CONFIG_HOME: home, HOME: home };
		mkdirSync(join(home, 'nightjar'));
		writeFileSync(
			join(home, 'nightjar', 'config.json'),
			'{ "profiles": ["work", "again", "home"] }'
		);
		const path = (name: string) => loginPausePath(env, name);
		const pool = [
			{ name: 'work', paths: [path('work'), path('again')], account: ann },
			{ name: 'home', paths: [path('home')], account: bo }
		];
		return { env, path, pool };
	};
	const started = { startedWith: { profiles: ['work', 'again', 'home'] } };

	it('are the pool of the run that goes, and of the last run on the same pool, where two folders are one account', () => {
		const { env, path, pool } = setUp();
		fileLoginPauses(path('again'), pauseOwner(ann, null)).write(pause(60), now);
		fileLoginPauses(path('home'), pauseOwner(bo, null)).write(pause(90), now);
		for (const going of [true, false]) {
			const held = readPausedLogins(pausedLogins({ pool, ...started }, going, env), now);
			expect(held?.logins?.map((login) => login.name)).toEqual(['work', 'home']);
			expect(held?.until).toBe(later(60).toISOString());
		}
		// a run on one login is held by that login's alone
		const login = path('work');
		expect(readPausedLogins(pausedLogins({ login }, true, env), now)).toBeNull();
	});

	it('leave out one the run that goes found signed out, and none once it has ended, as another run may use it', () => {
		const { env, path, pool } = setUp();
		fileLoginPauses(path('home'), pauseOwner(bo, null)).write(pause(90), now);
		const skips = pool.map((l) => (l.name === 'work' ? { ...l, signedOut: true } : l));
		const held = (going: boolean) =>
			readPausedLogins(pausedLogins({ pool: skips, ...started }, going, env), now);
		expect(held(true)?.logins?.map((login) => login.name)).toEqual(['home']);
		expect(held(false)).toBeNull();
	});

	it('hold no Pause while one may spend paid overage, by the run’s useOverage while it goes and else the person’s', () => {
		const { env, path, pool } = setUp();
		const over = { ...pause(60), limit: 'overage' } as const;
		fileLoginPauses(path('work'), pauseOwner(ann, null)).write(over, now);
		fileLoginPauses(path('home'), pauseOwner(bo, null)).write(pause(90), now);
		const status = { pool, ...started };
		expect(pauseHeld({ ...status, useOverage: true }, true, env, now)).toBeNull();
		expect(pauseHeld(status, true, env, now)?.logins).toHaveLength(2);
		expect(pauseHeld({ ...status, useOverage: true }, false, env, now)?.logins).toHaveLength(2);
		writeFileSync(
			join(env.HOME, 'nightjar', 'config.json'),
			'{ "profiles": ["work", "again", "home"], "useOverage": true }'
		);
		expect(pauseHeld(status, false, env, now)).toBeNull();
		// a run on one login takes the Pause away itself, so one that stands is shown
		expect(pauseHeld({ login: path('work'), useOverage: true }, true, env, now)?.limit).toBe(
			'overage'
		);
	});

	it('leave out one that was signed out as the run started, and are the run’s one login where no other is left', () => {
		const { env, path, pool } = setUp();
		fileLoginPauses(path('home'), pauseOwner(bo, null)).write(pause(90), now);
		const [work, home] = pool.map((l) =>
			l.name === 'work' ? { ...l, signedOut: true, fromStart: true } : l
		);
		if (work === undefined || home === undefined) throw new Error('the pool has two logins');
		const run = { pool: [work, home], login: path('home'), claudeAccount: bo };
		const held = readPausedLogins(pausedLogins(run, true, env), now);
		// as the run itself is paused: on that login alone, with no list
		expect(held?.until).toBe(later(90).toISOString());
		expect(held?.logins).toBeUndefined();
		expect(poolStates(run, true, env, now).map((l) => l.state)).toEqual(['signedOut', 'paused']);
	});

	it('are the person’s own pool, each with what it is, once no run goes', () => {
		const { env, path, pool } = setUp();
		fileLoginPauses(path('home'), pauseOwner(bo, null)).write(pause(90), now);
		const skips = pool.map((l) => (l.name === 'work' ? { ...l, signedOut: true } : l));
		const states = poolStates({ pool: skips }, false, env, now);
		expect(states.map((l) => [l.name, l.state, l.account])).toEqual([
			['work', 'free', ann],
			['again', 'free', null],
			['home', 'paused', bo]
		]);
		expect(states[2]?.pause).toEqual({
			name: 'home',
			limit: pause(90).limit,
			window: pause(90).window,
			until: later(90).toISOString()
		});
		// a run with --profile has no pool, whatever the person's config says, nor has a person with one login
		expect(poolStates({ login: path('work') }, true, env, now)).toEqual([]);
		writeFileSync(join(env.HOME, 'nightjar', 'config.json'), '{ "profile": "work" }');
		expect(poolStates({ pool }, false, env, now)).toEqual([]);
	});

	it('list one login for two entries on one account once the run has stopped, as while it went', () => {
		const { env, path, pool } = setUp();
		fileLoginPauses(path('work'), pauseOwner(ann, null)).write(pause(60), now);
		const run = { pool, ...started };
		const states = poolStates(run, false, env, now);
		expect(states.map((l) => [l.name, l.state])).toEqual([
			['work', 'paused'],
			['home', 'free']
		]);
	});

	it('are one login, and no pool to show, where every entry is one account, held by a Pause in either folder', () => {
		const { env, path } = setUp();
		const paths = ['work', 'again', 'home'].map(path);
		const run = {
			pool: [{ name: 'work', paths, account: ann }],
			login: path('work'),
			claudeAccount: ann,
			...started
		};
		for (const going of [true, false]) expect(pauseHeld(run, going, env, now)).toBeNull();
		fileLoginPauses(path('home'), pauseOwner(ann, null)).write(pause(60), now);
		for (const going of [true, false]) {
			const held = pauseHeld(run, going, env, now);
			expect(held?.until).toBe(later(60).toISOString());
			expect(held?.logins).toBeUndefined();
			expect(poolStates(run, going, env, now)).toEqual([]);
		}
	});

	it('count one that was signed out as the last run started again once that has stopped, beside two entries on one account', () => {
		const { env, path, pool } = setUp();
		const run = {
			pool: pool.map((l) => (l.name === 'home' ? { ...l, signedOut: true, fromStart: true } : l)),
			login: path('work'),
			claudeAccount: ann,
			...started
		};
		fileLoginPauses(path('again'), pauseOwner(ann, null)).write(pause(60), now);
		expect(pauseHeld(run, true, env, now)?.until).toBe(later(60).toISOString());
		expect(pauseHeld(run, false, env, now)).toBeNull();
		fileLoginPauses(path('home'), pauseOwner(bo, null)).write(pause(90), now);
		expect(pauseHeld(run, false, env, now)?.logins?.map((l) => l.name)).toEqual(['work', 'home']);
	});

	it('are the last run’s when `profiles` writes an entry twice', () => {
		const { env, path, pool } = setUp();
		writeFileSync(
			join(env.HOME, 'nightjar', 'config.json'),
			'{ "profiles": ["work", "again", "home", "work"] }'
		);
		fileLoginPauses(path('work'), pauseOwner(ann, null)).write(pause(60), now);
		fileLoginPauses(path('home'), pauseOwner(bo, null)).write(pause(90), now);
		const run = { pool, startedWith: { profiles: ['work', 'again', 'home', 'work'] } };
		expect(pauseHeld(run, false, env, now)?.logins?.map((l) => l.name)).toEqual(['work', 'home']);
	});

	it('are each entry of `profiles` when no run says otherwise', () => {
		const { env, path } = setUp();
		for (const name of ['work', 'home']) fileLoginPauses(path(name)).write(pause(60), now);
		expect(readPausedLogins(pausedLogins(null, false, env), now)).toBeNull();
		fileLoginPauses(path('again')).write(pause(30), now);
		expect(readPausedLogins(pausedLogins(null, false, env), now)?.logins).toHaveLength(3);
	});
});

describe('the file store', () => {
	it('stores a Pause that another store on the same file reads, until its time has passed', () => {
		const file = join(folder(), 'nightjar-pause.json');
		fileLoginPauses(file).write(pause(180), now);
		expect(fileLoginPauses(file).read(later(60))).toEqual(pause(180));
		expect(fileLoginPauses(file).read(later(180))).toBeNull();
		expect(readLoginPause(file, later(181))).toBeNull();
	});

	it('creates the login’s folder when it is not there yet', () => {
		const file = join(folder(), 'not', 'yet', 'nightjar-pause.json');
		fileLoginPauses(file).write(pause(30), now);
		expect(readLoginPause(file, now)).toEqual(pause(30));
	});

	it('keeps the longer Pause when a shorter one is written, and takes a longer one over', () => {
		const file = join(folder(), 'nightjar-pause.json');
		const store = fileLoginPauses(file);
		store.write(pause(300), now);
		store.write(pause(30), now);
		expect(store.read(now)).toEqual(pause(300));
		store.write(pause(600), now);
		expect(store.read(now)).toEqual(pause(600));
	});

	it("keeps the fuller reading of a Pause on the reserve, and lets Claude's own limit on the same reset take its place, never the other way", () => {
		const store = fileLoginPauses(join(folder(), 'nightjar-pause.json'));
		const reserve = (fill: number): LoginPause => ({ ...pause(300), limit: 'reserve', fill });
		store.write(reserve(80), now);
		store.write(reserve(90), now);
		store.write(reserve(85), now);
		expect(store.read(now)).toEqual(reserve(90));
		store.write(pause(300), now);
		expect(store.read(now)).toEqual(pause(300));
		store.write(reserve(95), now);
		expect(store.read(now)).toEqual(pause(300));
	});

	it('lets a Pause on overage that useOverage can end give way, on the same reset, to one it cannot', () => {
		const overage: LoginPause = { ...pause(300), limit: 'overage' };
		for (const stays of [pause(300), { ...overage, overageUsedUp: true }]) {
			const store = fileLoginPauses(join(folder(), 'nightjar-pause.json'));
			store.write(overage, now);
			store.write(stays, now);
			expect(store.read(now)).toEqual(stays);
			store.write(overage, now);
			expect(store.read(now)).toEqual(stays);
		}
	});

	it("lifts a Pause on the limit it is asked to, and leaves one on Claude's own limit", () => {
		const store = fileLoginPauses(join(folder(), 'nightjar-pause.json'));
		for (const limit of ['reserve', 'overage'] as const) {
			store.lift(now, limit);
			store.write({ ...pause(300), limit }, now);
			store.lift(now, limit === 'reserve' ? 'overage' : 'reserve');
			expect(store.read(now)?.limit).toBe(limit);
			store.lift(now, limit);
			expect(store.read(now)).toBeNull();
		}
		store.write(pause(300), now);
		store.lift(now, 'reserve');
		store.lift(now, 'overage');
		expect(store.read(now)).toEqual(pause(300));
	});

	it('forgets the file once its Pause has passed, and not before', () => {
		const file = join(folder(), 'nightjar-pause.json');
		const store = fileLoginPauses(file);
		store.write(pause(30), now);
		store.forget(later(10));
		expect(existsSync(file)).toBe(true);
		store.forget(later(31));
		expect(existsSync(file)).toBe(false);
		// nothing to forget is no fault
		store.forget(later(32));
	});

	it('reads a file that is no Pause as none', () => {
		const file = join(folder(), 'nightjar-pause.json');
		for (const text of [
			'',
			'{',
			'[]',
			'{"limit":"daily","until":"2026-12-01T00:00:00.000Z"}',
			'{"limit":"usage"}'
		]) {
			writeFileSync(file, text);
			expect(readLoginPause(file, now)).toBeNull();
		}
	});
});

describe('whose Pause holds a run (docs/adr/0075)', () => {
	const ann = pauseOwner({ kind: 'known', email: 'ann@x.io', organization: 'Acme' }, null);
	const bob = pauseOwner({ kind: 'known', email: 'bob@x.io', organization: 'Acme' }, null);
	const token = (value: string) =>
		pauseOwner({ kind: 'token' }, tokenFingerprint({ CLAUDE_CODE_OAUTH_TOKEN: value }));
	const one = token('sk-ant-oat01-one');
	const two = token('sk-ant-oat01-two');
	// an account that is not known and has no token, or a run on the API key
	const nobody = null;
	const file = () => join(folder(), 'nightjar-pause.json');
	const LIMITS = ['usage', 'overage', 'reserve'] as const;

	// the table of the ADR: a Pause stored by, a run on, and whether it holds the run on the usage limit, on paid overage and on the Usage reserve
	it.each([
		['a known account', ann, 'the same account', ann, [true, true, true]],
		['a known account', ann, 'another known account', bob, [false, false, false]],
		['a token', one, 'the same token', token('sk-ant-oat01-one'), [true, true, true]],
		['a token', one, 'another token', two, [false, false, true]],
		['a token', one, 'a known account', ann, [false, false, true]],
		['a known account', ann, 'a token', one, [false, false, true]],
		['nobody named', nobody, 'a known account', ann, [true, true, true]],
		['nobody named', nobody, 'a token', one, [true, true, true]],
		['nobody named', nobody, 'an account not known', nobody, [true, true, true]],
		['a known account', ann, 'an account not known', nobody, [true, true, true]],
		['a token', one, 'an account not known', nobody, [true, true, true]]
	] as const)('one of %s and a run on %3$s', (_by, by, _on, on, holds) => {
		for (const [i, limit] of LIMITS.entries()) {
			const path = file();
			fileLoginPauses(path, by).write({ ...pause(60), limit }, now);
			const store = fileLoginPauses(path, on);
			expect(store.read(now) !== null, limit).toBe(holds[i]);
			// a run it does not hold neither lifts nor forgets it, and says it goes on past it
			const before = readFileSync(path, 'utf8');
			const passed = passedPauseWords(path, on, now);
			expect(passed === null, limit).toBe(holds[i]);
			if (holds[i] === true) continue;
			for (const lifted of ['reserve', 'overage'] as const) store.lift(now, lifted);
			store.forget(later(1));
			store.forget(later(61));
			expect(readFileSync(path, 'utf8')).toBe(before);
		}
	});

	it('is the same account when the email and the organization match, ignoring case in the email', () => {
		const path = file();
		fileLoginPauses(path, ann).write(pause(60), now);
		const held = (email: string, organization: string | null) =>
			fileLoginPauses(path, pauseOwner({ kind: 'known', email, organization }, null)).read(now) !==
			null;
		expect(held('Ann@X.io', 'Acme')).toBe(true);
		expect(held('ann@x.io', 'Globex')).toBe(false);
		expect(held('ann@x.io', null)).toBe(false);
	});

	it('is said as an account, a token with no fingerprint in the words, or not known', () => {
		expect(ownerAccount({ kind: 'account', email: 'ann@x.io', organization: 'Acme' })).toEqual({
			kind: 'known',
			email: 'ann@x.io',
			organization: 'Acme'
		});
		expect(ownerAccount({ kind: 'token', fingerprint: 'abc' })).toEqual({ kind: 'token' });
		expect(ownerAccount(undefined)).toEqual({ kind: 'unknown' });
	});

	it('names nobody for a token it has no fingerprint of', () => {
		expect(pauseOwner({ kind: 'token' }, null)).toBeNull();
		expect(pauseOwner(null, 'abc')).toBeNull();
	});

	it('keeps the longer Pause of two runs on one account', () => {
		const path = file();
		fileLoginPauses(path, ann).write(pause(300), now);
		fileLoginPauses(path, ann).write(pause(30), now);
		expect(fileLoginPauses(path, ann).read(now)?.until).toBe(pause(300).until);
		fileLoginPauses(path, ann).write(pause(600), now);
		expect(fileLoginPauses(path, ann).read(now)?.until).toBe(pause(600).until);
	});

	it("takes the place of another account's Pause, whichever ends later", () => {
		for (const minutes of [30, 600]) {
			const path = file();
			fileLoginPauses(path, ann).write(pause(300), now);
			fileLoginPauses(path, bob).write(pause(minutes), now);
			expect(readLoginPause(path, now)).toEqual({ ...pause(minutes), owner: bob });
		}
	});

	it('writes the fingerprint of a token and never the token', () => {
		const path = file();
		fileLoginPauses(path, one).write(pause(60), now);
		const text = readFileSync(path, 'utf8');
		expect(text).toContain(tokenFingerprint({ CLAUDE_CODE_OAUTH_TOKEN: 'sk-ant-oat01-one' }));
		expect(text).not.toContain('sk-ant');
	});

	it('holds every run with an owner the file does not name in full', () => {
		const path = file();
		for (const owner of [7, 'ann', {}, { kind: 'account' }, { kind: 'token', fingerprint: '' }]) {
			writeFileSync(path, JSON.stringify({ ...pause(60), owner }));
			expect(fileLoginPauses(path, ann).read(now), JSON.stringify(owner)).toEqual(pause(60));
		}
	});

	it('says which limit, until when and whose, for a Pause a run goes on past', () => {
		const said = (by: typeof ann, on: typeof ann, limit: LoginPause['limit'] = 'usage') => {
			const path = file();
			fileLoginPauses(path, by).write({ ...pause(60), limit }, now);
			return passedPauseWords(path, on, now, 'UTC');
		};
		expect(said(ann, bob)).toBe(
			"going on past a stored pause on Claude's usage limit, until 12:55: it is another Claude account's, ann@x.io (Acme)"
		);
		expect(said(ann, bob, 'reserve')).toContain('on the Usage reserve, until 12:55');
		expect(said(ann, one, 'overage')).toBe(
			"going on past a stored pause on paid overage, until 12:55: it is ann@x.io (Acme)'s, not known to be this saved token's"
		);
		expect(said(one, ann)).toContain("it is a saved token's, not known to be this account's");
		expect(said(one, two)).toContain("it is another saved token's");
		// none stored, or one that has passed
		expect(passedPauseWords(file(), ann, now)).toBeNull();
		const path = file();
		fileLoginPauses(path, ann).write(pause(60), now);
		expect(passedPauseWords(path, bob, later(61))).toBeNull();
	});
});

describe('the Pause to store for a Session that reached a limit', () => {
	const look = 30 * 60_000;
	const weekly = { limit: 'usage', window: 'weekly', fill: 100 } as const;

	it('is the limit’s facts, its reset and, as when the run goes on, the same time', () => {
		const resetsAt = later(120).getTime() / 1000;
		expect(loginPauseOf({ resetsAt, limit: weekly }, now, look)).toEqual({
			...weekly,
			reset: later(120).toISOString(),
			until: later(120).toISOString(),
			at: now.toISOString()
		});
	});

	it('lasts a look when the limit gave no reset, or one that has passed', () => {
		for (const given of [{}, { resetsAt: later(-5).getTime() / 1000 }]) {
			const stored = loginPauseOf({ ...given, limit: weekly }, now, look);
			expect(stored?.until).toBe(later(30).toISOString());
		}
		expect(loginPauseOf({ limit: weekly }, now, look)?.reset).toBeNull();
	});

	it("is none for the daily limit's Pause, which is the repo's, and for a Pause that is no limit's", () => {
		const daily = { limit: 'daily', window: null, fill: null } as const;
		expect(loginPauseOf({ resetsAt: 1, limit: daily }, now, look)).toBeNull();
		expect(loginPauseOf({ resetsAt: 1 }, now, look)).toBeNull();
	});
});

describe('the Pause the Usage reserve asks for', () => {
	const resetsAt = later(180).getTime() / 1000;
	const reading = (fill: number | null, window: 'fiveHour' | 'weekly' | null = 'weekly') => ({
		window,
		fill,
		resetsAt
	});

	it('is none while the window has more than the reserve left', () => {
		expect(reservePauseOf(reading(79), 20, now)).toBeNull();
		expect(reservePauseOf(reading(0), 99, now)).toBeNull();
	});

	it('is a Pause on the reserve until that window resets once it is as full as 100 minus the reserve, with the reserve kept', () => {
		expect(reservePauseOf(reading(80), 20, now)).toEqual({
			limit: 'reserve',
			window: 'weekly',
			fill: 80,
			reserve: 20,
			reset: later(180).toISOString(),
			until: later(180).toISOString(),
			at: now.toISOString()
		});
		// a window fuller than the reserve allows is paused all the same
		expect(reservePauseOf(reading(93, 'fiveHour'), 20, now)).toMatchObject({
			window: 'fiveHour',
			fill: 93,
			reserve: 20
		});
	});

	it('is a Pause for a reserve of 0 only once the window is full', () => {
		expect(reservePauseOf(reading(99), 0, now)).toBeNull();
		expect(reservePauseOf(reading(100), 0, now)).not.toBeNull();
	});

	it("waits out the window's full length when the reading gave no reset still ahead, and starts no look sooner", () => {
		const none = { window: 'weekly', fill: 90, resetsAt: null } as const;
		const week = later(7 * 24 * 60).toISOString();
		expect(reservePauseOf(none, 20, now)?.until).toBe(week);
		expect(reservePauseOf({ ...none, resetsAt: later(-5).getTime() / 1000 }, 20, now)?.until).toBe(
			week
		);
		const five = reservePauseOf({ ...none, window: 'fiveHour' }, 20, now);
		if (five === null) throw new Error('the reserve was reached, so it pauses');
		expect(five.until).toBe(later(5 * 60).toISOString());
		// its words say it waits the window out, not that it looks again
		const words = pauseWords(loginPauseData(five), now);
		expect(words).toContain('waits out its full length, five hours');
		expect(words).not.toContain('looks again');
	});

	it('is none for a reading that names no window or no fill', () => {
		expect(reservePauseOf(reading(95, null), 20, now)).toBeNull();
		expect(reservePauseOf(reading(null), 20, now)).toBeNull();
	});

	it('is stored and read back with the reserve, and a file from before the reserve reads without one', () => {
		const file = join(folder(), 'nightjar-pause.json');
		const store = fileLoginPauses(file);
		const stored = reservePauseOf(reading(80), 20, now);
		if (stored === null) throw new Error('no Pause');
		store.write(stored, now);
		expect(store.read(now)).toEqual(stored);
		writeFileSync(
			file,
			JSON.stringify({
				limit: 'reserve',
				window: 'weekly',
				fill: 80,
				reset: null,
				until: later(60).toISOString()
			})
		);
		expect(store.read(now)).toEqual({
			limit: 'reserve',
			window: 'weekly',
			fill: 80,
			reset: null,
			until: later(60).toISOString(),
			at: later(60).toISOString()
		});
	});
});
