// Your settings as a run that is going holds them (docs/adr/0067): what it takes up, what waits for a restart, the flags over both, and a file that does not load.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { memorySpend } from './fakes/spend.js';
import { fileLoginPauses, poolPauses, type LoginPause } from './login-pause.js';
import { leavesRoom, liveSettings, SETTINGS_LOOK_MS, watchSettings } from './live-settings.js';
import { PERSON_DEFAULTS, type PersonConfig, type PersonKey } from './person-config.js';
import { liftPauses, liftReserve } from './reserve.js';

// The settings of a run that started with `start`, over a file a spec writes and breaks.
function world(
	start: Partial<PersonConfig> = {},
	flags: { readonly parallel?: number; readonly pollSeconds?: number } = {}
) {
	const first: PersonConfig = { ...PERSON_DEFAULTS, ...start };
	let read = (): PersonConfig | null => first;
	const lines: string[] = [];
	const told: (readonly PersonKey[])[] = [];
	const settings = liveSettings({
		start: first,
		read: () => read(),
		say: (line) => lines.push(line),
		flags
	});
	settings.onChange((keys) => told.push(keys));
	return {
		settings,
		lines,
		told,
		// the file holds `next`, or is gone, and the run looks
		write: (next: Partial<PersonConfig> | null) => {
			read = () => (next === null ? null : { ...PERSON_DEFAULTS, ...next });
			settings.reread();
		},
		breaks: (why: string) => {
			read = () => {
				throw new Error(why);
			};
			settings.reread();
		}
	};
}

describe('liveSettings', () => {
	it('takes up a changed limit and pace, says each once, and tells who listens which keys changed', () => {
		const w = world({ usageReserve: 20 });
		const next = {
			dailyUsd: 80,
			useOverage: true,
			parallel: 2,
			pollSeconds: 60,
			pauseMinutes: 5,
			backoffSeconds: 10
		};
		w.write(next);
		expect(w.settings.inForce()).toEqual({ ...PERSON_DEFAULTS, ...next });
		expect(w.told).toEqual([
			[
				'dailyUsd',
				'usageReserve',
				'useOverage',
				'parallel',
				'pollSeconds',
				'pauseMinutes',
				'backoffSeconds'
			]
		]);
		expect(w.lines).toHaveLength(1);
		expect(w.lines[0]).toContain(
			'your settings changed: dailyUsd 60 → 80, usageReserve 20 → not set'
		);
		w.settings.reread();
		expect(w.lines).toHaveLength(1);
		expect(w.told).toHaveLength(1);
	});

	it.each([
		['assignee', { assignee: 'zed' }],
		['profile', { profile: 'work' }],
		['parallelChecks', { parallelChecks: 5 }],
		['app', { app: { id: 2, keyFile: '/home/ann/other.pem' } }]
	] as const)(
		'changes nothing for a changed %s, and says once that it counts after a restart',
		(key, changed) => {
			const start = {
				assignee: 'ann',
				profile: 'default',
				app: { id: 1, keyFile: '/home/ann/app.pem' }
			};
			const w = world(start);
			w.write({ ...start, ...changed });
			w.settings.reread();
			expect(w.settings.inForce()).toEqual({ ...PERSON_DEFAULTS, ...start });
			expect(w.told).toEqual([]);
			expect(w.lines).toEqual([
				`${key} changed in your settings; it counts after a restart of this run`
			]);
			// put back, then changed again, it is said again
			w.write(start);
			w.write({ ...start, ...changed });
			expect(w.lines).toHaveLength(2);
		}
	);

	it('keeps the Login pool it started with, and says once that a changed one, its order included, counts after a restart', () => {
		const start = { profiles: ['work', 'default'] };
		const w = world(start);
		w.write({ profiles: ['work', 'default'] });
		expect(w.lines).toEqual([]);
		w.write({ profiles: ['default', 'work'] });
		w.settings.reread();
		expect(w.settings.inForce()).toEqual({ ...PERSON_DEFAULTS, ...start });
		expect(w.told).toEqual([]);
		expect(w.lines).toEqual([
			'profiles changed in your settings; it counts after a restart of this run'
		]);
	});

	it('says nothing of a key only the page reads', () => {
		const w = world();
		w.write({ stuckMinutes: 5, costlyShare: 0.5 });
		expect(w.lines).toEqual([]);
		expect(w.told).toEqual([]);
	});

	it('keeps --parallel and --poll over the file, whatever it says later', () => {
		const w = world({ parallel: 1 }, { parallel: 3, pollSeconds: 45 });
		expect(w.settings.inForce()).toMatchObject({ parallel: 3, pollSeconds: 45 });
		w.write({ parallel: 2, pollSeconds: 600, dailyUsd: 70 });
		expect(w.settings.inForce()).toMatchObject({ parallel: 3, pollSeconds: 45, dailyUsd: 70 });
		expect(w.told).toEqual([['dailyUsd']]);
	});

	it('keeps the last good settings while the file does not load, says the fault once and again only when it changes, and that it loads again', () => {
		const w = world();
		w.write({ dailyUsd: 80 });
		w.lines.length = 0;
		w.breaks('config.json: dailyUsd: a dollar amount above 0\nconfig.json: Unrecognized key: "x"');
		w.settings.reread();
		const fault =
			'config.json: dailyUsd: a dollar amount above 0; config.json: Unrecognized key: "x"';
		expect(w.settings.fault()).toBe(fault);
		expect(w.settings.inForce().dailyUsd).toBe(80);
		expect(w.lines).toEqual([
			`your settings do not load, so the last ones that did stay in force: ${fault}`
		]);
		w.breaks('config.json is not JSON');
		expect(w.lines).toHaveLength(2);
		expect(w.lines[1]).toContain('config.json is not JSON');
		// the same settings as before it broke: no value changed, and who listens hears that the fault is gone
		w.told.length = 0;
		w.write({ dailyUsd: 80 });
		expect(w.settings.fault()).toBeNull();
		expect(w.told).toEqual([[]]);
		expect(w.lines.slice(2)).toEqual(['your settings load again']);
	});

	it('takes a file that is gone as the defaults only on the second look in a row, as an editor may write it anew between the two', () => {
		const w = world({ dailyUsd: 80 });
		w.write(null);
		expect(w.settings.inForce().dailyUsd).toBe(80);
		w.write({ dailyUsd: 90 });
		w.write(null);
		expect(w.settings.inForce().dailyUsd).toBe(90);
		w.settings.reread();
		expect(w.settings.inForce()).toEqual(PERSON_DEFAULTS);
	});

	it('tells a listener no more once it is removed', () => {
		const w = world();
		const heard = vi.fn();
		const off = w.settings.onChange(heard);
		w.write({ dailyUsd: 70 });
		off();
		w.write({ dailyUsd: 80 });
		expect(heard).toHaveBeenCalledTimes(1);
	});
});

