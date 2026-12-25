// A Claude login's stored Pause: where it lives, who reads it, and when it is forgotten (docs/adr/0019).
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { pauseWords } from './limit.js';
import {
	fileLoginPauses,
	loginPauseData,
	loginPauseOf,
	loginPausePath,
	readLoginPause,
	readerPausePath,
	reservePauseOf,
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
		expect(readerPausePath(env)).toBe('/srv/claude/nightjar-pause.json');
		mkdirSync(join(config, 'nightjar'));
		writeFileSync(join(config, 'nightjar', 'config.json'), '{ "profile": "work" }');
		expect(readerPausePath(env)).toBe('/home/ann/.claude-work/nightjar-pause.json');
		// a config.json that does not read leaves the terminal's login, never a fault
		writeFileSync(join(config, 'nightjar', 'config.json'), '{ "profile": ');
		expect(readerPausePath(env)).toBe('/srv/claude/nightjar-pause.json');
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
