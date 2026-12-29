// The limits a Pause names, what Nightjar reads of them from a Session's limit events, and the one function that says a Pause in words (docs/adr/0019). Pure and free of Adapters: `@nonameolsson/nightjar/run` exports it, so every client says a Pause as the terminal, the Status note and the Logbook do.

// Which limit a Pause is on: the daily limit of this repo, Claude's usage limit, the Usage reserve a person keeps, or paid overage past the plan.
export type PauseLimit = 'daily' | 'usage' | 'reserve' | 'overage';

// The Usage limit window: five hours or a week.
export type PauseWindow = 'fiveHour' | 'weekly';

// A usage window's full length: the longest the window can take to reset, from any reading of it.
export const WINDOW_MS: Readonly<Record<PauseWindow, number>> = {
	fiveHour: 5 * 3_600_000,
	weekly: 7 * 24 * 3_600_000
};

const WINDOW_LENGTH: Readonly<Record<PauseWindow, string>> = {
	fiveHour: 'five hours',
	weekly: 'a week'
};

// How long a run waits on a Pause that gave no reset still ahead. A Pause on the Usage reserve waits out its window's full length, as a look sooner would start a Session that spends what the person keeps (docs/adr/0019); any other waits `lookMs`, then looks again.
export function noResetWaitMs(
	limit: Pick<LimitFacts, 'limit' | 'window'> | undefined,
	lookMs: number
): number {
	return limit?.limit === 'reserve' && limit.window !== null ? WINDOW_MS[limit.window] : lookMs;
}

// The facts of a Pause's limit that travel with it from the Session that read them. The reset is not among them: `resetsAt` (epoch seconds) travels beside them.
export interface LimitFacts {
	readonly limit: PauseLimit;
	// null for a limit that has no window, or an event that named none
	readonly window: PauseWindow | null;
	// how full the window was, in percent; null where the event gave none
	readonly fill: number | null;
	// the daily limit's amount in dollars; left out for a limit that is no dollar amount
	readonly usd?: number;
	// the Usage reserve in percent, on a Pause on the reserve: what the person keeps of the window
	readonly reserve?: number;
	// true on a Pause on overage whose paid overage is itself used up or refused (a rejected `rateLimitType` `overage`): `useOverage` cannot go past it, and the run waits for the reset
	readonly overageUsedUp?: boolean;
	// on a Pause of the whole Login pool: each login's own (docs/adr/0076)
	readonly logins?: readonly PausedLogin[];
	// true where every login of the pool held a Pause before the Session started, so it cut nothing off, whichever limit it names
	readonly refused?: true;
	// true where the Session was cut off as its login signed out while every other login of the pool held a Pause: its work is kept, whichever limit it names
	readonly cutOff?: true;
}

// One login of a paused Login pool: its entry in the person's `profiles`, the limit its own Pause is on, and when that ends (an ISO time). These words reach the Tracker and the Logbook, so it holds no email or organization.
export interface PausedLogin {
	readonly name: string;
	readonly limit: Exclude<PauseLimit, 'daily'>;
	readonly window: PauseWindow | null;
	readonly until: string;
}

// The daily limit's Pause: no window, no fill. Its amount and its reset (the next local midnight) are added where the Pause is settled.
export const DAILY_LIMIT: LimitFacts = { limit: 'daily', window: null, fill: null };

// When the person's local day after `now`'s begins, in epoch seconds: the day `localDay` (src/spend.ts) counts spend by ends there, so a Pause on the daily limit runs until then. `zone` is an IANA time zone, the machine's by default.
export function localMidnightAfter(now: Date, zone?: string): number {
	if (zone === undefined) {
		return new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime() / 1000;
	}
	const parts = zonedParts(now, zone);
	// midnight of the next day, as though the zone were UTC, then moved by the zone's offset at that time (asked twice, as the offset can change across the day)
	const wall = Date.UTC(parts.year, parts.month - 1, parts.day + 1);
	const first = wall - offsetMs(new Date(wall), zone);
	return (wall - offsetMs(new Date(first), zone)) / 1000;
}