describe('watchSettings', () => {
	beforeEach(() => void vi.useFakeTimers());
	afterEach(() => void vi.useRealTimers());

	it('looks again on each interval, after a look that failed too, until it is stopped', () => {
		const reread = vi.fn(() => {
			throw new Error('disk gone');
		});
		const stop = watchSettings({ reread });
		vi.advanceTimersByTime(SETTINGS_LOOK_MS * 2);
		expect(reread).toHaveBeenCalledTimes(2);
		stop();
		vi.advanceTimersByTime(SETTINGS_LOOK_MS * 2);
		expect(reread).toHaveBeenCalledTimes(2);
	});
});

describe('leavesRoom', () => {
	const now = new Date(2026, 9, 30, 9);
	const spend = memorySpend();
	spend.record({
		at: now.toISOString(),
		repo: 'o/app',
		feature: '1',
		ticket: null,
		branch: 'factory/1-a',
		step: 'build',
		session: 's',
		costUsd: 60,
		outcome: 'built'
	});
	const holding = (limit: LoginPause['limit'] | null) => ({
		read: () =>
			limit === null
				? null
				: {
						limit,
						window: 'weekly' as const,
						fill: 90,
						reset: null,
						until: now.toISOString(),
						at: now.toISOString()
					}
	});
	const room = (
		limit: 'daily' | 'usage' | 'reserve' | 'overage',
		dailyUsd = 60,
		held: LoginPause['limit'] | null = null
	) => leavesRoom({ limit }, { now, dailyUsd, spend, login: holding(held), lift: () => undefined });

	it('has room past the Daily limit once a Session may start under it: at least a dollar over what is spent', () => {
		expect([40, 60, 60.5, 61, 80].map((dailyUsd) => room('daily', dailyUsd))).toEqual([
			false,
			false,
			false,
			true,
			true
		]);
	});

	it('has room past the Usage reserve once the login no longer holds a Pause on it', () => {
		expect(room('reserve', 60, 'reserve')).toBe(false);
		expect(room('reserve', 60, null)).toBe(true);
	});

	it('has room past a Login pool’s Pause once any of its logins is free, and never past the Daily limit by one', () => {
		const pooled = (limit: LoginPause['limit'] | 'daily', held: LoginPause['limit'] | null) =>
			leavesRoom(
				{ limit },
				{
					now,
					dailyUsd: 60,
					spend,
					login: { ...holding(held), pooled: true },
					lift: () => undefined
				}
			);
		expect([pooled('usage', null), pooled('usage', 'reserve')]).toEqual([true, false]);
		expect(pooled('daily', null)).toBe(false);
	});

	it('has room past a Login pool’s Pause once useOverage is on and a login can spend paid overage, and lifts no login’s Pause for it', () => {
		const folder = mkdtempSync(join(tmpdir(), 'nightjar-live-settings-'));
		try {
			const until = new Date(now.getTime() + 3_600_000).toISOString();
			const logins = (['usage', 'overage'] as const).map((limit) => {
				const pauses = fileLoginPauses(join(folder, limit, 'nightjar-pause.json'));
				const at = now.toISOString();
				pauses.write({ limit, window: 'fiveHour', fill: 100, reset: until, until, at }, now);
				return { name: limit, pauses };
			});
			const stores = logins.map((login) => login.pauses);
			const room = (useOverage: boolean) =>
				leavesRoom(
					{ limit: 'usage' },
					{
						now,
						dailyUsd: 60,
						useOverage,
						spend,
						login: poolPauses(logins, () => useOverage),
						lift: () => liftPauses(stores, { useOverage }, { now: () => now, say: () => undefined })
					}
				);
			expect([room(false), room(true)]).toEqual([false, true]);
			expect(stores.map((store) => store.read(now)?.limit)).toEqual(['usage', 'overage']);
		} finally {
			rmSync(folder, { recursive: true, force: true });
		}
	});

	it('has room past a Pause on the old reserve that a build refused before the change stored again as it ended', () => {
		const folder = mkdtempSync(join(tmpdir(), 'nightjar-live-settings-'));
		try {
			const login = fileLoginPauses(join(folder, 'nightjar-pause.json'));
			const until = new Date(now.getTime() + 60 * 60_000).toISOString();
			const old = {
				limit: 'reserve',
				window: 'weekly',
				fill: 85,
				reserve: 20,
				reset: until,
				until,
				at: now.toISOString()
			} as const;
			const roomUnder = (reserve: number) => {
				const lift = () => liftReserve(reserve, { login, now: () => now, say: () => undefined });
				// the reserve changed, and then the build that was refused under the old one ended
				lift();
				login.write(old, now);
				return leavesRoom({ limit: 'reserve' }, { now, dailyUsd: 60, spend, login, lift });
			};
			expect(roomUnder(15)).toBe(false);
			expect(roomUnder(10)).toBe(true);
			expect(login.read(now)).toBeNull();
		} finally {
			rmSync(folder, { recursive: true, force: true });
		}
	});

	it("counts another account's Pause on the reserve as none of the run's, and leaves its file", () => {
		const folder = mkdtempSync(join(tmpdir(), 'nightjar-live-settings-'));
		try {
			const path = join(folder, 'nightjar-pause.json');
			const of = (email: string) =>
				fileLoginPauses(path, { kind: 'account', email, organization: null });
			const until = new Date(now.getTime() + 60 * 60_000).toISOString();
			of('ann@x.io').write(
				{ limit: 'reserve', window: 'weekly', fill: 85, reset: until, until, at: until },
				now
			);
			const room = (login: ReturnType<typeof of>) => {
				const lift = () => liftReserve(20, { login, now: () => now, say: () => undefined });
				return leavesRoom({ limit: 'reserve' }, { now, dailyUsd: 60, spend, login, lift });
			};
			expect(room(of('bob@x.io'))).toBe(true);
			expect(room(of('ann@x.io'))).toBe(false);
		} finally {
			rmSync(folder, { recursive: true, force: true });
		}
	});

	it('has room past a Pause on paid overage once useOverage is on and the login no longer holds it, unless the overage is used up', () => {
		const overage = (
			useOverage: boolean,
			held: LoginPause['limit'] | null = null,
			overageUsedUp?: boolean
		) =>
			leavesRoom(
				{ limit: 'overage', ...(overageUsedUp === true ? { overageUsedUp } : {}) },
				{
					now,
					dailyUsd: 60,
					useOverage,
					spend,
					login: holding(held),
					lift: () => undefined
				}
			);
		expect(overage(false)).toBe(false);
		expect(overage(true)).toBe(true);
		expect(overage(true, 'overage')).toBe(false);
		expect(overage(true, null, true)).toBe(false);
	});

	it("never ends a Pause on Claude's own usage limit", () => {
		expect(room('usage', 1000)).toBe(false);
	});
});
