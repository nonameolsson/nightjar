// The Sessions of a run on a Login pool: which login each starts on, and what a limit does to one (docs/adr/0076).
import { existsSync, mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { configFolder, profileEnv } from './account.js';
import type { LimitReading } from './limit.js';
import { fileLoginPauses, loginPausePath, pauseOwner, readLoginPause } from './login-pause.js';
import { loginMoves, type LoginStart } from './login-moves.js';
import { poolEntries, type PoolLogin } from './login-pool.js';
import {
	onlyLogin,
	pooledSession,
	readingsFrom,
	runLogins,
	shownPool,
	signedOutLogins
} from './pool-session.js';
import { MOVED_PROMPT, SIGNED_OUT_PROMPT } from './prompt.js';
import { reservedSession } from './reserve.js';
import type { Session, SessionRequest, SessionResult, Settled } from './session.js';

const homes: string[] = [];
afterEach(() => {
	for (const home of homes.splice(0)) rmSync(home, { recursive: true, force: true });
});

const START = new Date('2026-11-30T11:55:00.000Z');
const inMinutes = (minutes: number) => new Date(START.getTime() + minutes * 60_000);
const epoch = (minutes: number) => inMinutes(minutes).getTime() / 1000;

const limited = (minutes: number | null): Settled => ({
	kind: 'rate-limited',
	limit: 'usage',
	window: 'fiveHour',
	fill: 100,
	resetsAt: minutes === null ? null : epoch(minutes)
});
const done: Settled = { kind: 'done', costUsd: 1, output: {} };

// A run on the logins `names`; `sameAs` maps an entry to the earlier one on its account, `outAtStart` are those signed out as the run starts, and `ends` says how a Session on a login ends.
function world(
	names: readonly string[],
	ends: (login: string, req: SessionRequest) => Settled | Promise<Settled>,
	o: {
		readonly sameAs?: Record<string, string>;
		readonly outAtStart?: readonly string[];
		readonly reserve?: number;
		readonly useOverage?: boolean;
	} = {}
) {
	// the person's setting, which a spec may change as a run goes
	const settings = { useOverage: o.useOverage ?? false };
	const overage: (LimitReading | 'ended')[] = [];
	const home = mkdtempSync(join(tmpdir(), 'nightjar-pool-session-'));
	homes.push(home);
	const env = { HOME: home };
	const clock = { at: START };
	const said: string[] = [];
	const ran: { login: string; req: SessionRequest }[] = [];
	const kept = new Set<string>();
	const pool = names.map((name): PoolLogin => {
		const own = profileEnv(name, env);
		const sameAs = o.sameAs?.[name] ?? null;
		return {
			name,
			env: own,
			folder: configFolder(own),
			said: null,
			account: {
				kind: 'known',
				email: `${sameAs ?? name}@example.com`,
				organization: 'Example Ltd'
			},
			signedOut: o.outAtStart?.includes(name) === true ? 'not signed in' : null,
			sameAs
		};
	});
	// each time a login's Pause may have changed
	const changed: true[] = [];
	const logins = runLogins(
		pool,
		(line) => said.push(line),
		() => changed.push(true)
	);
	const run: Session = async (req): Promise<SessionResult> => {
		const folder = configFolder(req.env);
		const login = pool.find((one) => one.folder === folder)?.name ?? folder;
		ran.push({ login, req });
		const sessionId = req.resume ?? req.sessionId;
		kept.add(sessionId);
		return { ...(await ends(login, req)), sessionId };
	};
	// each login the run was told is signed out, with whether another was left
	const out: [string, boolean][] = [];
	const signedOut = signedOutLogins(
		logins,
		poolEntries(pool).map((one) => one.name),
		(name, left) => out.push([name, left])
	);
	const session = pooledSession(
		logins.map((login) => ({
			login,
			session: reservedSession(readingsFrom(run, login), {
				reserve: () => o.reserve,
				login: login.pauses,
				now: () => clock.at,
				say: (line) => said.push(line)
			})
		})),
		{
			signedOut,
			now: () => clock.at,
			pauseMs: () => 30 * 60_000,
			say: (line) => said.push(line),
			resumable: (id) => kept.has(id),
			useOverage: () => settings.useOverage,
			onOverage: (reading) => overage.push(reading),
			offOverage: () => overage.push('ended')
		}
	);
	const request = (id: string): SessionRequest => ({
		cwd: home,
		prompt: 'Build it.',
		schema: { type: 'object' },
		tools: [],
		settings: {},
		budgetUsd: 5,
		minutes: 60,
		sessionId: id,
		log: join(home, `${id}.jsonl`),
		allowApiKey: false,
		env: { ...profileEnv(names[0], env), PORT: '4000' }
	});
	return {
		clock,
		settings,
		overage,
		// each Session by its login, `+` on one that may spend paid overage
		spent: () => ran.map(({ login, req }) => `${login}${req.useOverage === true ? '+' : ''}`),
		said,
		out,
		ran,
		kept,
		pool,
		changed,
		logins,
		request,
		start: (id: string, over: Partial<SessionRequest> = {}) => session({ ...request(id), ...over }),
		on: () => ran.map(({ login }) => login),
		stored: (name: string) => readLoginPause(loginPausePath(env, name), clock.at),
		path: (name: string) => loginPausePath(env, name)
	};
}

describe('a Session the usage limit cuts off', () => {
	it('goes on at once on the next login, resumed, in the same worktree and under the same cap', async () => {
		const w = world(['work', 'default'], (login) => {
			w.clock.at = inMinutes(20);
			return login === 'work' ? limited(180) : done;
		});
		expect(await w.start('a-1')).toEqual({ ...done, sessionId: 'a-1', login: 'default' });
		expect(w.on()).toEqual(['work', 'default']);
		const [first, second] = w.ran.map(({ req }) => req);
		expect(second).toMatchObject({
			cwd: first?.cwd,
			budgetUsd: 5,
			resume: 'a-1',
			sessionId: 'a-1',
			// what is left of its time
			minutes: 40,
			// what the Slot gave it stays, and the login's own folder is not the first's
			env: { PORT: '4000' }
		});
		expect(second?.prompt).toContain(MOVED_PROMPT);
		expect(second?.env).not.toHaveProperty('CLAUDE_CONFIG_DIR');
		expect(w.stored('work')).toMatchObject({
			limit: 'usage',
			until: inMinutes(180).toISOString(),
			owner: { kind: 'account', email: 'work@example.com' }
		});
		expect(w.stored('default')).toBeNull();
		expect(w.said).toEqual([
			expect.stringMatching(
				/^the login work is paused on .+ until .+; its Session goes on with the login default$/
			)
		]);
		expect(w.said.join()).not.toMatch(/example\.com|Example Ltd/);
	});

	it('starts again on the next login when no transcript of it was kept', async () => {
		const w = world(['work', 'home'], (login) => {
			w.kept.clear();
			return login === 'work' ? limited(180) : done;
		});
		await w.start('a-1');
		expect(w.ran[1]?.req).toMatchObject({ prompt: 'Build it.', sessionId: 'a-1' });
		expect(w.ran[1]?.req.resume).toBeUndefined();
	});

	it('ends on its own limit when every login is paused, so its work is kept, with when the first frees', async () => {
		const w = world(['work', 'home'], (login) => limited(login === 'work' ? 90 : 180));
		const got = await w.start('a-1');
		expect(got).toEqual({
			...limited(90),
			sessionId: 'a-1',
			login: 'home',
			logins: [
				{ name: 'work', limit: 'usage', window: 'fiveHour', until: inMinutes(90).toISOString() },
				{ name: 'home', limit: 'usage', window: 'fiveHour', until: inMinutes(180).toISOString() }
			]
		});
		expect(got).not.toHaveProperty('refused');
	});

	it('is started on no login while all are paused, then on the one whose Pause ended first', async () => {
		const w = world(['work', 'home'], (login) =>
			w.clock.at < inMinutes(60) ? limited(login === 'work' ? 180 : 90) : done
		);
		await w.start('a-1');
		w.ran.length = 0;
		expect(await w.start('b-1')).toMatchObject({ kind: 'rate-limited', refused: true });
		expect(w.on()).toEqual([]);
		w.clock.at = inMinutes(91);
		await w.start('b-2');
		w.clock.at = inMinutes(181);
		await w.start('b-3');
		expect(w.on()).toEqual(['home', 'work']);
	});

	it('leaves a login whose limit gave no reset alone for the pause of the settings', async () => {
		const w = world(['work', 'home'], (login) => (login === 'work' ? limited(null) : done));
		await w.start('a-1');
		expect(w.stored('work')?.until).toBe(inMinutes(30).toISOString());
	});

	it('is not moved once a person stopped the run', async () => {
		const stop = new AbortController();
		const w = world(['work', 'home'], () => {
			stop.abort();
			return limited(180);
		});
		await w.start('a-1', { signal: stop.signal });
		expect(w.on()).toEqual(['work']);
	});

	it('goes on with the next login though the Pause cannot be written, which this run remembers', async () => {
		const w = world(['work', 'home'], (login) => (login === 'work' ? limited(180) : done));
		// a file where the login's folder should be
		writeFileSync(join(w.path('work'), '..'), '');
		await w.start('a-1');
		await w.start('a-2');
		expect(w.on()).toEqual(['work', 'home', 'home']);
		expect(w.said[0]).toContain('could not store the pause');
	});
});

describe('paid overage on a pool', () => {
	// a login whose window is full until then, and whose plan lets it go on past it
	const over = (minutes: number): Settled => ({
		kind: 'rate-limited',
		limit: 'overage',
		window: 'fiveHour',
		fill: 100,
		resetsAt: epoch(minutes)
	});
	// a login whose paid overage is refused; its own limit may reset at another time than the window
	const usedUp = (minutes: number | null): Settled => ({
		kind: 'rate-limited',
		limit: 'overage',
		window: null,
		fill: null,
		resetsAt: minutes === null ? null : epoch(minutes),
		overageUsedUp: true
	});
	const allows = { useOverage: true };

	it('is not spent while another login is free: the Session that moves into it goes on there', async () => {
		const w = world(['work', 'home'], (login) => (login === 'work' ? over(180) : done), allows);
		expect(await w.start('a-1')).toMatchObject({ kind: 'done' });
		await w.start('a-2');
		expect(w.spent()).toEqual(['work', 'home', 'home']);
		expect(w.ran[1]?.req.resume).toBe('a-1');
		expect(w.stored('work')).toMatchObject({
			limit: 'overage',
			until: inMinutes(180).toISOString()
		});
	});

	it('is spent by the first login in the pool’s order once every login is held, which the terminal says', async () => {
		const reading: LimitReading = { window: 'fiveHour', fill: 100, resetsAt: epoch(90) };
		const w = world(
			['work', 'home'],
			(login, req) => {
				if (req.useOverage !== true) return over(login === 'work' ? 90 : 180);
				req.onOverage?.(reading);
				return done;
			},
			allows
		);
		expect(await w.start('a-1')).toEqual({ ...done, sessionId: 'a-1', login: 'work' });
		await w.start('a-2');
		expect(w.spent()).toEqual(['work', 'home', 'work+', 'work+']);
		expect(w.said.at(-1)).toMatch(
			/its Session goes on with the login work, which spends paid overage past its plan, as no login in your Login pool is free$/
		);
		expect(w.overage.at(-1)).toEqual({ ...reading, login: w.path('work'), loginName: 'work' });
	});

	it.each([
		['no reset', null],
		['a reset before the window’s', 60],
		['a reset long after it', 40_000]
	])(
		'is spent by the next login once one is refused it with %s, and with none left the run waits for the earliest window',
		async (_name, reset) => {
			let homeHasRoom = true;
			const w = world(
				['work', 'home'],
				(login, req) => {
					if (req.useOverage !== true) return over(login === 'work' ? 120 : 180);
					return login === 'work' || !homeHasRoom ? usedUp(reset) : done;
				},
				allows
			);
			expect(await w.start('a-1')).toMatchObject({ kind: 'done' });
			expect(w.spent()).toEqual(['work', 'home', 'work+', 'home+']);
			expect(w.stored('work')).toMatchObject({
				limit: 'overage',
				overageUsedUp: true,
				until: inMinutes(120).toISOString()
			});
			homeHasRoom = false;
			const got = await w.start('a-2');
			expect(w.spent().slice(4)).toEqual(['home+']);
			expect(got).toMatchObject({ kind: 'rate-limited', resetsAt: epoch(120) });
			expect(got).toMatchObject({ logins: [{ name: 'work' }, { name: 'home' }] });
		}
	);

	it('is passed over on a login that Claude’s own limit stops while it spends, though that limit ends sooner', async () => {
		const w = world(
			['work', 'home'],
			(login, req) => {
				if (req.useOverage !== true) return over(180);
				return login === 'work' ? limited(60) : done;
			},
			allows
		);
		expect(await w.start('a-1')).toMatchObject({ kind: 'done' });
		expect(w.spent()).toEqual(['work', 'home', 'work+', 'home+']);
	});

	it('is passed over on a login whose refusal cannot be written, which this run remembers', async () => {
		const w = world(
			['work', 'again', 'home'],
			(login, req) => {
				if (req.useOverage !== true) return over(180);
				if (login !== 'work') return done;
				// the stored Pause, which overage can go past, stays readable in the other entry's folder, and a file stands where the login's own folder should be
				renameSync(dirname(w.path('work')), dirname(w.path('again')));
				writeFileSync(dirname(w.path('work')), '');
				return usedUp(null);
			},
			{ ...allows, sameAs: { again: 'work' } }
		);
		expect(await w.start('a-1')).toMatchObject({ kind: 'done' });
		expect(w.said.join('\n')).toContain('could not store the pause');
		expect(w.stored('again')).toMatchObject({ limit: 'overage' });
		expect(w.stored('again')).not.toHaveProperty('overageUsedUp');
		expect(w.spent()).toEqual(['work', 'home', 'work+', 'home+']);
	});

	it('is never spent by a login held on the Usage reserve, though the Session that reached it moves into overage', async () => {
		const full: LimitReading = { window: 'fiveHour', fill: 85, resetsAt: epoch(180) };
		const w = world(
			['work', 'home'],
			(login, req) => {
				if (login === 'work') req.onReading?.(full);
				return req.useOverage === true ? done : over(180);
			},
			{ ...allows, reserve: 20 }
		);
		expect(await w.start('a-1')).toMatchObject({ kind: 'done' });
		expect(w.stored('work')).toMatchObject({ limit: 'reserve' });
		expect(w.spent()).toEqual(['work', 'home', 'home+']);
	});

	it('ends for new Sessions on a login once the Usage reserve is reached on it as it spends', async () => {
		const full: LimitReading = { window: 'weekly', fill: 85, resetsAt: epoch(60) };
		const w = world(
			['work', 'home'],
			(_login, req) => {
				if (req.useOverage !== true) return over(180);
				req.onReading?.(full);
				return done;
			},
			{ ...allows, reserve: 20 }
		);
		await w.start('a-1');
		await w.start('a-2');
		expect(await w.start('a-3')).toMatchObject({ kind: 'rate-limited', limit: 'reserve' });
		expect(w.spent()).toEqual(['work', 'home', 'work+', 'home+']);
	});

	it('stops once a login’s window resets, as new Sessions start on that login’s own room', async () => {
		const w = world(
			['work', 'home'],
			(login, req) => {
				if (req.useOverage === true || w.clock.at >= inMinutes(90)) return done;
				return over(login === 'work' ? 180 : 90);
			},
			allows
		);
		await w.start('a-1');
		w.overage.length = 0;
		w.clock.at = inMinutes(91);
		await w.start('a-2');
		expect(w.spent()).toEqual(['work', 'home', 'work+', 'home']);
		expect(w.overage).toEqual(['ended']);
		w.clock.at = inMinutes(181);
		await w.start('a-3');
		expect(w.spent().at(-1)).toBe('work');
	});

	it('is not said to have stopped while a Session in another Slot still spends it', async () => {
		let free = (): void => undefined;
		const running = new Promise<void>((resolve) => {
			free = resolve;
		});
		const w = world(
			['work', 'home'],
			async (login, req) => {
				if (req.useOverage === true) await running;
				else if (w.clock.at < inMinutes(90)) return over(login === 'work' ? 180 : 90);
				return done;
			},
			allows
		);
		const slow = w.start('slow');
		while (!w.spent().includes('work+')) await Promise.resolve();
		w.overage.length = 0;
		w.clock.at = inMinutes(91);
		await w.start('next');
		expect(w.on().at(-1)).toBe('home');
		expect(w.overage).toEqual([]);
		free();
		await slow;
	});

	it('is spent by no login without useOverage, also once it is turned off', async () => {
		const w = world(['work', 'home'], (_login, req) =>
			req.useOverage === true ? done : over(180)
		);
		expect(await w.start('a-1')).toMatchObject({ kind: 'rate-limited', limit: 'overage' });
		w.settings.useOverage = true;
		await w.start('a-2');
		w.settings.useOverage = false;
		expect(await w.start('a-3')).toMatchObject({ kind: 'rate-limited', refused: true });
		expect(w.spent()).toEqual(['work', 'home', 'work+']);
	});
});

describe('the login a Session starts on', () => {
	it('is picked for each Session, so one that a limit stops leaves another Slot’s going', async () => {
		let free = (): void => undefined;
		const running = new Promise<void>((resolve) => {
			free = resolve;
		});
		const w = world(['work', 'home'], async (_login, req) => {
			if (req.sessionId === 'slow') await running;
			return req.sessionId === 'cut' && req.resume === undefined ? limited(180) : done;
		});
		const slow = w.start('slow');
		await w.start('cut');
		await w.start('next');
		free();
		expect(await slow).toMatchObject({ kind: 'done' });
		expect(w.on()).toEqual(['work', 'work', 'home', 'home']);
	});

	it('is another once the Usage reserve is reached on the first, which finishes what it runs and starts none before the reset', async () => {
		const full: LimitReading = { window: 'fiveHour', fill: 85, resetsAt: epoch(120) };
		const w = world(
			['work', 'home'],
			(login, req) => {
				if (login === 'work') req.onReading?.(full);
				return done;
			},
			{ reserve: 20 }
		);
		expect(await w.start('a-1')).toMatchObject({ kind: 'done' });
		await w.start('a-2');
		w.clock.at = inMinutes(119);
		await w.start('a-3');
		w.clock.at = inMinutes(121);
		await w.start('a-4');
		expect(w.on()).toEqual(['work', 'home', 'home', 'work']);
		expect(w.stored('home')).toBeNull();
	});

	it('is none of two entries on one account while either folder holds a Pause', async () => {
		const w = world(['work', 'again', 'home'], () => done, { sameAs: { again: 'work' } });
		const owner = pauseOwner(
			{ kind: 'known', email: 'work@example.com', organization: 'Example Ltd' },
			null
		);
		mkdirSync(join(w.path('again'), '..'), { recursive: true });
		fileLoginPauses(w.path('again'), owner).write(
			{
				limit: 'usage',
				window: 'weekly',
				fill: 100,
				reset: inMinutes(60).toISOString(),
				until: inMinutes(60).toISOString(),
				at: START.toISOString()
			},
			START
		);
		expect(w.logins.map((login) => login.name)).toEqual(['work', 'home']);
		await w.start('a-1');
		expect(w.on()).toEqual(['home']);
	});

	it('is told as each Session starts on it, with what holds the others', async () => {
		const starts: LoginStart[] = [];
		const onLogin = (start: LoginStart) => starts.push(start);
		const w = world(['work', 'home', 'out'], (login) =>
			login === 'work' ? limited(180) : login === 'home' ? { kind: 'signed-out' } : done
		);
		await w.start('a-1', { onLogin });
		const work = {
			name: 'work',
			why: 'usage',
			window: 'fiveHour',
			until: inMinutes(180).toISOString()
		};
		expect(starts).toEqual([
			{ session: 'a-1', login: 'work', held: [], said: false },
			{ session: 'a-1', login: 'home', held: [work], said: true },
			{ session: 'a-1', login: 'out', held: [work, { name: 'home', why: 'signedOut' }], said: true }
		]);
	});

	it('is told with a login signed out from the start too, so work an earlier run left there moves for that', async () => {
		const starts: LoginStart[] = [];
		const w = world(['work', 'again', 'home', 'spare'], () => done, {
			sameAs: { again: 'work' },
			outAtStart: ['home']
		});
		await w.start('a-1', { onLogin: (start) => starts.push(start) });
		const home = { name: 'home', why: 'signedOut' };
		expect(starts).toEqual([{ session: 'a-1', login: 'work', held: [home], said: false }]);
		expect(starts.map(loginMoves(() => 'home'))).toEqual([
			{ from: 'home', to: 'work', why: 'signedOut' }
		]);
	});

	it('stands in the pool as status.json shows it, with its Pause, and one signed out from the start in its place', () => {
		const w = world(['work', 'home'], () => done);
		const [work, home] = w.pool;
		if (work === undefined || home === undefined) throw new Error('the pool has two logins');
		const out: PoolLogin = { ...home, name: 'out', signedOut: 'not signed in' };
		const until = inMinutes(60).toISOString();
		w.logins[0]?.pauses.write(
			{
				limit: 'usage',
				window: 'weekly',
				fill: 100,
				reset: until,
				until,
				at: START.toISOString()
			},
			START
		);
		expect(w.changed).toHaveLength(1);
		const shown = shownPool([work, out, home], w.logins, (name) => name === 'home', START);
		expect(shown).toMatchObject([
			{ name: 'work', pause: { limit: 'usage', window: 'weekly', until } },
			{ name: 'out', signedOut: true, fromStart: true },
			{ name: 'home', signedOut: true, pause: null }
		]);
		expect(shown[2]).not.toHaveProperty('fromStart');
	});

	it('marks its limit readings', async () => {
		const reading: LimitReading = { window: 'weekly', fill: 90, resetsAt: epoch(500) };
		const read: LimitReading[] = [];
		const w = world(['work', 'home'], (_login, req) => {
			req.onLimit?.(reading);
			return done;
		});
		await w.start('a-1', { onLimit: (one) => read.push(one) });
		expect(read).toEqual([{ ...reading, login: w.path('work'), loginName: 'work' }]);
	});
});

describe('a login that fails to authenticate', () => {
	const failed: Settled = { kind: 'signed-out' };

	it('is skipped for the rest of the run, and its Session goes on on the next login, resumed', async () => {
		const w = world(['work', 'home'], (login) => {
			w.clock.at = inMinutes(20);
			return login === 'work' ? failed : done;
		});
		expect(await w.start('a-1')).toEqual({ ...done, sessionId: 'a-1', login: 'home' });
		await w.start('a-2');
		expect(w.on()).toEqual(['work', 'home', 'home']);
		expect(w.ran[1]?.req).toMatchObject({ resume: 'a-1', sessionId: 'a-1', minutes: 40 });
		expect(w.ran[1]?.req.prompt).toContain(SIGNED_OUT_PROMPT);
		expect(w.out).toEqual([['work', true]]);
		expect(w.said).toEqual([
			'the login work is signed out; its Session goes on with the login home'
		]);
		// the login's folder says nothing of it, for another run to use
		expect(existsSync(join(w.path('work'), '..'))).toBe(false);
	});

	it('has its Session start again on the next login when no transcript of it was kept', async () => {
		const w = world(['work', 'home'], (login) => {
			w.kept.clear();
			return login === 'work' ? failed : done;
		});
		await w.start('a-1');
		expect(w.ran[1]?.req).toMatchObject({ prompt: 'Build it.', sessionId: 'a-1' });
		expect(w.said).toEqual([
			'the login work is signed out; its Session starts again on the login home'
		]);
	});

	it('is told once when the Sessions of several Slots meet it together', async () => {
		let fail = (): void => undefined;
		const both = new Promise<void>((resolve) => {
			fail = resolve;
		});
		const w = world(['work', 'home'], async (login) => {
			if (login === 'home') return done;
			await both;
			return failed;
		});
		const slots = [w.start('a-1'), w.start('b-1')];
		while (w.ran.length < 2) await Promise.resolve();
		fail();
		expect((await Promise.all(slots)).map((got) => got.kind)).toEqual(['done', 'done']);
		expect(w.on()).toEqual(['work', 'work', 'home', 'home']);
		expect(w.out).toEqual([['work', true]]);
	});

	it.each(['usage', 'reserve'] as const)(
		'leaves the Session to the Pause that ends first, its work kept, when the others are paused on %s',
		async (limit) => {
			const w = world(['work', 'home', 'spare'], () => failed);
			for (const [at, minutes] of [
				[1, 180],
				[2, 90]
			] as const) {
				const until = inMinutes(minutes).toISOString();
				w.logins[at]?.pauses.write(
					{
						limit,
						window: 'fiveHour',
						fill: 100,
						reset: until,
						until,
						at: START.toISOString()
					},
					START
				);
			}
			const got = await w.start('a-1');
			expect(got).toMatchObject({
				kind: 'rate-limited',
				limit,
				resetsAt: epoch(90),
				cutOff: true,
				logins: [{ name: 'home' }, { name: 'spare' }]
			});
			expect(got).not.toHaveProperty('refused');
			// the next one starts on no login, and cuts nothing off
			expect(await w.start('a-2')).toMatchObject({ kind: 'rate-limited', refused: true });
			expect(w.on()).toEqual(['work']);
			expect(w.out).toEqual([['work', true]]);
		}
	);

	it('lets a login that is held spend paid overage, as it is no free one', async () => {
		const w = world(
			['work', 'home'],
			(login, req) => {
				if (login === 'work') return failed;
				if (req.useOverage === true) return done;
				return {
					kind: 'rate-limited',
					limit: 'overage',
					window: 'fiveHour',
					fill: 100,
					resetsAt: epoch(90)
				};
			},
			{ useOverage: true }
		);
		expect(await w.start('a-1')).toMatchObject({ kind: 'done' });
		expect(w.spent()).toEqual(['work', 'home', 'home+']);
	});

	it('ends the Session as signed out, naming each entry, only once every login is', async () => {
		const w = world(['work', 'home'], () => failed);
		const all = { kind: 'signed-out', logins: ['work', 'home'] };
		expect(await w.start('a-1')).toEqual({ ...all, sessionId: 'a-1', login: 'home' });
		expect(w.out).toEqual([
			['work', true],
			['home', false]
		]);
		expect(await w.start('a-2')).toEqual({ ...all, sessionId: 'a-2' });
		expect(w.on()).toEqual(['work', 'home']);
	});

	it('is the whole pool where the run can use no other', async () => {
		const w = world(['work'], () => done);
		const [login] = w.logins;
		if (login === undefined) throw new Error('the pool has a login');
		const told: [string, boolean][] = [];
		const signedOut = signedOutLogins(w.logins, ['work', 'gone'], (...one) => told.push(one));
		const ends = (got: Settled) =>
			onlyLogin((req) => Promise.resolve({ ...got, sessionId: req.sessionId }), login, signedOut);
		const starts: LoginStart[] = [];
		const req = { ...w.request('a-1'), onLogin: (start: LoginStart) => starts.push(start) };
		expect(await ends(done)(req)).toEqual({ ...done, sessionId: 'a-1', login: 'work' });
		// the login that was signed out from the start is told, for work an earlier run left there
		const gone = { name: 'gone', why: 'signedOut' };
		expect(starts).toEqual([{ session: 'a-1', login: 'work', held: [gone], said: false }]);
		expect(await ends(failed)(req)).toEqual({
			kind: 'signed-out',
			login: 'work',
			logins: ['work', 'gone'],
			sessionId: 'a-1'
		});
		expect(told).toEqual([['work', false]]);
	});
});
