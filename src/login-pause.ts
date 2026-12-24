// A Pause on a limit that is the Claude login's, stored once per login (docs/adr/0019): every run and every page on that login, in any repo, reads the same file, across restarts. Pure of Adapters, so `@nonameolsson/nightjar/run` reads it too. The daily limit's Pause is the repo's and is never stored here.
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { profileEnv } from './account.js';
import type { Env } from './git.js';
import {
	noResetWaitMs,
	WINDOW_MS,
	type LimitFacts,
	type LimitReading,
	type PauseData,
	type PauseWindow
} from './limit.js';
import { loadPersonConfig } from './person-config.js';

// The limits that belong to a login: Claude's usage limit, the Usage reserve kept on it, and paid overage past the plan.
export type LoginLimit = 'usage' | 'reserve' | 'overage';

// A login's Pause as the file holds it.
export interface LoginPause {
	readonly limit: LoginLimit;
	readonly window: PauseWindow | null;
	// how full the window was, in percent
	readonly fill: number | null;
	// the Usage reserve in percent, on a Pause on the reserve; a file from before Nightjar wrote it has none
	readonly reserve?: number;
	// true on a Pause on overage whose paid overage is itself used up or refused; a file from before Nightjar wrote it has none
	readonly overageUsedUp?: boolean;
	// the limit's own reset, an ISO time; null where it gave none
	readonly reset: string | null;
	// when the Pause is forgotten and a run goes on: the reset, else a look later (an ISO time)
	readonly until: string;
	// when a run stored it (an ISO time)
	readonly at: string;
}

// Where a login keeps its Pause: in the login's own config folder, so a login is one folder whoever reaches it. `profile` is a person's `profile` setting, which picks that folder as `--profile` does.
export function loginPausePath(env: Env, profile?: string): string {
	const folder =
		profileEnv(profile, env).CLAUDE_CONFIG_DIR ?? join(env.HOME ?? homedir(), '.claude');
	return join(resolve(folder), 'nightjar-pause.json');
}

// The login a reader (a page, a client) looks at, with no run to say: the person's own `profile`, else the terminal's, as a run with no `--profile` takes it. A config.json that does not read leaves the terminal's.
export function readerPausePath(env: Env): string {
	try {
		return loginPausePath(env, loadPersonConfig(env).profile);
	} catch {
		return loginPausePath(env);
	}
}

const isLimit = (value: unknown): value is LoginLimit =>
	value === 'usage' || value === 'reserve' || value === 'overage';

const iso = (value: unknown): string | null =>
	typeof value === 'string' && !Number.isNaN(Date.parse(value)) ? value : null;

// A Pause read from a file; null for anything that is not one, a file edited by hand never a fault.
function parse(value: unknown): LoginPause | null {
	if (typeof value !== 'object' || value === null) return null;
	const v: ReadonlyMap<string, unknown> = new Map(Object.entries(value));
	const limit = v.get('limit');
	const window = v.get('window');
	const fill = v.get('fill');
	const reserve = v.get('reserve');
	const until = iso(v.get('until'));
	if (!isLimit(limit) || until === null) return null;
	return {
		limit,
		window: window === 'fiveHour' || window === 'weekly' ? window : null,
		fill: typeof fill === 'number' ? fill : null,
		...(typeof reserve === 'number' ? { reserve } : {}),
		...(v.get('overageUsedUp') === true ? { overageUsedUp: true } : {}),
		reset: iso(v.get('reset')),
		until,
		at: iso(v.get('at')) ?? until
	};
}

// What a login's file holds, or null when it holds none; a Pause whose time has passed is no Pause and is not given.
function readFile(path: string, now: Date): LoginPause | null {
	let value: unknown;
	try {
		value = JSON.parse(readFileSync(path, 'utf8'));
	} catch {
		return null;
	}
	const pause = parse(value);
	return pause === null || Date.parse(pause.until) <= now.getTime() ? null : pause;
}

// The login's Pause that still holds at `now`, read from the file at `path`; null when there is none. It reads only.
export const readLoginPause = readFile;

