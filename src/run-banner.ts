// What a run says first: its Pause and the warning before a limit, as data and in Nightjar's words (docs/adr/0019). `@nonameolsson/nightjar/run` exports `runBanners`, so a client shows what `nightjar ui` shows in the same words; the page calls it too and works out nothing of its own.
import {
	fromNow,
	localTime,
	overageStands,
	readingStands,
	overageWords,
	pauseWords,
	warningWords,
	type LimitWarning,
	type PausedLogin,
	type PauseLimit,
	type PauseWindow,
	type PauseWork
} from './limit.js';
import { loginPauseData } from './login-pause.js';
import { runPauseAside, storedPauseAside, type PauseAside } from './pause-account.js';
import type { FactoryView } from './status-reader.js';
import { pauseOf, running } from './view-text.js';

// Why the run is paused. `why` is the Pause in Nightjar's words as the run said them when it paused, and `until` is when the run tries again, null when that is not known. The rest is the Pause as data, null where the run did not say (a Pause that is no limit's, or a file from before Nightjar wrote it): which limit, its window and fill, the limit's own reset (an ISO time) and the work it cut off. With a `limit`, `pauseWords` says it again from this data, with "from now" counted from the client's own clock.
export interface RunPause {
	readonly why: string;
	readonly until: string | null;
	readonly limit: PauseLimit | null;
	readonly window: PauseWindow | null;
	// how full the window was, in percent
	readonly fill: number | null;
	readonly reset: string | null;
	readonly work: PauseWork | null;
	// the daily limit's amount in dollars, on a Pause on the daily limit; left out of a Pause that has none and of a file from before Nightjar wrote it
	readonly usd?: number;
	// the Usage reserve in percent, on a Pause on the reserve; left out of any other Pause and of a file from before Nightjar wrote it
	readonly reserve?: number;
	// true on a Pause on overage whose paid overage is itself used up or refused, which `useOverage` cannot go past; left out of any other Pause
	readonly overageUsedUp?: boolean;
	// on a Pause of the whole Login pool, each login's own: its entry in `profiles`, its limit and when it frees; left out of a Pause on one login
	readonly logins?: readonly PausedLogin[];
}

// Whether a run is alive: `never` with no status.json; `stopped` when its process is dead, whatever the file last said; else the run's own state. `wroteAt` is when the run last wrote.
export type RunLife =
	| { readonly state: 'never' }
	| { readonly state: 'stopped' | 'idle' | 'building' | 'off'; readonly wroteAt: string }
	| {
			readonly state: 'paused';
			readonly wroteAt: string;
			readonly pause: RunPause;
	  };

export function lifeOf(view: FactoryView): RunLife {
	const { status } = view;
	if (status === null) return { state: 'never' };
	const wroteAt = status.at;
	if (view.stopped) return { state: 'stopped', wroteAt };
	const pause = pauseOf(view);
	// an older file has no `run`: its `doing` says the run's state
	const own = status.run ?? status.doing.kind;
	if (pause !== null || own === 'paused')
		return {
			state: 'paused',
			wroteAt,
			pause: {
				why: pause?.why ?? '',
				until: pause?.until ?? null,
				limit: pause?.limit ?? null,
				window: pause?.window ?? null,
				fill: pause?.fill ?? null,
				reset: pause?.reset ?? null,
				work: pause?.work ?? null,
				...(typeof pause?.usd === 'number' ? { usd: pause.usd } : {}),
				...(typeof pause?.reserve === 'number' ? { reserve: pause.reserve } : {}),
				...(pause?.overageUsedUp === true ? { overageUsedUp: true } : {}),
				...(pause?.logins == null || pause.logins.length === 0 ? {} : { logins: pause.logins })
			}
		};
	return { state: own, wroteAt };
}

// The Pause the Claude login holds, as a run's Pause is given: shared by every run and repo on the login and read with no run going, so it is no one run's `RunLife`. `why` says it as at the time it was stored, so it changes only when the Pause does; the words a client shows are made again from the data with its own clock. Null when the login holds none.
export function loginPauseOfView(view: FactoryView): RunPause | null {
	const stored = view.loginPause;
	if (stored === undefined) return null;
	return {
		why: pauseWords(loginPauseData(stored), new Date(stored.at)),
		until: stored.until,
		limit: stored.limit,
		window: stored.window,
		fill: stored.fill,
		reset: stored.reset,
		work: null,
		...(stored.reserve === undefined ? {} : { reserve: stored.reserve }),
		...(stored.overageUsedUp === true ? { overageUsedUp: true } : {}),
		...(stored.logins === undefined ? {} : { logins: stored.logins })
	};
}