// The calendar date and clock `at` shows in `zone`.
function zonedParts(at: Date, zone: string) {
	const parts = new Intl.DateTimeFormat('en-US', {
		timeZone: zone,
		hourCycle: 'h23',
		year: 'numeric',
		month: 'numeric',
		day: 'numeric',
		hour: 'numeric',
		minute: 'numeric',
		second: 'numeric'
	}).formatToParts(at);
	const n = (type: Intl.DateTimeFormatPartTypes) =>
		Number(parts.find((p) => p.type === type)?.value ?? 0);
	return {
		year: n('year'),
		month: n('month'),
		day: n('day'),
		hour: n('hour'),
		minute: n('minute'),
		second: n('second')
	};
}

// How far `zone`'s clock is ahead of UTC at `at`, in milliseconds.
function offsetMs(at: Date, zone: string): number {
	const p = zonedParts(at, zone);
	const wall = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
	return wall - Math.floor(at.getTime() / 1000) * 1000;
}

// The work in flight when a Pause came, and what became of it. `ticket` is null when no Ticket was being built (between Tickets, in the Review or a Step), and `kept` is false for work set aside on a side branch.
export interface PauseWork {
	readonly feature: string;
	readonly ticket: string | null;
	readonly kept: boolean;
}

// What one limit event said of a window.
export interface LimitReading {
	readonly window: PauseWindow | null;
	readonly fill: number | null;
	// when the window resets, in epoch seconds; null where the event gave none
	readonly resetsAt: number | null;
	// the Claude login whose Session gave the reading, by the path of the file its Pause is kept in, and its entry in the Login pool; a Session's own reading names neither, and `loginName` is set only by a run on several logins
	readonly login?: string;
	readonly loginName?: string;
}

export type LimitStatus = 'allowed' | 'allowed_warning' | 'rejected';

// One `rate_limit_event` of a Session, read.
export interface LimitEvent {
	readonly status: LimitStatus;
	// `overage` when the event is about paid overage, else `usage`
	readonly limit: 'usage' | 'overage';
	// whether the event says the login moves into paid overage, past the plan: `isUsingOverage`, an overage `rateLimitType`, or a refused window whose `overageStatus` lets it go on. A refusal of paid overage itself (`rateLimitType` `overage`, rejected) is no move into it: nothing is left to go on with.
	readonly intoOverage: boolean;
	readonly reading: LimitReading;
	// the other usage windows `unifiedWindows` gives a fill of, beside the event's own: the fullest reading of each window the event is not about, so a weekly window past the reserve is seen while the events name the five-hour one
	readonly windows: readonly WindowReading[];
}

// One usage window's reading from an entry of `unifiedWindows`, with the entry's own status where it gives one.
export interface WindowReading extends LimitReading {
	readonly window: PauseWindow;
	readonly fill: number;
	readonly status: LimitStatus | null;
}

const isObject = (value: unknown): value is Record<string, unknown> =>
	typeof value === 'object' && value !== null && !Array.isArray(value);

const WINDOWS: Readonly<Record<string, PauseWindow>> = {
	five_hour: 'fiveHour',
	seven_day: 'weekly',
	seven_day_opus: 'weekly',
	seven_day_sonnet: 'weekly',
	seven_day_overage_included: 'weekly'
};

// Claude gives a window's fill as a share of 1; a number above 1 is taken as a percent already.
const percent = (value: unknown): number | null => {
	if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return null;
	return Math.min(100, Math.round(value <= 1 ? value * 100 : value));
};

const epoch = (value: unknown): number | null =>
	typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null;

// The entry of `unifiedWindows` for a window, which Claude Code gives as a record by window name or as a list of entries that each name theirs.
function windowEntry(unified: unknown, type: string | null): Record<string, unknown> | null {
	if (type === null) return null;
	if (Array.isArray(unified)) {
		const found: unknown = unified.find(
			(e: unknown) =>
				isObject(e) && (e.rateLimitType === type || e.type === type || e.window === type)
		);
		return isObject(found) ? found : null;
	}
	if (isObject(unified)) {
		const found = unified[type];
		return isObject(found) ? found : null;
	}
	return null;
}

