// Your settings as a run that is going holds them (docs/adr/0067): a --watch run rereads the person's config.json, takes up the limits and the pace, and keeps the last good values while the file does not load.
import type { LimitFacts } from './limit.js';
import type { LoginPauses } from './login-pause.js';
import {
	PERSON_DEFAULTS,
	PERSON_KEYS,
	slotsFor,
	type PersonConfig,
	type PersonKey
} from './person-config.js';
import { why } from './say.js';
import type { Spend } from './spend.js';

// The keys a run takes up while it goes.
export const TAKEN_UP = [
	'dailyUsd',
	'usageReserve',
	'useOverage',
	'parallel',
	'parallelChecks',
	'pollSeconds',
	'pauseMinutes',
	'backoffSeconds'
] as const satisfies readonly PersonKey[];

// The keys only the page reads, on each load of its own, so a change of one is nothing to a run.
const PAGE_ONLY: readonly PersonKey[] = ['stuckMinutes', 'costlyShare'];

// Every other key counts after a restart; a key added to the schema is one until TAKEN_UP names it, so a run never passes over it in silence.
const isTakenUp = new Set<PersonKey>(TAKEN_UP);
const AFTER_RESTART = PERSON_KEYS.map((k) => k.key).filter(
	(key) => !isTakenUp.has(key) && !PAGE_ONLY.includes(key)
);

export interface LiveSettings {
	// the values the run goes by now: the file's last good ones, under the command line's
	readonly inForce: () => PersonConfig;
	// why the file does not load, in one line, for as long as it does not; else null
	readonly fault: () => string | null;
	// reads the file again and takes up what changed
	readonly reread: () => void;
	// registers a listener for a change of the values in force or of the fault, and returns the call that removes it; `keys` are the values that changed, none when only the fault did
	readonly onChange: (listener: (keys: readonly PersonKey[]) => void) => () => void;
}

