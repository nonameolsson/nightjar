// The Sessions of a run on a Login pool with several logins (docs/adr/0076): each starts on the first login no Pause holds, and one that a limit or a failed login cuts off goes on at once on the next. Paid overage is spent only once none is free. Every line it says names a login by its entry in the pool.
import { profileEnv } from './account.js';
import { withAnswerLimits } from './answer-limits.js';
import { localTime, loginLimitWords, type LimitReading } from './limit.js';
import {
	canSpendOverage,
	fileLoginPauses,
	loginPauseOf,
	loginPausePath,
	pauseOwner,
	pickLogin,
	poolPause,
	sharedLoginPauses,
	type LoginPause,
	type LoginPauses
} from './login-pause.js';
import type { HeldLogin } from './login-moves.js';
import { poolEntries, type PoolLogin } from './login-pool.js';
import { MOVED_PROMPT, SIGNED_OUT_PROMPT } from './prompt.js';
import { why } from './say.js';
import type { Session, SessionRequest, SessionResult } from './session.js';
import type { ClaudeAccount, RunLoginAt } from './status-shape.js';

// One login of the pool as a run uses it. Entries signed in to one account are one login, the first of them.
export interface RunLogin {
	// its entry in the person's `profiles`
	readonly name: string;
	readonly account: ClaudeAccount;
	// the file its Pause is kept in first, then those of the entries on the same account, whose Pause holds it too
	readonly paths: readonly string[];
	readonly pauses: LoginPauses;
}

// A login's store on a pool. It remembers a Pause whose file could not be written, which holds the login for this run all the same, so no Session is sent to it again and again. And on a pool of `several`, of a Pause on the Usage reserve and one on paid overage it keeps the reserve's, whichever came first, so a login past the person's reserve is never picked to spend overage.
function poolStore(
	store: LoginPauses,
	several: boolean,
	say: (line: string) => void,
	changed: () => void
): LoginPauses {
	let own: LoginPause | null = null;
	const read = (now: Date) =>
		own !== null && Date.parse(own.until) > now.getTime() ? own : store.read(now);
	return {
		read,
		write: (pause, now) => {
			const held = several ? read(now) : null;
			if (held?.limit === 'reserve' && pause.limit === 'overage') return;
			try {
				if (pause.limit === 'reserve' && held !== null && canSpendOverage(held))
					store.lift(now, 'overage');
				store.write(pause, now);
				own = null;
			} catch (error) {
				own = pause;
				say(`could not store the pause for the Claude login's other runs: ${why(error)}`);
			}
			changed();
		},
		forget: (now) => store.forget(now),
		lift: (now, limit) => {
			if (own?.limit === limit) own = null;
			store.lift(now, limit);
			changed();
		}
	};
}

// The logins of `pool` a run can use, in its order: each signed-in entry, one for those on one account. `changed` hears that a login may have been paused or freed.
export function runLogins(
	pool: readonly PoolLogin[],
	say: (line: string) => void,
	changed: () => void = () => undefined
): readonly RunLogin[] {
	const usable = pool.filter((login) => login.signedOut === null && login.sameAs === null);
	return usable.map((login) => {
		const { name, account } = login;
		const paths = pausePathsOf(pool, login);
		const owner = pauseOwner(account, null);
		const store = sharedLoginPauses(paths.map((path) => fileLoginPauses(path, owner)));
		return { name, account, paths, pauses: poolStore(store, usable.length > 1, say, changed) };
	});
}

// The files a login's Pause is kept in: its own, then those of the entries on the same account.
const pausePathsOf = (pool: readonly PoolLogin[], login: PoolLogin): readonly string[] =>
	[login, ...pool.filter((one) => one.sameAs === login.name)].map((one) => loginPausePath(one.env));