// Every entry of `unifiedWindows` by the name of its window, from a record or a list.
function windowEntries(unified: unknown): [string, Record<string, unknown>][] {
	if (Array.isArray(unified)) {
		return unified.flatMap((e: unknown): [string, Record<string, unknown>][] => {
			if (!isObject(e)) return [];
			const name = [e.rateLimitType, e.type, e.window].find((n) => typeof n === 'string');
			return typeof name === 'string' ? [[name, e]] : [];
		});
	}
	if (!isObject(unified)) return [];
	return Object.entries(unified).flatMap(([name, e]): [string, Record<string, unknown>][] =>
		isObject(e) ? [[name, e]] : []
	);
}

const statusOf = (value: unknown): LimitStatus | null =>
	value === 'allowed' || value === 'allowed_warning' || value === 'rejected' ? value : null;

// The readings of the usage windows in `unifiedWindows` other than `own`, the window the event is about: the fullest of each, and only those that give a fill.
function otherWindows(unified: unknown, own: PauseWindow | null): WindowReading[] {
	const fullest = new Map<PauseWindow, WindowReading>();
	for (const [name, e] of windowEntries(unified)) {
		const window = WINDOWS[name];
		const fill = percent(e.utilization);
		if (window === undefined || window === own || fill === null) continue;
		const was = fullest.get(window);
		if (was !== undefined && was.fill >= fill) continue;
		fullest.set(window, { window, fill, resetsAt: epoch(e.resetsAt), status: statusOf(e.status) });
	}
	return [...fullest.values()];
}

// What a `rate_limit_info` says: its status, the window it is about, how full that window is and when it resets. The top level's own fill and reset win, the window's entry in `unifiedWindows` fills in what it leaves out. The other windows `unifiedWindows` gives are read too. Null for anything with no known status.
export function limitEvent(info: unknown): LimitEvent | null {
	if (!isObject(info)) return null;
	const { status } = info;
	if (status !== 'allowed' && status !== 'allowed_warning' && status !== 'rejected') return null;
	const type = typeof info.rateLimitType === 'string' ? info.rateLimitType : null;
	const entry = windowEntry(info.unifiedWindows, type);
	const refused = status === 'rejected';
	const overageAllowed =
		info.overageStatus === 'allowed' || info.overageStatus === 'allowed_warning';
	const intoOverage =
		!(refused && type === 'overage') &&
		(info.isUsingOverage === true ||
			(refused ? overageAllowed : type === 'overage' || type === 'seven_day_overage_included'));
	const window = type === null ? null : (WINDOWS[type] ?? null);
	return {
		status,
		limit: type === 'overage' ? 'overage' : 'usage',
		intoOverage,
		windows: otherWindows(info.unifiedWindows, window),
		reading: {
			window,
			fill: percent(info.utilization) ?? percent(entry?.utilization),
			resetsAt:
				epoch(info.resetsAt) ??
				epoch(entry?.resetsAt) ??
				(intoOverage ? epoch(info.overageResetsAt) : null)
		}
	};
}

// The latest `allowed_warning` reading of a login's window, and when Nightjar read it.
export interface LimitWarning extends LimitReading {
	// an ISO time
	readonly readAt: string;
}

// The facts of a Pause as data: what `status.json` holds and `@nonameolsson/nightjar/run` gives. `reset` is an ISO time, null where the limit did not say.
export interface PauseData {
	readonly limit: PauseLimit;
	readonly window: PauseWindow | null;
	readonly fill: number | null;
	readonly reset: string | null;
	readonly work: PauseWork | null;
	// the daily limit's amount in dollars, on a Pause on the daily limit; a file from before Nightjar wrote it has none
	readonly usd?: number | null;
	// the Usage reserve in percent, on a Pause on the reserve; a file from before Nightjar wrote it has none
	readonly reserve?: number | null;
	// true on a Pause on overage whose paid overage is itself used up or refused, which `useOverage` cannot go past; a file from before Nightjar wrote it has none
	readonly overageUsedUp?: boolean | null;
	// on a Pause of the whole Login pool, each login's own, in the pool's order; `reset` is then when the first of them ends. Left out of a Pause on one login, and of a file from before Nightjar wrote it
	readonly logins?: readonly PausedLogin[] | null;
}

