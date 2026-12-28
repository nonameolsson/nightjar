import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as fc from 'fast-check';
import { afterAll, describe, expect, it } from 'vitest';
import { configFolder, profileEnv } from './account.js';
import { holds } from './fakes/property.js';
import { fileLoginPauses, loginPausePath, pauseOwner, readLoginPause } from './login-pause.js';
import type { PoolLogin } from './login-pool.js';
import { pooledSession, readingsFrom, runLogins, signedOutLogins } from './pool-session.js';
import { reservedSession } from './reserve.js';
import type { Session, SessionRequest, SessionResult, Settled } from './session.js';

const dir = mkdtempSync(join(tmpdir(), 'nightjar-pool-session-properties-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const START = Date.parse('2026-11-30T11:55:00.000Z');
const NAMES = ['default', 'work', 'spare'] as const;
const RESERVE = 20;

// when a limit resets, in minutes from now: not said, already past, or ahead
const reset = fc.constantFrom(null, -5, 0, 60, 300, 10_000);
// how a Session on a login ends, and how full it read the window before it did
const behaviour = fc.record({
	ends: fc.constantFrom('done', 'usage', 'overage', 'usedUp', 'signedOut'),
	reset,
	fill: fc.constantFrom(null, 50, 80, 100),
	readingReset: reset
});
const stored = fc.option(
	fc.record({
		limit: fc.constantFrom('usage' as const, 'reserve' as const, 'overage' as const),
		usedUp: fc.boolean(),
		lasts: fc.constantFrom(1, 60, 300, 10_000)
	}),
	{ freq: 1 }
);
const login = fc.record({
	stored,
	// one for each Session started on the login, the last again and again
	behaviours: fc.array(behaviour, { minLength: 1, maxLength: 4 })
});
const scenario = fc.record({
	logins: fc.array(login, { minLength: 2, maxLength: 3 }),
	useOverage: fc.boolean(),
	// one Session after another, each this many minutes after the one before
	sessions: fc.array(fc.constantFrom(0, 1, 90, 400, 20_000), { minLength: 1, maxLength: 4 })
});

let homes = 0;

describe('a Session on a Login pool, whatever its logins hold and however their Sessions end', () => {
	it('ends, starts on the first login that may take it, and leaves the Usage reserve alone', async () => {
		await holds(
			fc.property(scenario, async ({ logins: given, useOverage, sessions }) => {
				const env = { HOME: join(dir, String(homes++)) };
				let now = new Date(START);
				const at = (minutes: number) => new Date(now.getTime() + minutes * 60_000);
				const pool = given.map((_, i): PoolLogin => {
					const name = NAMES[i] ?? 'default';
					const own = profileEnv(name, env);
					return {
						name,
						env: own,
						folder: configFolder(own),
						said: null,
						account: { kind: 'known', email: `${name}@example.com`, organization: null },
						signedOut: null,
						sameAs: null
					};
				});
				pool.forEach((one, i) => {
					const pause = given[i]?.stored;
					if (pause == null) return;
					const until = at(pause.lasts).toISOString();
					fileLoginPauses(loginPausePath(one.env), pauseOwner(one.account, null)).write(
						{
							limit: pause.limit,
							window: 'fiveHour',
							fill: 100,
							...(pause.limit === 'overage' && pause.usedUp ? { overageUsedUp: true } : {}),
							reset: until,
							until,
							at: now.toISOString()
						},
						now
					);
				});

				const out = new Set<string>();
				// until when each login is past the Usage reserve, by the readings its Sessions gave
				const reservedUntil = new Map<string, number>();
				const held = (one: PoolLogin) => readLoginPause(loginPausePath(one.env), now);
				const usable = () => pool.filter((one) => !out.has(one.name));
				const spendable = (one: PoolLogin) => {
					const pause = held(one);
					return pause?.limit === 'overage' && pause.overageUsedUp !== true;
				};
				const starts = new Map<string, number>();
				let count = 0;
				const run: Session = (req): Promise<SessionResult> => {
					const one = pool.find((l) => l.folder === configFolder(req.env));
					if (one === undefined) throw new Error('a Session started on no login of the pool');
					count += 1;
					expect(count).toBeLessThan(60);
					expect(out.has(one.name)).toBe(false);
					expect(reservedUntil.get(one.name) ?? 0).toBeLessThanOrEqual(now.getTime());
					const free = usable().find((l) => held(l) === null);
					if (req.useOverage === true) {
						expect(useOverage).toBe(true);
						expect(free).toBeUndefined();
						expect(one).toBe(usable().find(spendable));
					} else expect(one).toBe(free);

					const list = given[pool.indexOf(one)]?.behaviours ?? [];
					const n = starts.get(one.name) ?? 0;
					starts.set(one.name, n + 1);
					const does = list[Math.min(n, list.length - 1)];
					if (does === undefined) throw new Error('no behaviour');
					const epoch = (minutes: number | null) =>
						minutes === null ? null : at(minutes).getTime() / 1000;
					if (does.fill !== null) {
						req.onReading?.({
							window: 'fiveHour',
							fill: does.fill,
							resetsAt: epoch(does.readingReset)
						});
						if (does.fill >= 100 - RESERVE) {
							const ahead = does.readingReset !== null && does.readingReset > 0;
							const until = at(ahead ? (does.readingReset ?? 0) : 300).getTime();
							reservedUntil.set(one.name, Math.max(until, reservedUntil.get(one.name) ?? 0));
						}
					}
					const limited: Settled = {
						kind: 'rate-limited',
						limit: does.ends === 'usage' ? 'usage' : 'overage',
						window: 'fiveHour',
						fill: 100,
						resetsAt: epoch(does.reset),
						...(does.ends === 'usedUp' ? { overageUsedUp: true as const } : {})
					};
					if (does.ends === 'signedOut') out.add(one.name);
					const settled: Settled =
						does.ends === 'signedOut'
							? { kind: 'signed-out' }
							: does.ends === 'done' || (does.ends === 'overage' && req.useOverage === true)
								? { kind: 'done', costUsd: 1, output: {} }
								: limited;
					return Promise.resolve({ ...settled, sessionId: req.resume ?? req.sessionId });
				};

				const ran = runLogins(pool, () => undefined);
				const session = pooledSession(
					ran.map((l) => ({
						login: l,
						session: reservedSession(readingsFrom(run, l), {
							reserve: () => RESERVE,
							login: l.pauses,
							now: () => now,
							say: () => undefined
						})
					})),
					{
						signedOut: signedOutLogins(
							ran,
							pool.map((l) => l.name),
							() => undefined
						),
						now: () => now,
						pauseMs: () => 30 * 60_000,
						say: () => undefined,
						resumable: () => true,
						useOverage: () => useOverage,
						onOverage: () => undefined,
						offOverage: () => undefined
					}
				);
				const request = (id: string): SessionRequest => ({
					cwd: dir,
					prompt: 'Build it.',
					schema: { type: 'object' },
					tools: [],
					settings: {},
					budgetUsd: 5,
					minutes: 60,
					sessionId: id,
					log: join(dir, `${id}.jsonl`),
					allowApiKey: false,
					env
				});
				for (const [i, after] of sessions.entries()) {
					now = at(after);
					count = 0;
					const got = await session(request(`s${String(i)}`));
					if (got.kind === 'signed-out') expect(usable()).toEqual([]);
					if (got.kind === 'rate-limited') {
						// no login is free, and the run waits for the first of those left to be
						const ends = usable().map((l) => Date.parse(held(l)?.until ?? ''));
						expect(got.resetsAt).toBe(Math.min(...ends) / 1000);
						if (useOverage) expect(usable().filter(spendable)).toEqual([]);
					}
				}
			}),
			1_000,
			100
		);
	});
});