// The whole pool as status.json shows it, in its order, one for those on one account: each entry with its Pause at `now` or that it is free, and one that is signed out, from the start or since.
export function shownPool(
	pool: readonly PoolLogin[],
	logins: readonly RunLogin[],
	signedOut: (name: string) => boolean,
	now: Date
): readonly RunLoginAt[] {
	return poolEntries(pool).map((entry): RunLoginAt => {
		const { name, account } = entry;
		const own = logins.find((login) => login.name === name);
		if (own === undefined) {
			const paths = pausePathsOf(pool, entry);
			return { name, paths, account, signedOut: true, fromStart: true };
		}
		const held = own.pauses.read(now);
		return {
			name,
			paths: own.paths,
			account,
			...(signedOut(name) ? { signedOut: true } : {}),
			pause: held === null ? null : { limit: held.limit, window: held.window, until: held.until }
		};
	});
}

// `run` with each limit reading marked with the login it came from, so none is judged or shown as another's.
export function readingsFrom(run: Session, { name, paths }: RunLogin): Session {
	const from = { ...(paths[0] === undefined ? {} : { login: paths[0] }), loginName: name };
	return (req) => {
		const { onLimit, onOverage } = req;
		return run({
			...req,
			...(onLimit === undefined ? {} : { onLimit: (read) => onLimit({ ...read, ...from }) }),
			...(onOverage === undefined ? {} : { onOverage: (read) => onOverage({ ...read, ...from }) })
		});
	};
}

type Limited = Extract<SessionResult, { kind: 'rate-limited' }>;
type SignedOut = Extract<SessionResult, { kind: 'signed-out' }>;

// The logins of a run's Login pool that failed to authenticate since it started. The run keeps them in memory alone and starts no more Sessions on them: another run may still use one, and so may this one once it is started again.
export interface SignedOutLogins {
	readonly has: (name: string) => boolean;
	// skips a login from now on; one that is skipped already changes nothing, so several Slots that meet it together say it once
	readonly skip: (name: string) => void;
	// the pool's entries, which a Session that finds every login signed out ends with
	readonly entries: readonly string[];
	// those of them that were signed out as the run started, which it never had: work an earlier run left on one moves for that
	readonly fromStart: readonly HeldLogin[];
}

// `logins` are those the run started with, `entries` all of the pool's, and `told` hears of each login once, with whether another is left.
export function signedOutLogins(
	logins: readonly RunLogin[],
	entries: readonly string[],
	told: (name: string, left: boolean) => void
): SignedOutLogins {
	const out = new Set<string>();
	return {
		has: (name) => out.has(name),
		skip: (name) => {
			if (out.has(name)) return;
			out.add(name);
			told(
				name,
				logins.some((login) => !out.has(login.name))
			);
		},
		entries,
		fromStart: entries
			.filter((name) => !logins.some((login) => login.name === name))
			.map((name) => ({ name, why: 'signedOut' }))
	};
}

// `run` on the only login of a Login pool the run can use: once it is signed out, so is the pool.
export function onlyLogin(run: Session, login: RunLogin, signedOut: SignedOutLogins): Session {
	return async (req) => {
		const held = signedOut.fromStart;
		req.onLogin?.({ session: idOf(req), login: login.name, held, said: false });
		const got = { ...(await run(req)), login: login.name };
		if (got.kind !== 'signed-out') return got;
		signedOut.skip(login.name);
		return { ...got, logins: signedOut.entries };
	};
}

// The id a request's Session goes by: the one it resumes, else its new one.
const idOf = (req: SessionRequest) => req.resume ?? req.sessionId;

export interface PoolOptions {
	readonly signedOut: SignedOutLogins;
	readonly now: () => Date;
	// how long a login whose limit gave no reset is left alone (docs/adr/0019), as the settings in force have it
	readonly pauseMs: () => number;
	readonly say: (line: string) => void;
	// whether a Session can be resumed: one cut off before it kept a transcript starts again instead
	readonly resumable: (id: string) => boolean;
	// the person's `useOverage` now: whether a Session may spend paid overage once no login is free
	readonly useOverage: () => boolean;
	// told each reading of a Session that spends it, and that none does any more as one starts on a login's own room
	readonly onOverage: (reading: LimitReading) => void;
	readonly offOverage: () => void;
}