const NAMES: Readonly<Record<PauseWindow, string>> = {
	fiveHour: "Claude's five-hour usage limit",
	weekly: "Claude's weekly usage limit"
};

// A length of time in words: minutes under an hour, hours and minutes under two days, else days and hours. Null under a minute.
function span(ms: number): string | null {
	const minutes = Math.round(ms / 60_000);
	if (minutes < 1) return null;
	if (minutes < 60) return `${String(minutes)} min`;
	const hours = Math.floor(minutes / 60);
	if (hours < 48) {
		const rest = minutes % 60;
		return `${String(hours)} h${rest === 0 ? '' : ` ${String(rest)} min`}`;
	}
	const left = hours % 24;
	return `${String(Math.floor(hours / 24))} days${left === 0 ? '' : ` ${String(left)} h`}`;
}

// How long from now, as "in 3 h 12 min".
export function fromNow(ms: number): string {
	const length = span(ms);
	return length === null ? 'now' : `in ${length}`;
}

const zoned = (options: Intl.DateTimeFormatOptions, zone?: string) =>
	new Intl.DateTimeFormat('en-GB', {
		...options,
		...(zone === undefined ? {} : { timeZone: zone })
	});

const clockOf = (at: Date, zone?: string): string =>
	zoned({ hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }, zone).format(at);

// A time in the person's local time with its weekday and date, as "Tue 1 Dec 00:00": for words read later than they were written, such as the Status note's "Paused until". `zone` is an IANA name, the machine's by default.
export function localStamp(at: Date, zone?: string): string {
	// the date's parts put together here, so no locale's punctuation changes the words
	const date = zoned({ weekday: 'short', day: 'numeric', month: 'short' }, zone).formatToParts(at);
	const part = (type: Intl.DateTimeFormatPartTypes) =>
		date.find((p) => p.type === type)?.value ?? '';
	return `${part('weekday')} ${part('day')} ${part('month')} ${clockOf(at, zone)}`;
}

// A time in the person's local time: the clock alone when it falls on the same local day as `now`, else the weekday and date as well. `zone` is an IANA name, the machine's by default.
export function localTime(at: Date, now: Date, zone?: string): string {
	const day = zoned({ year: 'numeric', month: 'numeric', day: 'numeric' }, zone);
	if (day.format(at) === day.format(now)) return clockOf(at, zone);
	return localStamp(at, zone);
}

// What a Pause says of when the run goes on. `daySpent`: the day's spend is at its Daily limit too, so a reset later today frees nothing before tomorrow, and the words say so. `says` is what happens at `reset`, before it and after it.
function whenWords(
	reset: string | null,
	now: Date,
	zone?: string,
	daySpent = false,
	says: { readonly ahead: string; readonly past: string } = { ahead: 'It resets', past: 'It reset' }
): string {
	const at = reset === null ? null : new Date(reset);
	if (at === null || Number.isNaN(at.getTime())) {
		return 'The limit did not say when it resets, so Nightjar looks again later.';
	}
	const away = at.getTime() - now.getTime();
	if (away <= 0)
		return `${says.past} at ${localTime(at, now, zone)}; the run goes on at its next look.`;
	const resets = `${says.ahead} at ${localTime(at, now, zone)} (${fromNow(away)})`;
	const day = zoned({ year: 'numeric', month: 'numeric', day: 'numeric' }, zone);
	return daySpent && day.format(at) === day.format(now)
		? `${resets}, but your Daily limit is reached too, so no new build starts before tomorrow.`
		: `${resets}, and the run goes on then.`;
}

// What became of the work in flight, in a sentence.
export function workWords(work: PauseWork): string {
	const what =
		work.ticket === null
			? `Feature #${work.feature}`
			: `Feature #${work.feature}, Ticket #${work.ticket}`;
	return work.kept
		? `${what} was in flight; its work is kept.`
		: `${what} was in flight; its work was set aside and the Ticket is built again.`;
}