export interface LiveSettingsOptions {
	// the settings the run started with
	readonly start: PersonConfig;
	// reads the file now, as `rereadPersonConfig` does: null where there is none, a fault where it does not load
	readonly read: () => PersonConfig | null;
	readonly say: (line: string) => void;
	// `--parallel` and `--poll`, which win over the file for as long as the run lasts
	readonly flags?: { readonly parallel?: number; readonly pollSeconds?: number };
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

const valueText = (value: unknown) => (value === undefined ? 'not set' : JSON.stringify(value));

export function liveSettings(o: LiveSettingsOptions): LiveSettings {
	const { flags = {}, say } = o;
	// `from`'s limits and pace, with the command line's over them; its other keys stay the start's
	const taken = (from: PersonConfig): PersonConfig => {
		const { usageReserve, useOverage, pauseMinutes, backoffSeconds } = from;
		const { app, assignee, profile, profiles } = o.start;
		return {
			dailyUsd: from.dailyUsd,
			pollSeconds: flags.pollSeconds ?? from.pollSeconds,
			parallel: slotsFor(flags.parallel, from),
			parallelChecks: from.parallelChecks,
			stuckMinutes: from.stuckMinutes,
			costlyShare: from.costlyShare,
			...(app === undefined ? {} : { app }),
			...(assignee === undefined ? {} : { assignee }),
			...(profile === undefined ? {} : { profile }),
			...(profiles === undefined ? {} : { profiles }),
			...(usageReserve === undefined ? {} : { usageReserve }),
			...(useOverage === undefined ? {} : { useOverage }),
			...(pauseMinutes === undefined ? {} : { pauseMinutes }),
			...(backoffSeconds === undefined ? {} : { backoffSeconds })
		};
	};
	let inForce = taken(o.start);
	let fault: string | null = null;
	// an editor may take the file away and write it anew, so one look that finds none is not yet a file a person removed
	let gone = false;
	// the keys the run said count after a restart, until the file holds the start's value again
	const told = new Set<PersonKey>();
	const listeners = new Set<(keys: readonly PersonKey[]) => void>();
	const tell = (keys: readonly PersonKey[]) => {
		for (const listener of [...listeners]) listener(keys);
	};

	// the file now, or null where this look takes nothing from it
	const look = (): PersonConfig | null => {
		const got = o.read();
		if (got !== null) {
			gone = false;
			return got;
		}
		if (gone) return PERSON_DEFAULTS;
		gone = true;
		return null;
	};

	const reread = () => {
		let next: PersonConfig | null;
		try {
			next = look();
		} catch (error) {
			const found = why(error).replaceAll('\n', '; ');
			if (found === fault) return;
			fault = found;
			say(`your settings do not load, so the last ones that did stay in force: ${found}`);
			tell([]);
			return;
		}
		if (next === null) return;
		const file = next;
		const mended = fault !== null;
		fault = null;
		if (mended) say('your settings load again');
		for (const key of AFTER_RESTART) {
			if (same(file[key], o.start[key])) told.delete(key);
			else if (!told.has(key)) {
				told.add(key);
				say(`${key} changed in your settings; it counts after a restart of this run`);
			}
		}
		const before = inForce;
		const now = taken(file);
		const changed = TAKEN_UP.filter((key) => !same(before[key], now[key]));
		if (changed.length > 0) {
			inForce = now;
			const each = changed.map((k) => `${k} ${valueText(before[k])} → ${valueText(now[k])}`);
			say(`your settings changed: ${each.join(', ')}`);
		}
		if (mended || changed.length > 0) tell(changed);
	};

	return {
		inForce: () => inForce,
		fault: () => fault,
		reread,
		onChange: (listener) => {
			listeners.add(listener);
			return () => listeners.delete(listener);
		}
	};
}

// how often a --watch run looks at the file, so a change counts while every Slot is busy and through a Pause of hours
export const SETTINGS_LOOK_MS = 1000;

// Rereads the settings every SETTINGS_LOOK_MS until the returned function is called. The timer never keeps the process alive on its own.
export function watchSettings(
	settings: Pick<LiveSettings, 'reread'>,
	everyMs: number = SETTINGS_LOOK_MS
): () => void {
	const timer = setInterval(() => {
		try {
			settings.reread();
		} catch {
			// a look that fails is tried again on the next
		}
	}, everyMs);
	timer.unref();
	return () => clearInterval(timer);
}

// Whether the settings in force leave room to go on past a Pause on `limit` before its reset. The Daily limit's does once a Session may start under it again; the Usage reserve's once the login no longer holds it; paid overage's once `useOverage` allows the spending and the login no longer holds it. `lift` (`liftPauses`) settles the login's first: a Session refused before the setting changed stores the old Pause again when its build ends. One on Claude's own usage limit, or on paid overage that is itself used up, is not the person's setting to end.
export function leavesRoom(
	{ limit, overageUsedUp }: Pick<LimitFacts, 'limit' | 'overageUsedUp'>,
	o: {
		readonly now: Date;
		readonly dailyUsd: number;
		readonly useOverage?: boolean;
		readonly spend: Pick<Spend, 'today' | 'dayOver' | 'allowance'>;
		readonly login: Pick<LoginPauses, 'read' | 'pooled'>;
		// takes away the login's Pause on the reserve or on paid overage where the settings in force let the run go on past it
		readonly lift: () => void;
	}
): boolean {
	// a pool's Pause names the limit of the login that frees first, but any login of it whose own a setting ended, or that `useOverage` lets spend paid overage, lets the run go on
	if (o.login.pooled === true && limit !== 'daily') {
		o.lift();
		return o.login.read(o.now) === null;
	}
	switch (limit) {
		case 'daily':
			return (
				o.spend.dayOver(o.now, o.dailyUsd) === null &&
				o.spend.allowance(o.dailyUsd, o.spend.today(o.now)).enough
			);
		case 'reserve':
			o.lift();
			return o.login.read(o.now)?.limit !== 'reserve';
		case 'overage':
			if (o.useOverage !== true || overageUsedUp === true) return false;
			o.lift();
			return o.login.read(o.now)?.limit !== 'overage';
		case 'usage':
			return false;
	}
}
