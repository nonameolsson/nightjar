// The Usage reserve held to a Session's own limit events: what it stores, and the Session it will not start (docs/adr/0019).
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { LimitReading } from './limit.js';
import {
	fileLoginPauses,
	readLoginPause,
	type LoginPause,
	type LoginPauses
} from './login-pause.js';
import { liftOverage, liftPauses, liftReserve, reservedSession } from './reserve.js';
import type { Session, SessionRequest, SessionResult } from './session.js';

const folders: string[] = [];
afterEach(() => {
	for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true });
});
const store = () => {
	const folder = mkdtempSync(join(tmpdir(), 'nightjar-reserve-'));
	folders.push(folder);
	return fileLoginPauses(join(folder, 'nightjar-pause.json'));
};

const start = new Date('2026-11-30T11:55:00.000Z');
const clock = { at: start };
const later = (minutes: number) => new Date(start.getTime() + minutes * 60_000);
const WEEK_RESET = later(3000).getTime() / 1000;

const request = (over: Partial<SessionRequest> = {}): SessionRequest => ({
	cwd: '.',
	prompt: 'build it',
	schema: {},
	tools: [],
	settings: {},
	budgetUsd: 15,
	minutes: 60,
	sessionId: 'new-session',
	log: 'unused',
	allowApiKey: false,
	env: {},
	...over
});

const DONE: SessionResult = {
	kind: 'done',
	costUsd: 1,
	output: {},
	sessionId: 'new-session'
};

// A Session that reads the given readings, one after another, as its limit events come in, then is done; `started` counts the Sessions that ran.
function reading(readings: LimitReading[]) {
	const seen = { started: 0 };
	const run: Session = (req) => {
		seen.started += 1;
		for (const r of readings) req.onReading?.(r);
		return Promise.resolve(DONE);
	};
	return { run, seen };
}

const weekly = (fill: number, resetsAt: number | null = WEEK_RESET): LimitReading => ({
	window: 'weekly',
	fill,
	resetsAt
});

function reserved(
	run: Session,
	login: LoginPauses,
	reserve: number | undefined = 20,
	say: (line: string) => void = () => undefined
) {
	clock.at = start;
	return reservedSession(run, { reserve: () => reserve, login, now: () => clock.at, say });
}