const SHORT: Readonly<Record<PauseWindow, string>> = { fiveHour: 'five-hour', weekly: 'weekly' };

const limitWords = ({
	limit,
	window,
	fill,
	usd,
	reserve,
	overageUsedUp
}: Pick<PauseData, 'limit' | 'window' | 'fill' | 'usd' | 'reserve' | 'overageUsedUp'>): string => {
	const used = fill !== null && fill < 100 ? ` The window was ${String(fill)}% used.` : '';
	switch (limit) {
		case 'daily': {
			const amount = usd === undefined || usd === null ? '' : `, $${usd.toFixed(2)},`;
			return `Your daily limit for this repo${amount} was reached. It is the limit you set for Nightjar here, so only Nightjar's own spending counts against it.`;
		}
		case 'overage': {
			if (overageUsedUp === true)
				return "Your Claude login's plan limit is used up, and so is the paid overage it may spend past the plan, or the plan allows none. Nothing is left to spend until the window resets, and useOverage cannot change that. It is your Claude login's, so your own use of Claude spends against it too.";
			return "Your Claude login's plan limit is used up, and going on would spend past your plan into paid overage, which is billed. Nightjar pauses instead; set useOverage to true in your own config to allow it. It is your Claude login's, so your own use of Claude spends against it too.";
		}
		case 'reserve': {
			const name = window === null ? 'Claude usage' : `${SHORT[window]} usage`;
			const at = fill === null ? '' : ` is at ${String(fill)}%`;
			const keep =
				reserve === undefined || reserve === null
					? 'you keep the rest'
					: `you keep ${String(reserve)}%`;
			return `Your ${name}${at}, ${keep}: that is your Usage reserve. Nightjar starts no new work until the window resets, so the rest stays yours.`;
		}
		case 'usage': {
			const name = window === null ? "Claude's usage limit" : NAMES[window];
			const unknown =
				window === null
					? ', and Claude did not say whether it is the five-hour or the weekly window'
					: '';
			return `${name} was reached${unknown}. It is your Claude login's, so your own use of Claude spends against it too.${used}`;
		}
	}
};

// The limit a login of the Login pool is paused on, in a few words.
export function loginLimitWords({ limit, window }: Pick<PausedLogin, 'limit' | 'window'>): string {
	switch (limit) {
		case 'usage':
			return window === null ? "Claude's usage limit" : NAMES[window];
		case 'reserve':
			return `your Usage reserve${window === null ? '' : ` of the ${SHORT[window]} window`}`;
		case 'overage':
			return 'paid overage past its plan';
	}
}

// The login whose Pause ends first, the first in the pool's order of those that end together.
const firstFree = (logins: readonly PausedLogin[]): PausedLogin | undefined =>
	logins.reduce<PausedLogin | undefined>(
		(first, login) =>
			first === undefined || Date.parse(login.until) < Date.parse(first.until) ? login : first,
		undefined
	);

// The Pause of a whole Login pool: each paused login's limit and when it frees, then which frees first, as the run goes on then. A login the run found signed out is not among them, so the words do not say that every login is paused.
function poolWords(
	logins: readonly PausedLogin[],
	first: PausedLogin,
	now: Date,
	zone: string | undefined,
	daySpent: boolean
): readonly string[] {
	const each = logins.map(
		(login) =>
			`${login.name} on ${loginLimitWords(login)} until ${localTime(new Date(login.until), now, zone)}`
	);
	return [
		`No login in your Login pool is free: ${each.join('; ')}.`,
		whenWords(first.until, now, zone, daySpent, {
			ahead: `The login ${first.name} is free first,`,
			past: `The login ${first.name} was free first,`
		})
	];
}

