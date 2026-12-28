// A Pause on a limit that is the Claude login's, stored once per login (docs/adr/0019): every run and every page on that login, in any repo, reads the same file, across restarts. It holds only a run on the account that stored it (docs/adr/0075). Pure of Adapters, so `@nonameolsson/nightjar/run` reads it too. The daily limit's Pause is the repo's and is never stored here.
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { claudeAccountWords, configFolder, profileEnv, sameAccount } from './account.js';
import type { Env } from './git.js';
import {
	localTime,
	noResetWaitMs,
	WINDOW_MS,
	type LimitFacts,
	type LimitReading,
	type PauseData,
	type PausedLogin,
	type PauseWindow
} from './limit.js';
import { loadPersonConfig } from './person-config.js';
import type { ClaudeAccount, RunLoginAt, Status } from './status-shape.js';

// The limits that belong to a login: Claude's usage limit, the Usage reserve kept on it, and paid overage past the plan.
export type LoginLimit = 'usage' | 'reserve' | 'overage';

// Whose a Pause is, and whom a run bills (docs/adr/0075): a known Claude account, or a saved token, whose account Claude does not name, by a fingerprint of it.
export type PauseOwner =
	| { readonly kind: 'account'; readonly email: string; readonly organization: string | null }
	| { readonly kind: 'token'; readonly fingerprint: string };

// The owner a run's Pauses are stored under; null when nobody can be named: an account that is not known, or a run on the API key.
export function pauseOwner(
	account: ClaudeAccount | null | undefined,
	fingerprint: string | null | undefined
): PauseOwner | null {
	if (account?.kind === 'known')
		return { kind: 'account', email: account.email, organization: account.organization };
	if (account?.kind === 'token' && typeof fingerprint === 'string')
		return { kind: 'token', fingerprint };
	return null;
}

// The owner as the account it is; a Pause that names nobody is on an account that is not known.
export function ownerAccount(owner: PauseOwner | null | undefined): ClaudeAccount {
	if (owner === undefined || owner === null) return { kind: 'unknown' };
	return owner.kind === 'token'
		? { kind: 'token' }
		: { kind: 'known', email: owner.email, organization: owner.organization };
}

// Whether a stored Pause holds a run that bills `run`: the one rule every reader and writer of the login's Pause goes by. A Pause of nobody named, and a run nobody can name, hold as they did before a Pause had an owner. Where a token is on one side the two may still be one account: a look then costs one refused Session, but on the Usage reserve it would spend what the person keeps, so that Pause holds.
export function holdsRun(pause: LoginPause, run: PauseOwner | null): boolean {
	const by = pause.owner;
	if (by === undefined || run === null) return true;
	if (by.kind === 'account' && run.kind === 'account') return sameAccount(by, run);
	if (by.kind === 'token' && run.kind === 'token' && by.fingerprint === run.fingerprint)
		return true;
	return pause.limit === 'reserve';
}

// A login's Pause as the file holds it.
export interface LoginPause {
	// whose it is; left out when the run that stored it could name nobody, and in a file from before Nightjar wrote it
	readonly owner?: PauseOwner;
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
	// on the Pause of a whole Login pool, each login's own (`poolPause`); never in a file, which holds one login's
	readonly logins?: readonly PausedLogin[];
}

// Where a login keeps its Pause: in the login's own config folder, so a login is one folder whoever reaches it. `profile` is a person's `profile` setting, which picks that folder as `--profile` does.
export function loginPausePath(env: Env, profile?: string): string {
	return join(configFolder(profileEnv(profile, env)), 'nightjar-pause.json');
}

// A login as a reader finds its Pause: its entry in the Login pool (empty for a login that is no entry), the file of each config folder signed in to it, and whom a run on it bills; null for a login nobody can be named for, which any stored Pause holds.
export interface LoginFiles {
	readonly name: string;
	readonly paths: readonly string[];
	readonly owner: PauseOwner | null;
	// whether the run that is going skips it, as it failed to authenticate there
	readonly signedOut?: boolean;
}

// The logins a reader (a page, a client) looks at, with no run to say: the person's own `profile`, or each of their `profiles`, else the terminal's, as a run with no `--profile` takes it. Which of them is signed in, and to what, only a claude can say. A config.json that does not read leaves the terminal's.
function readerLogins(env: Env): readonly LoginFiles[] {
	let names: readonly (string | undefined)[] = [undefined];
	try {
		const { profile, profiles } = loadPersonConfig(env);
		names = profiles ?? [profile];
	} catch {
		// the terminal's
	}
	return [...new Set(names)].map((name) => ({
		name: name ?? '',
		paths: [loginPausePath(env, name)],
		owner: null
	}));
}