describe('reservedSession', () => {
	it('stores nothing while every window has more than the reserve left, and lets the Session end as it does', async () => {
		const login = store();
		const { run, seen } = reading([weekly(40), { window: 'fiveHour', fill: 79, resetsAt: 1 }]);
		expect(await reserved(run, login)(request())).toEqual(DONE);
		expect(seen.started).toBe(1);
		expect(login.read(start)).toBeNull();
	});

	it("stores a Pause on the reserve until the window's reset once a reading reaches 100 minus the reserve, and the Session that read it finishes", async () => {
		const login = store();
		// the Pause stands from the first reading that reached it, and holds the fullest one, which a lowered reserve is judged by
		const { run } = reading([weekly(50), weekly(80), weekly(82), weekly(81)]);
		expect(await reserved(run, login)(request())).toEqual(DONE);
		expect(login.read(start)).toEqual<LoginPause>({
			limit: 'reserve',
			window: 'weekly',
			fill: 82,
			reserve: 20,
			reset: new Date(WEEK_RESET * 1000).toISOString(),
			until: new Date(WEEK_RESET * 1000).toISOString(),
			at: start.toISOString()
		});
	});

	it('holds one number for the five-hour and the weekly window: the first reached pauses', async () => {
		const login = store();
		const fiveHourReset = later(120).getTime() / 1000;
		const { run } = reading([
			weekly(60),
			{ window: 'fiveHour', fill: 80, resetsAt: fiveHourReset }
		]);
		await reserved(run, login)(request());
		expect(login.read(start)).toMatchObject({
			limit: 'reserve',
			window: 'fiveHour',
			fill: 80,
			until: new Date(fiveHourReset * 1000).toISOString()
		});
	});

	it('starts no Session while a Pause on the reserve holds, and says which window, how full and what is kept', async () => {
		const login = store();
		await reserved(reading([weekly(85)]).run, login)(request());
		const { run, seen } = reading([]);
		const got = await reserved(run, login)(request({ sessionId: 'again' }));
		expect(seen.started).toBe(0);
		expect(got).toEqual({
			kind: 'rate-limited',
			limit: 'reserve',
			window: 'weekly',
			fill: 85,
			reserve: 20,
			resetsAt: WEEK_RESET,
			sessionId: 'again'
		});
	});

	it('names the Session it was to resume when it refuses one', async () => {
		const login = store();
		await reserved(reading([weekly(85)]).run, login)(request());
		const got = await reserved(reading([]).run, login)(request({ sessionId: 'x', resume: 'cut' }));
		expect(got.sessionId).toBe('cut');
	});

	it('starts a Session again once the window has reset', async () => {
		const login = store();
		await reserved(reading([weekly(85)]).run, login)(request());
		const { run, seen } = reading([]);
		const session = reserved(run, login);
		clock.at = later(3001);
		expect(await session(request())).toEqual(DONE);
		expect(seen.started).toBe(1);
	});

	it("starts a Session while the login holds a Pause on Claude's usage limit, which is the limit's to refuse, not the reserve's", async () => {
		const login = store();
		login.write(
			{
				limit: 'usage',
				window: 'fiveHour',
				fill: 100,
				reset: later(60).toISOString(),
				until: later(60).toISOString(),
				at: start.toISOString()
			},
			start
		);
		const { run, seen } = reading([]);
		expect(await reserved(run, login)(request())).toEqual(DONE);
		expect(seen.started).toBe(1);
	});

	it("waits out the window's full length when the reading gave no reset, and keeps the reading of a caller who asked for it too", async () => {
		const login = store();
		const told: LimitReading[] = [];
		const { run } = reading([weekly(90, null)]);
		await reserved(run, login)(request({ onReading: (r) => told.push(r) }));
		expect(told).toEqual([weekly(90, null)]);
		// a week on, not a look later: a look would start a Session that spends the reserve
		expect(login.read(start)?.until).toBe(later(7 * 24 * 60).toISOString());
	});

	it('says a store that cannot be written and goes on with the Session', async () => {
		const lines: string[] = [];
		const broken: LoginPauses = {
			read: () => null,
			write: () => {
				throw new Error('disk full');
			},
			forget: () => undefined,
			lift: () => undefined
		};
		const { run } = reading([weekly(95)]);
		expect(await reserved(run, broken, 20, (l) => lines.push(l))(request())).toEqual(DONE);
		expect(lines).toEqual([
			"could not store the pause for the Claude login's other runs: disk full"
		]);
	});

	it('judges each reading by the reserve as it is then: none kept stores nothing, one set while the Session runs counts from its next reading', async () => {
		const login = store();
		let reserve: number | undefined;
		const run: Session = (req) => {
			req.onReading?.(weekly(90));
			expect(login.read(start)).toBeNull();
			reserve = 20;
			req.onReading?.(weekly(91));
			return Promise.resolve(DONE);
		};
		const session = reservedSession(run, {
			reserve: () => reserve,
			login,
			now: () => start,
			say: () => undefined
		});
		expect(await session(request())).toEqual(DONE);
		expect(login.read(start)).toMatchObject({ limit: 'reserve', fill: 91, reserve: 20 });
	});
});

describe("another account's Pause on the reserve", () => {
	const known = (email: string) => ({ kind: 'account', email, organization: 'Acme' }) as const;
	const stored = async () => {
		const folder = mkdtempSync(join(tmpdir(), 'nightjar-reserve-'));
		folders.push(folder);
		const path = join(folder, 'nightjar-pause.json');
		await reserved(reading([weekly(85)]).run, fileLoginPauses(path, known('ann@x.io')))(request());
		return path;
	};

	it('starts a Session, is not lifted, and gives way to the reserve of the account that reached it', async () => {
		const path = await stored();
		const own = fileLoginPauses(path, known('bob@x.io'));
		liftReserve(undefined, { login: own, now: () => start, say: () => undefined });
		expect(readLoginPause(path, start)).toMatchObject({ owner: known('ann@x.io'), fill: 85 });
		const { run, seen } = reading([weekly(81, later(60).getTime() / 1000)]);
		await reserved(run, own)(request());
		expect(seen.started).toBe(1);
		expect(readLoginPause(path, start)).toMatchObject({ owner: known('bob@x.io'), fill: 81 });
	});

	it('starts no Session on a saved token, which may be the same account', async () => {
		const token = { kind: 'token', fingerprint: 'abc123' } as const;
		const { run, seen } = reading([]);
		const got = await reserved(run, fileLoginPauses(await stored(), token))(request());
		expect(seen.started).toBe(0);
		expect(got).toMatchObject({ kind: 'rate-limited', limit: 'reserve' });
	});
});