// The warnings a file holds, each as written; one that is not a reading with a time it was read is left out, never a fault.
export function warningsOf(value: unknown): readonly LimitWarning[] {
	if (!Array.isArray(value)) return [];
	return value.flatMap((w: unknown) => {
		if (typeof w !== 'object' || w === null) return [];
		const field = (key: string): unknown => (key in w ? Reflect.get(w, key) : undefined);
		const [window, fill, resetsAt, readAt] = ['window', 'fill', 'resetsAt', 'readAt'].map(field);
		const loginName = field('loginName');
		if (typeof readAt !== 'string') return [];
		return [
			{
				window: window === 'fiveHour' || window === 'weekly' ? window : null,
				fill: typeof fill === 'number' ? fill : null,
				resetsAt: typeof resetsAt === 'number' ? resetsAt : null,
				...(typeof loginName === 'string' ? { loginName } : {}),
				readAt
			}
		];
	});
}

// The reading a file holds of the run spending past the plan, as written; null for none, or one that is not a reading with a time it was read.
export const spendingOverageOf = (value: unknown): LimitWarning | null =>
	warningsOf([value])[0] ?? null;

// The fault a file holds of the person's settings, as written; null for none, or for anything that is no text.
export const settingsFaultOf = (value: unknown): string | null =>
	typeof value === 'string' && value !== '' ? value : null;

// What a run says while the person's config.json does not load: what it does meanwhile, and the fault.
export const settingsFaultWords = (fault: string): string =>
	`Your settings do not load, so this run goes on with the last ones that did. ${/[.!?]$/.test(fault) ? fault : `${fault}.`}`;

// One thing a run says first: a Pause (the run holds still) or a warning (a window is nearly full, the run spends past the plan, or the person's settings do not load, and it goes on).
export interface RunBanner {
	readonly kind: 'pause' | 'warning';
	// true on the warning that the person's config.json does not load, so the run goes on with the last settings that did; left out of any other
	readonly settings?: true;
	// true on the warning that the run already spends past the plan into paid overage, which `useOverage` allows; left out of a window nearly full and of a Pause, so a client can head it apart
	readonly overage?: true;
	// in Nightjar's words, ending in a full stop; the times are in the client's local time
	readonly text: string;
}

// A Pause in words. One on a limit is `pauseWords`, said again from its data so "from now" counts from `now`. One that is no limit's, or a file from before Nightjar wrote the data, is the words the run gave, with when it goes on.
function pauseText(
	pause: RunPause,
	now: Date,
	zone: string | undefined,
	daySpent: boolean
): string {
	if (pause.limit !== null)
		return pauseWords(
			{
				limit: pause.limit,
				window: pause.window,
				fill: pause.fill,
				reset: pause.reset,
				work: pause.work,
				...(pause.usd === undefined ? {} : { usd: pause.usd }),
				...(pause.reserve === undefined ? {} : { reserve: pause.reserve }),
				...(pause.overageUsedUp === true ? { overageUsedUp: true } : {}),
				...(pause.logins === undefined ? {} : { logins: pause.logins })
			},
			now,
			zone,
			daySpent
		);
	const why = pause.why === '' ? 'The run is paused' : pause.why;
	const said = /[.!?]$/.test(why) ? why : `${why}.`;
	const until = pause.until === null ? null : new Date(pause.until);
	if (until === null || Number.isNaN(until.getTime()) || until.getTime() <= now.getTime())
		return said;
	return `${said} The run goes on at ${localTime(until, now, zone)} (${fromNow(until.getTime() - now.getTime())}).`;
}

// A banner as the page draws it: a Pause on a limit the person sets carries that setting's key, so the page links to it, and one on a limit of a Claude login says whose limit it is and how to go on with another account. A client is given neither (`runBanners`).
export interface PageBanner extends RunBanner {
	readonly setting?: 'dailyUsd' | 'usageReserve';
	readonly aside?: PauseAside;
}

// What is said beside the run's own Pause and beside the login's, null for nothing
interface Asides {
	readonly own: PauseAside | null;
	readonly login: PauseAside | null;
}
const NO_ASIDES: Asides = { own: null, login: null };
const beside = (aside: PauseAside | null): Pick<PageBanner, 'aside'> =>
	aside === null ? {} : { aside };

// Claude's own usage limit is not the person's to set, and a Pause on overage is not one on either of these
const settingOf = ({ limit }: RunPause): Pick<PageBanner, 'setting'> => {
	if (limit === 'daily') return { setting: 'dailyUsd' };
	return limit === 'reserve' ? { setting: 'usageReserve' } : {};
};