// The files whose change a reader with no run to say follows: one for each of the logins it looks at.
export const readerPausePaths = (env: Env): readonly string[] => [
	...new Set(readerLogins(env).flatMap((login) => login.paths))
];

// Whether the person's logins `own` are the list the last run was started with, an entry written twice counted once, as the run counts it.
const sameList = (status: StatusLogins | null, own: readonly LoginFiles[]): boolean => {
	const started = [...new Set(status?.startedWith?.profiles)];
	return started.length === own.length && own.every((login, i) => login.name === started[i]);
};

// What a run's status.json says of the logins it is on.
type StatusLogins = Pick<
	Status,
	'login' | 'pool' | 'claudeAccount' | 'tokenFingerprint' | 'startedWith'
>;

// The logins whose Pause holds what `status` tells of. A run that is `going` names its own, which may be others than the person's, as under `--profile`. With none going they are the person's; where the last run's pool was the same list, as that run found it, since it knew which entries are signed in and which are one account. A login a run skips since it failed to authenticate is skipped only while that run is going, as another run may use it.
export function pausedLogins(
	status: StatusLogins | null,
	going: boolean,
	env: Env
): readonly LoginFiles[] {
	const ran = status?.pool ?? [];
	// a login that was signed out as the run started was never the run's; with one other left, the run is on that one login
	const had = ran.filter((login) => login.fromStart !== true);
	const files = (pool: readonly RunLoginAt[]) =>
		pool.map(({ name, paths, account, signedOut }) => ({
			name,
			paths,
			owner: pauseOwner(account, null),
			signedOut: going && signedOut === true
		}));
	if (going && status !== null) {
		if (had.length > 0) return files(had);
		const owner = pauseOwner(status.claudeAccount, status.tokenFingerprint);
		if (status.login !== undefined) return [{ name: '', paths: [status.login], owner }];
		return readerLogins(env).map((login) => ({ ...login, owner }));
	}
	const own = readerLogins(env);
	if (ran.length === 0 || !sameList(status, own)) return own;
	// the next run may have the login back that this one lacked, so one login alone does not speak for the pool
	return files(had.length > 1 ? had : ran);
}

// The Pause those logins hold together at `now`, null while one of them is free or, with `useOverage`, may spend paid overage. It reads only.
export const readPausedLogins = (
	logins: readonly LoginFiles[],
	now: Date,
	useOverage = false
): LoginPause | null =>
	poolPause(
		logins.map(({ name, paths, owner, signedOut }) => ({
			name,
			signedOut: signedOut === true,
			pause: sharedLoginPauses(paths.map((path) => fileLoginPauses(path, owner))).read(now)
		})),
		useOverage
	);

// The person's `useOverage` as their config.json has it; false for one that does not read.
function readerUseOverage(env: Env): boolean {
	try {
		return loadPersonConfig(env).useOverage === true;
	} catch {
		return false;
	}
}

// The Pause that holds what `status` tells of at `now`, for a page or a client: of the logins `pausedLogins` gives, under the `useOverage` a run that is `going` has in force, else the person's own.
export const pauseHeld = (
	status: (StatusLogins & Pick<Status, 'useOverage'>) | null,
	going: boolean,
	env: Env,
	now: Date
): LoginPause | null =>
	readPausedLogins(
		pausedLogins(status, going, env),
		now,
		going && status !== null ? status.useOverage === true : readerUseOverage(env)
	);

// One login of a Login pool as a page or a client shows it: its entry in the person's `profiles`, its account (null where nothing says whose it is) and what it is now: `free`, `paused` with its own Pause, or `signedOut` where the run that is going found it so.
export interface PoolLoginState {
	readonly name: string;
	readonly account: ClaudeAccount | null;
	readonly state: 'free' | 'paused' | 'signedOut';
	// its Pause: the limit, its usage window where known, and when it ends (an ISO time); null for a login that holds none, and for one that is signed out
	readonly pause: PausedLogin | null;
}