const epoch = (at: string | null): number | null => (at === null ? null : Date.parse(at) / 1000);

// How a Session ends when every login holds a Pause: with the limit that cut it off, so its work is kept, or as one that never started. `cutOff`: a failed login did, last, and the Session can be resumed, so its work is kept whichever limit the Pause is on.
function allPaused(
	held: LoginPause,
	limited: Limited | null,
	sessionId: string,
	cutOff: boolean
): SessionResult {
	const facts = {
		resetsAt: epoch(held.until),
		...(held.logins === undefined ? {} : { logins: held.logins }),
		...(cutOff ? { cutOff: true as const } : {})
	};
	if (limited !== null) return { ...limited, ...facts };
	return {
		kind: 'rate-limited',
		limit: held.limit,
		window: held.window,
		fill: held.fill,
		...(held.reserve === undefined ? {} : { reserve: held.reserve }),
		...(held.overageUsedUp === true ? { overageUsedUp: true as const } : {}),
		...facts,
		...(cutOff ? {} : { refused: true as const }),
		sessionId
	};
}

// What the next login is asked to do for the request a limit or a failed login (`by`) cut off: the same Session goes on, or starts again where nothing of it was kept, in what is left of its time.
function movedRequest(
	req: SessionRequest,
	by: Limited | SignedOut,
	resumes: boolean,
	minutes: number
) {
	const next: SessionRequest = { ...req, minutes };
	if (!resumes) return next;
	const said = by.kind === 'signed-out' ? SIGNED_OUT_PROMPT : MOVED_PROMPT;
	const prompt = withAnswerLimits(said, req.schema);
	return { ...next, prompt, sessionId: by.sessionId, resume: by.sessionId };
}

// The Pause to store on a login for the limit that ended its Session; `held` is the one it holds already, where the limit says it can spend no more paid overage. It then keeps the time its own window resets, marked as used up, whenever the overage's own limit resets, so it is passed over until its plan has room.
function pauseReached(reached: LoginPause, held: LoginPause | null): LoginPause {
	if (held?.limit !== 'overage') return reached;
	const longer = Date.parse(reached.until) > Date.parse(held.until);
	return reached.limit === 'usage' && longer
		? reached
		: { ...held, overageUsedUp: true, at: reached.at };
}

