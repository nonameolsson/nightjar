// The Sessions of a run on a Login pool with several logins (docs/adr/0076): each starts on the first login no Pause holds, and one that a limit cuts off goes on at once on the next. Every line it says names a login by its entry in the pool.
import { profileEnv } from './account.js';
import { withAnswerLimits } from './answer-limits.js';
import { localTime, loginLimitWords } from './limit.js';
import {
	fileLoginPauses,
	loginPauseOf,
	loginPausePath,
	pauseOwner,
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

// A login's store that also remembers what this run wrote, so a Pause whose file cannot be written still holds the login for this run, and no Session is sent to it again and again.
function remembering(store: LoginPauses, say: (line: string) => void): LoginPauses {
	let own: LoginPause | null = null;
	return {
		read: (now) =>
			store.read(now) ?? (own !== null && Date.parse(own.until) > now.getTime() ? own : null),
		write: (pause, now) => {
			try {
				store.write(pause, now);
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
	return pool
		.filter((login) => login.signedOut === null && login.sameAs === null)
		.map(({ name, env, account }) => {
			const again = pool.filter((login) => login.sameAs === name);
			const paths = [env, ...again.map((login) => login.env)].map((of) => loginPausePath(of));
			const owner = pauseOwner(account, null);
			const stores = paths.map((path) => fileLoginPauses(path, owner));
			return { name, account, paths, pauses: remembering(sharedLoginPauses(stores), say) };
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

// A Session on the pool. The login is picked as the Session starts, so Slots may be on different ones, and a login whose Pause has ended is picked again by the pool's order. A limit's Pause is stored on the login that reached it, and the Session goes on with the next free one: one Session to its caller, under one cap. It ends on the limit only when no login is free.
export function pooledSession(
	logins: readonly { readonly login: RunLogin; readonly session: Session }[],
	o: PoolOptions
): Session {
	return async (req) => {
		const startedAt = o.now().getTime();
		let next = req;
		let cut: { readonly result: Limited; readonly login: RunLogin } | null = null;
		for (;;) {
			const now = o.now();
			const read = logins.map(({ login }) => ({ name: login.name, pause: login.pauses.read(now) }));
			const held = poolPause(read);
			if (held !== null) return allPaused(held, cut?.result ?? null, next.resume ?? next.sessionId);
			const free = logins[read.findIndex(({ pause }) => pause === null)];
			if (free === undefined) throw new Error('a Login pool holds at least one login');
			const { login, session } = free;
			if (cut !== null) o.say(movedWords(cut.login, login, next.resume !== undefined, now));
			const env = profileEnv(login.name, req.env);
			const got = await session({ ...next, env });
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
			if (reached !== null && got.limit !== 'reserve') login.pauses.write(reached, at);
			if (req.signal?.aborted === true) return got;
			cut = { result: got, login };
			const left = Math.ceil(req.minutes - (at.getTime() - startedAt) / 60_000);
			next = movedRequest(req, got.sessionId, o.resumable(got.sessionId), Math.max(1, left));
		}
	};
}

function movedWords(from: RunLogin, to: RunLogin, resumes: boolean, now: Date): string {
	const held = from.pauses.read(now);
	const paused =
		held === null
			? 'reached a limit'
			: `is paused on ${loginLimitWords(held)} until ${localTime(new Date(held.until), now)}`;
	return `the login ${from.name} ${paused}; its Session ${resumes ? 'goes on with' : 'starts again on'} the login ${to.name}`;
}
