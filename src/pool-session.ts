// The Sessions of a run on a Login pool with several logins (docs/adr/0076): each starts on the first login no Pause holds, and one that a limit cuts off goes on at once on the next. Paid overage is spent only once none is free. Every line it says names a login by its entry in the pool.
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
import type { PoolLogin } from './login-pool.js';
import { MOVED_PROMPT } from './prompt.js';
import { why } from './say.js';
import type { Session, SessionRequest, SessionResult } from './session.js';
import type { ClaudeAccount } from './status-shape.js';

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
function poolStore(store: LoginPauses, several: boolean, say: (line: string) => void): LoginPauses {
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
		},
		forget: (now) => store.forget(now),
		lift: (now, limit) => {
			if (own?.limit === limit) own = null;
			store.lift(now, limit);
		}
	};
}

// The logins of `pool` a run can use, in its order: each signed-in entry, one for those on one account.
export function runLogins(
	pool: readonly PoolLogin[],
	say: (line: string) => void
): readonly RunLogin[] {
	const usable = pool.filter((login) => login.signedOut === null && login.sameAs === null);
	return usable.map(({ name, env, account }) => {
		const again = pool.filter((login) => login.sameAs === name);
		const paths = [env, ...again.map((login) => login.env)].map((of) => loginPausePath(of));
		const owner = pauseOwner(account, null);
		const store = sharedLoginPauses(paths.map((path) => fileLoginPauses(path, owner)));
		return { name, account, paths, pauses: poolStore(store, usable.length > 1, say) };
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

export interface PoolOptions {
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

// How a Session ends when every login holds a Pause: with the limit that cut it off, so its work is kept, or as one that never started.
function allPaused(held: LoginPause, cut: Limited | null, sessionId: string): SessionResult {
	const facts = {
		resetsAt: epoch(held.until),
		...(held.logins === undefined ? {} : { logins: held.logins })
	};
	if (cut !== null) return { ...cut, ...facts };
	return {
		kind: 'rate-limited',
		limit: held.limit,
		window: held.window,
		fill: held.fill,
		...(held.reserve === undefined ? {} : { reserve: held.reserve }),
		...(held.overageUsedUp === true ? { overageUsedUp: true as const } : {}),
		...facts,
		refused: true,
		sessionId
	};
}

// What the next login is asked to do for the request a limit cut off: the same Session goes on, or starts again where nothing of it was kept, in what is left of its time.
function movedRequest(req: SessionRequest, id: string, resumes: boolean, minutes: number) {
	const next: SessionRequest = { ...req, minutes };
	if (!resumes) return next;
	const prompt = withAnswerLimits(MOVED_PROMPT, req.schema);
	return { ...next, prompt, sessionId: id, resume: id };
}

// The Pause to store on a login for the limit that ended its Session; `held` is the one it holds already, where the limit says it can spend no more paid overage. It then keeps the time its own window resets, marked as used up, whenever the overage's own limit resets, so it is passed over until its plan has room.
function pauseReached(reached: LoginPause, held: LoginPause | null): LoginPause {
	if (held?.limit !== 'overage') return reached;
	const longer = Date.parse(reached.until) > Date.parse(held.until);
	return reached.limit === 'usage' && longer
		? reached
		: { ...held, overageUsedUp: true, at: reached.at };
}

// A Session on the pool. The login is picked as the Session starts (`pickLogin`), so Slots may be on different ones, and a login whose Pause has ended is picked again by the pool's order. A limit's Pause is stored on the login that reached it, and the Session goes on with the next free one: one Session to its caller, under one cap. Only a Session started with every login held may spend paid overage, where the person allows it. It ends on the limit once no login can take it.
export function pooledSession(
	logins: readonly { readonly login: RunLogin; readonly session: Session }[],
	o: PoolOptions
): Session {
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
		let cut: { readonly result: Limited; readonly login: RunLogin } | null = null;
		for (;;) {
			const now = o.now();
			const read = logins.map(({ login }) => ({ name: login.name, pause: login.pauses.read(now) }));
			const useOverage = o.useOverage();
			const held = poolPause(read, useOverage);
			if (held !== null) return allPaused(held, cut?.result ?? null, next.resume ?? next.sessionId);
			const picked = pickLogin(read, useOverage);
			const on = picked === null ? undefined : logins[picked.index];
			if (picked === null || on === undefined)
				throw new Error('a Login pool holds at least one login');
			const { login, session } = on;
			if (cut !== null) o.say(movedWords(cut.login, { login, ...picked }, next, now));
			const env = profileEnv(login.name, req.env);
			const got = await started(session, { ...next, env }, picked.spends);
			if (got.kind === 'signed-out') return { ...got, env };
			if (got.kind !== 'rate-limited') return got;
			const at = o.now();
			const { resetsAt, ...limit } = got;
			const reached = loginPauseOf(
				{ ...(resetsAt === null ? {} : { resetsAt }), limit },
				at,
				o.pauseMs()
			);
			// the Usage reserve's own Pause is stored where the reading was
			if (reached !== null && got.limit !== 'reserve') {
				const refused = picked.spends || got.overageUsedUp === true;
				const before = refused ? login.pauses.read(at) : null;
				login.pauses.write(pauseReached(reached, before), at);
			}
			if (req.signal?.aborted === true) return got;
			cut = { result: got, login };
			const left = Math.ceil(req.minutes - (at.getTime() - startedAt) / 60_000);
			next = movedRequest(req, got.sessionId, o.resumable(got.sessionId), Math.max(1, left));
		}
	};
}

function movedWords(
	from: RunLogin,
	to: { readonly login: RunLogin; readonly spends: boolean },
	next: SessionRequest,
	now: Date
): string {
	const held = from.pauses.read(now);
	const paused =
		held === null
			? 'reached a limit'
			: `is paused on ${loginLimitWords(held)} until ${localTime(new Date(held.until), now)}`;
	const goes = next.resume === undefined ? 'starts again on' : 'goes on with';
	const billed = to.spends
		? ', which spends paid overage past its plan, as no login in your Login pool is free'
		: '';
	return `the login ${from.name} ${paused}; its Session ${goes} the login ${to.login.name}${billed}`;
}