describe('liftReserve', () => {
	const at = { now: () => start, say: () => undefined };
	const held = async () => {
		const login = store();
		await reserved(reading([weekly(85)]).run, login)(request());
		return login;
	};

	it('ends the Pause once the window has room under the new reserve, or none is kept, and a Session starts again', async () => {
		for (const reserve of [14, 0, undefined]) {
			const login = await held();
			liftReserve(reserve, { login, ...at });
			expect(login.read(start), String(reserve)).toBeNull();
			const { run, seen } = reading([]);
			await reserved(run, login, reserve)(request());
			expect(seen.started).toBe(1);
		}
	});

	it('leaves the Pause while the window is still as full as the new reserve allows', async () => {
		const login = await held();
		for (const reserve of [15, 20, 50]) liftReserve(reserve, { login, ...at });
		expect(login.read(start)).toMatchObject({ limit: 'reserve', fill: 85 });
	});

	it("leaves a Pause on Claude's own usage limit or on paid overage, whatever the reserve", () => {
		for (const limit of ['usage', 'overage'] as const) {
			const login = store();
			const until = later(60).toISOString();
			login.write(
				{ limit, window: 'fiveHour', fill: 100, reset: until, until, at: start.toISOString() },
				start
			);
			liftReserve(undefined, { login, ...at });
			expect(login.read(start)?.limit).toBe(limit);
		}
	});

	it('says a store that cannot be changed, and the Pause holds', async () => {
		const login = await held();
		const lines: string[] = [];
		const lift = () => {
			throw new Error('disk full');
		};
		liftReserve(0, { login: { ...login, lift }, now: at.now, say: (l) => lines.push(l) });
		expect(lines).toEqual([
			"could not end the Claude login's pause on your Usage reserve: disk full"
		]);
	});
});

describe('liftOverage', () => {
	const at = { now: () => start, say: () => undefined };
	const held = (limit: LoginPause['limit'], overageUsedUp?: boolean) => {
		const login = store();
		const until = later(60).toISOString();
		login.write(
			{
				limit,
				window: 'fiveHour',
				fill: 100,
				...(overageUsedUp === true ? { overageUsedUp } : {}),
				reset: until,
				until,
				at: start.toISOString()
			},
			start
		);
		return login;
	};

	it('ends a Pause on paid overage once useOverage is true, and not before', () => {
		const login = held('overage');
		for (const useOverage of [undefined, false]) liftOverage(useOverage, { login, ...at });
		expect(login.read(start)?.limit).toBe('overage');
		liftOverage(true, { login, ...at });
		expect(login.read(start)).toBeNull();
	});

	it("leaves a Pause on overage that is itself used up, on Claude's own limit or on the reserve", () => {
		for (const [limit, usedUp] of [['overage', true], ['usage'], ['reserve']] as const) {
			const login = held(limit, usedUp);
			liftOverage(true, { login, ...at });
			expect(login.read(start)?.limit).toBe(limit);
		}
	});

	it('says a store that cannot be changed, and the Pause holds', () => {
		const login = held('overage');
		const lines: string[] = [];
		const lift = () => {
			throw new Error('disk full');
		};
		liftOverage(true, { login: { ...login, lift }, now: at.now, say: (l) => lines.push(l) });
		expect(lines).toEqual(["could not end the Claude login's pause on paid overage: disk full"]);
	});
});

describe('liftPauses', () => {
	const at = { now: () => start, say: () => undefined };
	const held = (limit: LoginPause['limit'], fill: number) => {
		const login = store();
		const until = later(60).toISOString();
		login.write(
			{ limit, window: 'fiveHour', fill, reset: until, until, at: start.toISOString() },
			start
		);
		return login;
	};

	it('ends a Pause on paid overage of a run on one login, and leaves each on a Login pool, whether or not a login is free', () => {
		const settings = { usageReserve: 20, useOverage: true };
		const only = held('overage', 100);
		liftPauses([only], settings, at);
		expect(only.read(start)).toBeNull();
		for (const other of [store(), held('usage', 100), held('overage', 100)]) {
			const work = held('overage', 100);
			const before = other.read(start);
			liftPauses([work, other], settings, at);
			expect(work.read(start)?.limit).toBe('overage');
			expect(other.read(start)).toEqual(before);
		}
	});

	it('ends each login’s Pause on the reserve that a lowered reserve leaves room under', () => {
		const logins = [held('reserve', 85), held('reserve', 95)];
		liftPauses(logins, { usageReserve: 10 }, at);
		expect(logins.map((login) => login.read(start)?.fill)).toEqual([undefined, 95]);
	});
});
