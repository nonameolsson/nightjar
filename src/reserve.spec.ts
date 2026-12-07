// The Usage reserve held to a Session's own limit events: what it stores, and the Session it will not start (docs/adr/0019).
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { LimitReading } from './limit.js';
import { fileLoginPauses, type LoginPause, type LoginPauses } from './login-pause.js';
import { reservedSession } from './reserve.js';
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
	reserve = 20,
	say: (line: string) => void = () => undefined
) {
	clock.at = start;
	return reservedSession(run, { reserve, login, now: () => clock.at, say });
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
		// the Pause stands from the first reading that reached it; a later one for the same reset leaves it
		const { run } = reading([weekly(50), weekly(80), weekly(81)]);
		expect(await reserved(run, login)(request())).toEqual(DONE);
		expect(login.read(start)).toEqual<LoginPause>({
			limit: 'reserve',
			window: 'weekly',
			fill: 80,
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
			forget: () => undefined
		};
		const { run } = reading([weekly(95)]);
		expect(await reserved(run, broken, 20, (l) => lines.push(l))(request())).toEqual(DONE);
		expect(lines).toEqual([
			"could not store the pause for the Claude login's other runs: disk full"
		]);
	});
});