// A login's store, which a run reads before it starts work and writes when a Session reached the limit.
export interface LoginPauses {
	readonly read: (now: Date) => LoginPause | null;
	// stores a Pause; one that ends sooner than the stored one that still holds is left out, so the longest stands. Of two that end together, one that a setting of the person's can end gives way to one it cannot (`outranks`).
	readonly write: (pause: LoginPause, now: Date) => void;
	// takes the file away once its Pause has passed
	readonly forget: (now: Date) => void;
	// takes the file away while it holds a Pause on `limit`, for a person whose new setting lets the run go on past it
	readonly lift: (now: Date, limit: 'reserve' | 'overage') => void;
}

// Whether `pause` takes the place of a `held` Pause that ends at the same time. One on the reserve gives way to Claude's own limit or paid overage, which no Usage reserve can end, and to a fuller reading of the window, which a lowered reserve is then judged by. One on overage that `useOverage` can end gives way to one it cannot: Claude's own limit, or paid overage itself used up.
const outranks = (pause: LoginPause, held: LoginPause): boolean => {
	if (held.limit === 'reserve') {
		return (
			pause.limit !== 'reserve' ||
			(pause.window === held.window && (pause.fill ?? 0) > (held.fill ?? 0))
		);
	}
	return (
		held.limit === 'overage' &&
		held.overageUsedUp !== true &&
		(pause.limit === 'usage' || pause.overageUsedUp === true)
	);
};

export function fileLoginPauses(path: string): LoginPauses {
	return {
		read: (now) => readFile(path, now),
		write: (pause, now) => {
			const held = readFile(path, now);
			const longer = held === null ? 1 : Date.parse(pause.until) - Date.parse(held.until);
			if (held !== null && (longer < 0 || (longer === 0 && !outranks(pause, held)))) return;
			mkdirSync(dirname(path), { recursive: true });
			const temp = `${path}.${String(process.pid)}.tmp`;
			writeFileSync(temp, `${JSON.stringify(pause, null, '\t')}\n`);
			renameSync(temp, path);
		},
		forget: (now) => {
			if (readFile(path, now) === null) rmSync(path, { force: true });
		},
		lift: (now, limit) => {
			if (readFile(path, now)?.limit === limit) rmSync(path, { force: true });
		}
	};
}

// The Pause to store for a Session that reached a limit: null for a Pause that is no login's (the daily limit's, or none). `resetsAt` is the limit's reset in epoch seconds; with none still ahead, the Pause lasts `lookMs`, as the run waits it out, but one on the Usage reserve its window's full length (`noResetWaitMs`).
export function loginPauseOf(
	pause: { readonly resetsAt?: number; readonly limit?: LimitFacts },
	now: Date,
	lookMs: number
): LoginPause | null {
	const facts = pause.limit;
	if (facts === undefined || !isLimit(facts.limit)) return null;
	const reset = pause.resetsAt === undefined ? null : new Date(pause.resetsAt * 1000);
	const ahead = reset !== null && reset.getTime() > now.getTime();
	return {
		limit: facts.limit,
		window: facts.window,
		fill: facts.fill,
		...(facts.reserve === undefined ? {} : { reserve: facts.reserve }),
		...(facts.overageUsedUp === true ? { overageUsedUp: true } : {}),
		reset: reset === null ? null : reset.toISOString(),
		until: (ahead ? reset : new Date(now.getTime() + noResetWaitMs(facts, lookMs))).toISOString(),
		at: now.toISOString()
	};
}

// The Pause the Usage reserve asks for, from a Session's latest reading of a window: once the window is as full as 100 minus the reserve, the run goes on at that window's reset (after the window's full length when the reading gave none). Null while the window has more than the reserve left, or a reading names no window or no fill.
export function reservePauseOf(
	reading: LimitReading,
	reserve: number,
	now: Date
): LoginPause | null {
	if (reading.window === null || reading.fill === null) return null;
	if (reading.fill < 100 - reserve) return null;
	return loginPauseOf(
		{
			...(reading.resetsAt === null ? {} : { resetsAt: reading.resetsAt }),
			limit: { limit: 'reserve', window: reading.window, fill: reading.fill, reserve }
		},
		now,
		WINDOW_MS[reading.window]
	);
}

// The Pause as the data its words are made from (`pauseWords`): it names no work, which belongs to one repo's run.
export const loginPauseData = (pause: LoginPause): PauseData => ({
	limit: pause.limit,
	window: pause.window,
	fill: pause.fill,
	...(pause.reserve === undefined ? {} : { reserve: pause.reserve }),
	...(pause.overageUsedUp === true ? { overageUsedUp: true } : {}),
	reset: pause.reset,
	work: null
});