// A usage window of one login, by its entry where the run is on several
const windowOf = (window: PauseWindow, login?: string): string =>
	login === undefined ? window : `${window} ${login}`;

// The windows a Pause says are reached: its own, or on a Pause of the whole Login pool each login's.
const windowsSaid = ({ window, logins }: RunPause): readonly string[] =>
	(logins ?? [{ window, name: undefined }]).flatMap((of) =>
		of.window === null ? [] : [windowOf(of.window, of.name)]
	);

// Whether the run's own Pause already says the login's: the one limit, or the one Login pool, whichever of its logins frees first.
const saysLogin = (own: RunPause | null, login: RunPause): boolean =>
	own !== null &&
	(own.limit === login.limit || (own.logins !== undefined && login.logins !== undefined));

// What a run says first, Pause before warnings: its Pause, if it is paused, then the Claude login's Pause when it holds one the run's own does not say (a run waiting on it says it as its own), then the person's settings that do not load, then the latest reading of each window that is nearly full and has not reset. Nothing while nothing is paused and no warning stands. `now` dates "from now" and "read … ago"; `zone` is an IANA time zone, the machine's by default.
export function runBanners(
	read: {
		readonly run: RunLife;
		readonly warnings: readonly LimitWarning[];
		// the login's Pause, which stands with no run going; one that has passed its time is not shown
		readonly loginPause?: RunPause | null;
		// the run's latest reading of spending past the plan into paid overage, which `useOverage` allows; said while it stands
		readonly spendingOverage?: LimitWarning | null;
		// true where today's spend is at the Daily limit, so a Pause on another limit that resets today does not say the run goes on then
		readonly daySpent?: boolean;
		// why the person's config.json does not load, while the run goes on with the last settings that did
		readonly settingsFault?: string | null;
	},
	now: Date,
	zone?: string
): readonly RunBanner[] {
	return pageBanners(read, now, zone).map(
		({ setting: _setting, aside: _aside, ...banner }) => banner
	);
}

function pageBanners(
	read: Parameters<typeof runBanners>[0],
	now: Date,
	zone: string | undefined,
	asides: Asides = NO_ASIDES
): readonly PageBanner[] {
	const banners: PageBanner[] = [];
	const daySpent = read.daySpent === true;
	const own = read.run.state === 'paused' ? read.run.pause : null;
	// the windows a Pause already says, so a warning of the same window is not said again
	const said = new Set<string>();
	if (own !== null) {
		banners.push({
			kind: 'pause',
			text: pauseText(own, now, zone, daySpent),
			...settingOf(own),
			...beside(asides.own)
		});
		for (const window of windowsSaid(own)) said.add(window);
	}
	const login = read.loginPause ?? null;
	const lapsed = login !== null && login.until !== null && Date.parse(login.until) <= now.getTime();
	if (login !== null && !lapsed && !saysLogin(own, login)) {
		banners.push({
			kind: 'pause',
			text: pauseText(login, now, zone, daySpent),
			...settingOf(login),
			...beside(asides.login)
		});
		for (const window of windowsSaid(login)) said.add(window);
	}
	const fault = read.settingsFault ?? null;
	if (fault !== null)
		banners.push({ kind: 'warning', settings: true, text: settingsFaultWords(fault) });
	const over = read.spendingOverage ?? null;
	if (over !== null && overageStands(over, now))
		banners.push({ kind: 'warning', overage: true, text: overageWords(over, now, zone) });
	for (const warning of read.warnings) {
		// a window that has reset has no reading to warn by, nor one read five hours ago that gave no reset
		if (!readingStands(warning, now)) continue;
		if (warning.window !== null && said.has(windowOf(warning.window, warning.loginName))) continue;
		banners.push({ kind: 'warning', text: warningWords(warning, now, zone) });
	}
	return banners;
}

// The banners of a page's own view of `.factory/`, through the same projection `readRun` gives a client, so the page shows what a client shows, and beside a Pause whose limit it is, which only the person's own page says.
export const bannersOf = (view: FactoryView, now: Date, zone?: string): readonly PageBanner[] =>
	pageBanners(
		{
			run: lifeOf(view),
			warnings: warningsOf(view.status?.warnings),
			loginPause: loginPauseOfView(view),
			spendingOverage: view.stopped ? null : spendingOverageOf(view.status?.spendingOverage),
			daySpent: view.status !== null && view.status.spentTodayUsd >= view.status.dailyUsd,
			// a run that ended goes on with no settings
			settingsFault: running(view) ? settingsFaultOf(view.status?.settingsFault) : null
		},
		now,
		zone,
		{ own: runPauseAside(view, now, zone), login: storedPauseAside(view, now) }
	);