// A Pause in words: which limit, whose, when the run goes on, and the work it kept. The terminal, the Status note, the Logbook and the page all say a Pause with this one function, from the same data, so they never differ. `now` dates "from now"; `zone` is an IANA time zone, the machine's by default. The text ends with a full stop.
export function pauseWords(pause: PauseData, now: Date, zone?: string, daySpent = false): string {
	// a Pause on the reserve with no reset waits its window out, and says so, rather than looking again
	const when =
		pause.limit === 'reserve' && pause.window !== null && pause.reset === null
			? `Claude did not say when the window resets, so Nightjar waits out its full length, ${WINDOW_LENGTH[pause.window]}, and starts no Session to look sooner.`
			: whenWords(pause.reset, now, zone, daySpent && pause.limit !== 'daily');
	const first = firstFree(pause.logins ?? []);
	const parts =
		first === undefined
			? [limitWords(pause), when]
			: [...poolWords(pause.logins ?? [], first, now, zone, daySpent)];
	if (pause.work !== null) parts.push(workWords(pause.work));
	return parts.join(' ');
}

// A Pause on another limit beside the Daily one that holds the run, in one sentence: that it is reached too, and when it resets. The Daily limit is said first, as it holds the longest.
export function alsoWords(pause: PauseData, now: Date, zone?: string): string {
	const first = firstFree(pause.logins ?? []);
	if (first !== undefined)
		return `No login in your Login pool is free either, until ${localTime(new Date(first.until), now, zone)}.`;
	const at = pause.reset === null ? null : new Date(pause.reset);
	const name =
		pause.limit === 'reserve'
			? 'Your Usage reserve'
			: pause.window === null
				? "Claude's usage limit"
				: NAMES[pause.window];
	return at === null || Number.isNaN(at.getTime())
		? `${name} is reached too.`
		: `${name} is reached too, until ${localTime(at, now, zone)}.`;
}

// The usage limit a reading is of, with the login of the Login pool it came from where the run is on several.
const readingName = ({ window, loginName }: LimitReading): string =>
	`${window === null ? "Claude's usage limit" : NAMES[window]}${loginName === undefined ? '' : ` on the login ${loginName}`}`;

// A warning in words: how full the window is, when it resets, and how old the reading is.
export function warningWords(warning: LimitWarning, now: Date, zone?: string): string {
	const name = readingName(warning);
	const fill = warning.fill === null ? 'nearly full' : `${String(warning.fill)}% used`;
	const reset =
		warning.resetsAt === null
			? ', and Claude did not say when it resets'
			: `, resets at ${localTime(new Date(warning.resetsAt * 1000), now, zone)}`;
	const age = span(now.getTime() - Date.parse(warning.readAt));
	return `${name} is ${fill}${reset}; read ${age === null ? 'just now' : `${age} ago`}.`;
}

// How long a reading of paid overage that names no reset stands: the shortest window, five hours.
// How long a reading that gave no reset stands: the five-hour window's length, the shortest a window resets in, so a reading never outlives the window it read
const READING_STANDS_MS = 5 * 3_600_000;

// Whether a reading of a window still stands: until the window resets, or with no reset given, for five hours after the reading. A warning that no longer stands is no longer said.
export function readingStands(reading: LimitWarning, now: Date): boolean {
	if (reading.resetsAt !== null) return reading.resetsAt * 1000 > now.getTime();
	return Date.parse(reading.readAt) + READING_STANDS_MS > now.getTime();
}

// Whether a run still spends past the plan by this reading, as `readingStands` has it.
export const overageStands = readingStands;

// Spending past the plan in words, for a run that goes on into paid overage because `useOverage` is set: what it spends, when the window resets, and how old the reading is.
export function overageWords(reading: LimitWarning, now: Date, zone?: string): string {
	const name = readingName(reading);
	const reset =
		reading.resetsAt === null
			? ` Claude did not say when ${name} resets.`
			: ` ${name} resets at ${localTime(new Date(reading.resetsAt * 1000), now, zone)}.`;
	const age = span(now.getTime() - Date.parse(reading.readAt));
	return `Spending past your plan into paid overage, as useOverage in your own config allows.${reset} Read ${age === null ? 'just now' : `${age} ago`}.`;
}

// An epoch second as an ISO time; null where there is none.
export const isoOf = (resetsAt: number | undefined | null): string | null =>
	resetsAt === undefined || resetsAt === null ? null : new Date(resetsAt * 1000).toISOString();