// The Login pool `status` tells of, each login as it stands at `now` by the file its Pause is kept in: a run's own pool while it is `going`, else the person's `profiles`. Empty with no pool, on a run on one login, where every entry is one account, and for a file from before Nightjar wrote the pool. With none going, whether a login is signed in is not known; its account is the one the last run found.
export function poolStates(
	status: StatusLogins | null,
	going: boolean,
	env: Env,
	now: Date
): readonly PoolLoginState[] {
	const ran = status?.pool ?? [];
	const own = going ? [] : readerLogins(env);
	// with the list unchanged, the last run's logins are the pool: it left out an entry on an earlier one's account
	const asRan = going || (ran.length > 0 && sameList(status, own));
	const logins = asRan
		? ran.map((login) => ({
				...login,
				owner: pauseOwner(login.account, null),
				signedOut: going && login.signedOut === true
			}))
		: own.map((login) => {
				const known = ran.find((one) => one.name === login.name);
				if (known === undefined) return { ...login, account: null };
				return { ...login, paths: known.paths, account: known.account, signedOut: false };
			});
	// one login has nothing to choose between, also where several entries are the one
	if (logins.length < 2) return [];
	return logins.map(({ name, paths, owner, account, signedOut }) => {
		if (signedOut === true) return { name, account, state: 'signedOut', pause: null };
		const held = sharedLoginPauses(paths.map((path) => fileLoginPauses(path, owner))).read(now);
		if (held === null) return { name, account, state: 'free', pause: null };
		const { limit, window, until } = held;
		return { name, account, state: 'paused', pause: { name, limit, window, until } };
	});
}

// Whether a Pause's limit is a login's, not the repo's Daily limit or no limit at all.
export const isLoginLimit = (value: unknown): value is LoginLimit =>
	value === 'usage' || value === 'reserve' || value === 'overage';

const iso = (value: unknown): string | null =>
	typeof value === 'string' && !Number.isNaN(Date.parse(value)) ? value : null;

// Whose the file says its Pause is; undefined for anything that names nobody, so such a Pause holds every run.
function ownerIn(value: unknown): PauseOwner | undefined {
	if (typeof value !== 'object' || value === null) return undefined;
	const v: ReadonlyMap<string, unknown> = new Map(Object.entries(value));
	const email = v.get('email');
	const organization = v.get('organization');
	const fingerprint = v.get('fingerprint');
	if (v.get('kind') === 'account' && typeof email === 'string' && email !== '')
		return {
			kind: 'account',
			email,
			organization: typeof organization === 'string' ? organization : null
		};
	if (v.get('kind') === 'token' && typeof fingerprint === 'string' && fingerprint !== '')
		return { kind: 'token', fingerprint };
	return undefined;
}