// A Session on the pool. The login is picked as the Session starts (`pickLogin`), so Slots may be on different ones, and a login whose Pause has ended is picked again by the pool's order. A limit's Pause is stored on the login that reached it, and the Session goes on with the next free one: one Session to its caller, under one cap. A login that is signed out is skipped for the rest of the run, and its Session goes on in the same way. Only a Session started with every login held may spend paid overage, where the person allows it. It ends on the limit once no login can take it, and as signed out once every login is.
export function pooledSession(
	logins: readonly { readonly login: RunLogin; readonly session: Session }[],
	o: PoolOptions
): Session {
	// stores the Pause of the limit `got` on the login it cut a Session off on; the Usage reserve's own is stored where the reading was
	const storePause = (login: RunLogin, got: Limited, spends: boolean, at: Date) => {
		const { resetsAt, ...limit } = got;
		const reached = loginPauseOf(
			{ ...(resetsAt === null ? {} : { resetsAt }), limit },
			at,
			o.pauseMs()
		);
		if (reached === null || got.limit === 'reserve') return;
		const before = spends || got.overageUsedUp === true ? login.pauses.read(at) : null;
		login.pauses.write(pauseReached(reached, before), at);
	};
	// how many of the run's Sessions may spend paid overage now
	let spending = 0;
	const started = async (session: Session, req: SessionRequest, spends: boolean) => {
		if (!spends) {
			if (spending === 0) o.offOverage();
			return session({ ...req, useOverage: false });
		}
		spending += 1;
		try {
			return await session({ ...req, useOverage: true, onOverage: o.onOverage });
		} finally {
			spending -= 1;
		}
	};
	return async (req) => {
		const startedAt = o.now().getTime();
		let next = req;
		// what cut the Session off last, on which login, and the limit that did, where one has
		let cut: { readonly by: Limited | SignedOut; readonly login: RunLogin } | null = null;
		let limited: Limited | null = null;
		for (;;) {
			const now = o.now();
			const read = logins.map(({ login }) => ({
				name: login.name,
				pause: login.pauses.read(now),
				signedOut: o.signedOut.has(login.name)
			}));
			const useOverage = o.useOverage();
			const id = idOf(next);
			const held = poolPause(read, useOverage);
			if (held !== null) {
				const cutOff = cut?.by.kind === 'signed-out' && o.resumable(id);
				const ended = allPaused(held, limited, id, cutOff);
				return cut === null ? ended : { ...ended, login: cut.login.name };
			}
			const picked = pickLogin(read, useOverage);
			const on = picked === null ? undefined : logins[picked.index];
			// with none paused and none to pick, every login is signed out
			if (picked === null || on === undefined) {
				const last = cut === null ? {} : { login: cut.login.name };
				return { kind: 'signed-out', logins: o.signedOut.entries, sessionId: id, ...last };
			}
			const { login, session } = on;
			if (cut !== null) o.say(movedWords(cut, { login, ...picked }, next, now));
			req.onLogin?.({
				session: id,
				login: login.name,
				held: [
					...read.flatMap(heldLogin).filter((one) => one.name !== login.name),
					...o.signedOut.fromStart
				],
				said: cut !== null
			});
			const env = profileEnv(login.name, req.env);
			const ended = await started(session, { ...next, env }, picked.spends);
			const got = { ...ended, login: login.name };
			if (got.kind !== 'rate-limited' && got.kind !== 'signed-out') return got;
			const at = o.now();
			if (got.kind === 'signed-out') o.signedOut.skip(login.name);
			else {
				limited = got;
				storePause(login, got, picked.spends, at);
			}
			if (req.signal?.aborted === true) return got;
			cut = { by: got, login };
			const left = Math.ceil(req.minutes - (at.getTime() - startedAt) / 60_000);
			next = movedRequest(req, got, o.resumable(got.sessionId), Math.max(1, left));
		}
	};
}

// Why a Session cannot start on a login now; nothing for a free one.
function heldLogin(read: {
	readonly name: string;
	readonly pause: LoginPause | null;
	readonly signedOut: boolean;
}): HeldLogin[] {
	const { name, pause, signedOut } = read;
	if (signedOut) return [{ name, why: 'signedOut' }];
	if (pause === null) return [];
	return [{ name, why: pause.limit, window: pause.window, until: pause.until }];
}

function movedWords(
	cut: { readonly by: Limited | SignedOut; readonly login: RunLogin },
	to: { readonly login: RunLogin; readonly spends: boolean },
	next: SessionRequest,
	now: Date
): string {
	const from = cut.login;
	const goesOn = goesWords(to, next);
	// how to sign it in again was said once, as the run began to skip it
	if (cut.by.kind === 'signed-out')
		return `the login ${from.name} is signed out; its Session ${goesOn}`;
	const held = from.pauses.read(now);
	const paused =
		held === null
			? 'reached a limit'
			: `is paused on ${loginLimitWords(held)} until ${localTime(new Date(held.until), now)}`;
	return `the login ${from.name} ${paused}; its Session ${goesOn}`;
}

function goesWords(
	to: { readonly login: RunLogin; readonly spends: boolean },
	next: SessionRequest
): string {
	const goes = next.resume === undefined ? 'starts again on' : 'goes on with';
	const billed = to.spends
		? ', which spends paid overage past its plan, as no login in your Login pool is free'
		: '';
	return `${goes} the login ${to.login.name}${billed}`;
}