// A Pause read from a file; null for anything that is not one, a file edited by hand never a fault.
function parse(value: unknown): LoginPause | null {
	if (typeof value !== 'object' || value === null) return null;
	const v: ReadonlyMap<string, unknown> = new Map(Object.entries(value));
	const limit = v.get('limit');
	const window = v.get('window');
	const fill = v.get('fill');
	const reserve = v.get('reserve');
	const until = iso(v.get('until'));
	const owner = ownerIn(v.get('owner'));
	if (!isLoginLimit(limit) || until === null) return null;
	return {
		...(owner === undefined ? {} : { owner }),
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

// What a login's file holds, whether or not its time has passed; null when it holds no Pause.
function inFile(path: string): LoginPause | null {
	try {
		return parse(JSON.parse(readFileSync(path, 'utf8')));
	} catch {
		return null;
	}
}

const ahead = (pause: LoginPause, now: Date): boolean => Date.parse(pause.until) > now.getTime();

// The Pause in the login's file at `path` whose time has not passed at `now`, whoever's it is; null when there is none. It reads only.
export function readLoginPause(path: string, now: Date): LoginPause | null {
	const pause = inFile(path);
	return pause !== null && ahead(pause, now) ? pause : null;
}

// A login's store as one run sees it, which it reads before it starts work and writes when a Session reached the limit. A stored Pause that does not hold the run (`holdsRun`) is not there for it: it is not read, lifted or forgotten.
export interface LoginPauses {
	readonly read: (now: Date) => LoginPause | null;
	// stores a Pause as the run's own; one that ends sooner than the stored one that still holds the run is left out, so the longest stands. Of two that end together, one that a setting of the person's can end gives way to one it cannot (`outranks`). A stored one that does not hold the run gives way whichever ends later, as the file holds one Pause.
	readonly write: (pause: LoginPause, now: Date) => void;
	// takes the file away once its Pause has passed
	readonly forget: (now: Date) => void;
	// takes the file away while it holds the run on `limit`, for a person whose new setting lets the run go on past it
	readonly lift: (now: Date, limit: 'reserve' | 'overage') => void;
	// true on the Pauses of a Login pool with several logins (`poolPauses`): each login's is stored as its Session reaches the limit, and `read` gives one only while no login can take a Session (`pickLogin`)
	readonly pooled?: true;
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

// The store in the file at `path`, for a run that bills `run`; null for a run that nobody can be named for.
export function fileLoginPauses(path: string, run: PauseOwner | null = null): LoginPauses {
	const read = (now: Date) => {
		const pause = readLoginPause(path, now);
		return pause !== null && holdsRun(pause, run) ? pause : null;
	};
	return {
		read,
		write: (pause, now) => {
			const held = read(now);
			const longer = held === null ? 1 : Date.parse(pause.until) - Date.parse(held.until);
			if (held !== null && (longer < 0 || (longer === 0 && !outranks(pause, held)))) return;
			mkdirSync(dirname(path), { recursive: true });
			const temp = `${path}.${String(process.pid)}.tmp`;
			const own = run === null ? pause : { ...pause, owner: run };
			writeFileSync(temp, `${JSON.stringify(own, null, '\t')}\n`);
			renameSync(temp, path);
		},
		forget: (now) => {
			const stored = inFile(path);
			if (stored !== null && (ahead(stored, now) || !holdsRun(stored, run))) return;
			rmSync(path, { force: true });
		},
		lift: (now, limit) => {
			if (read(now)?.limit === limit) rmSync(path, { force: true });
		}
	};
}

// The store of one login that several config folders are signed in to, each folder's own in `stores`: a Pause in any of them holds it, the longest first. It writes to the first folder, whose login is the one used.
export function sharedLoginPauses(stores: readonly LoginPauses[]): LoginPauses {
	return {
		read: (now) =>
			stores
				.map((store) => store.read(now))
				.reduce<LoginPause | null>((held, pause) => {
					if (pause === null || held === null) return pause ?? held;
					const longer = Date.parse(pause.until) - Date.parse(held.until);
					return longer > 0 || (longer === 0 && outranks(pause, held)) ? pause : held;
				}, null),
		write: (pause, now) => stores[0]?.write(pause, now),
		forget: (now) => {
			for (const store of stores) store.forget(now);
		},
		lift: (now, limit) => {
			for (const store of stores) store.lift(now, limit);
		}
	};
}

// Whether a login that holds `pause` can still go on by spending paid overage. One on Claude's own usage limit was refused with no overage offered, and the room a Pause on the Usage reserve keeps is the person's.
export const canSpendOverage = (pause: LoginPause): boolean =>
	pause.limit === 'overage' && pause.overageUsedUp !== true;

// What the pool's rules read of one login: the Pause it holds, and whether the run skips it, as it failed to authenticate there.
interface HeldLogin {
	readonly pause: LoginPause | null;
	readonly signedOut?: boolean;
}

// The login of a Login pool the next Session starts on, by the Pause each holds in the pool's order (docs/adr/0076): the first that holds none, on its plan's own room. With every login held, `useOverage` lets the first that can still spend paid overage go on, and it keeps its Pause, so a login whose window resets is picked before it. One that is signed out is never picked. Null when none can take a Session.
export function pickLogin(
	held: readonly HeldLogin[],
	useOverage: boolean
): { readonly index: number; readonly spends: boolean } | null {
	const free = held.findIndex(({ pause, signedOut }) => signedOut !== true && pause === null);
	if (free !== -1) return { index: free, spends: false };
	if (!useOverage) return null;
	const over = held.findIndex(
		({ pause, signedOut }) => signedOut !== true && pause !== null && canSpendOverage(pause)
	);
	return over === -1 ? null : { index: over, spends: true };
}

// The Pause of a whole Login pool (docs/adr/0076), from the one each login holds, in the pool's order: null while a login can take a Session (`pickLogin`), and when all are signed out, which no wait mends. A signed-out login neither holds the pool nor frees it. It is the one that ends first, as the run goes on then on that login, with every login's own beside it; its reset is that end, whether or not the limit gave one. A pool of one login is paused as that login is, whatever `useOverage` says: a run on one login takes its Pause on overage away instead (`liftOverage`).
export function poolPause(
	held: readonly (HeldLogin & { readonly name: string })[],
	useOverage = false
): LoginPause | null {
	const usable = held.filter((login) => login.signedOut !== true);
	const paused = usable.flatMap(({ name, pause }) => (pause === null ? [] : [{ name, pause }]));
	const [one] = paused;
	if (one === undefined || paused.length < usable.length) return null;
	if (held.length === 1) return one.pause;
	if (pickLogin(held, useOverage) !== null) return null;
	const first = paused.reduce((a, b) =>
		Date.parse(b.pause.until) < Date.parse(a.pause.until) ? b : a
	).pause;
	return {
		...first,
		reset: first.until,
		logins: paused.map(({ name, pause: { limit, window, until } }) => ({
			name,
			limit,
			window,
			until
		}))
	};
}

// The Pauses of a Login pool as its run sees them, under the person's `useOverage` in force and with the logins the run found `signedOut`. Nothing is stored for the pool itself: it is paused by what its logins hold.
export const poolPauses = (
	logins: readonly { readonly name: string; readonly pauses: LoginPauses }[],
	useOverage: () => boolean = () => false,
	signedOut: (name: string) => boolean = () => false
): LoginPauses => ({
	pooled: true,
	read: (now) =>
		poolPause(
			logins.map(({ name, pauses }) => ({
				name,
				pause: pauses.read(now),
				signedOut: signedOut(name)
			})),
			useOverage()
		),
	write: () => undefined,
	forget: (now) => {
		for (const { pauses } of logins) pauses.forget(now);
	},
	lift: (now, limit) => {
		for (const { pauses } of logins) pauses.lift(now, limit);
	}
});

const LIMIT_WORDS: Readonly<Record<LoginLimit, string>> = {
	usage: "Claude's usage limit",
	reserve: 'the Usage reserve',
	overage: 'paid overage'
};

// What a run says as it starts when the file at `path` holds a Pause still ahead that does not hold it: which limit, until when and whose. Null when there is none. It can name an account, so it is for the person's own machine only.
export function passedPauseWords(
	path: string,
	run: PauseOwner | null,
	now: Date,
	zone?: string
): string | null {
	const pause = readLoginPause(path, now);
	const by = pause?.owner;
	if (pause === null || by === undefined || run === null || holdsRun(pause, run)) return null;
	const until = localTime(new Date(pause.until), now, zone);
	return `going on past a stored pause on ${LIMIT_WORDS[pause.limit]}, until ${until}: ${whoseWords(by, run)}`;
}

function whoseWords(by: PauseOwner, run: PauseOwner): string {
	if (by.kind === 'token')
		return run.kind === 'token'
			? "it is another saved token's"
			: "it is a saved token's, not known to be this account's";
	const account = claudeAccountWords({ ...by, kind: 'known' });
	return run.kind === 'account'
		? `it is another Claude account's, ${account}`
		: `it is ${account}'s, not known to be this saved token's`;
}

// The Pause to store for a Session that reached a limit: null for a Pause that is no login's (the daily limit's, or none). `resetsAt` is the limit's reset in epoch seconds; with none still ahead, the Pause lasts `lookMs`, as the run waits it out, but one on the Usage reserve its window's full length (`noResetWaitMs`).
export function loginPauseOf(
	pause: { readonly resetsAt?: number; readonly limit?: LimitFacts },
	now: Date,
	lookMs: number
): LoginPause | null {
	const facts = pause.limit;
	if (facts === undefined || !isLoginLimit(facts.limit)) return null;
	const reset = pause.resetsAt === undefined ? null : new Date(pause.resetsAt * 1000);
	const stillAhead = reset !== null && reset.getTime() > now.getTime();
	return {
		limit: facts.limit,
		window: facts.window,
		fill: facts.fill,
		...(facts.reserve === undefined ? {} : { reserve: facts.reserve }),
		...(facts.overageUsedUp === true ? { overageUsedUp: true } : {}),
		reset: reset === null ? null : reset.toISOString(),
		until: (stillAhead
			? reset
			: new Date(now.getTime() + noResetWaitMs(facts, lookMs))
		).toISOString(),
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
	...(pause.logins === undefined ? {} : { logins: pause.logins }),
	reset: pause.reset,
	work: null
});
