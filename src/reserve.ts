// The Usage reserve (docs/adr/0019): the percent of each usage limit window the person keeps for their own use of Claude. A Session's own limit events say how full a window is, so the reading is taken from them as they come; once a window is as full as 100 minus the reserve, the Pause is stored for the Claude login and no Session starts until that window resets.
import { reservePauseOf, type LoginPauses } from './login-pause.js';
import type { Session, SessionResult } from './session.js';
import { why } from './say.js';

export interface ReserveOptions {
	// the person's `usageReserve` now, 0 to 99, undefined when none is kept: a running Nightjar picks up a change (docs/adr/0067)
	readonly reserve: () => number | undefined;
	// the Claude login's Pause, which every run on the login reads
	readonly login: LoginPauses;
	readonly now: () => Date;
	readonly say: (line: string) => void;
}

// Takes away the login's Pause on the reserve when the window has room under `reserve`, the Usage reserve now (undefined: none is kept), so a run goes on before the window resets. A Pause on Claude's own usage limit or on paid overage stays, and so does one that did not say how full its window was, unless no reserve is kept. A store that cannot be changed is said, and the Pause holds.
export function liftReserve(
	reserve: number | undefined,
	o: Pick<ReserveOptions, 'login' | 'now' | 'say'>
): void {
	const now = o.now();
	const held = o.login.read(now);
	if (held?.limit !== 'reserve') return;
	const room = reserve === undefined || (held.fill !== null && held.fill < 100 - reserve);
	if (!room) return;
	try {
		o.login.lift(now, 'reserve');
	} catch (error) {
		o.say(`could not end the Claude login's pause on your Usage reserve: ${why(error)}`);
	}
}

// Takes away the login's Pause on paid overage once the person's `useOverage` allows the spending, so a run goes on before the window resets. One whose paid overage is itself used up stays, as the setting cannot go past it.
export function liftOverage(
	useOverage: boolean | undefined,
	o: Pick<ReserveOptions, 'login' | 'now' | 'say'>
): void {
	if (useOverage !== true) return;
	const now = o.now();
	const held = o.login.read(now);
	if (held?.limit !== 'overage' || held.overageUsedUp === true) return;
	try {
		o.login.lift(now, 'overage');
	} catch (error) {
		o.say(`could not end the Claude login's pause on paid overage: ${why(error)}`);
	}
}

// Takes away the Pauses of the run's logins, each its own in `logins`, that its settings in force let it go on past: as it starts, as a setting changes, and as a paused run looks whether it may go on. On a Login pool a Pause on paid overage stays, so the plan's room on every login is spent first: with none free, `pickLogin` (src/login-pause.ts) picks the one that spends overage under its Pause (docs/adr/0076).
export function liftPauses(
	logins: readonly LoginPauses[],
	settings: { readonly usageReserve?: number; readonly useOverage?: boolean },
	o: Pick<ReserveOptions, 'now' | 'say'>
): void {
	for (const login of logins) liftReserve(settings.usageReserve, { ...o, login });
	const [only, ...others] = logins;
	if (only !== undefined && others.length === 0)
		liftOverage(settings.useOverage, { ...o, login: only });
}

// A Session that stores the Pause the Usage reserve asks for as its limit events come in, and that never starts while a Pause on the reserve holds: it settles as the limit reached at once, so the work in flight keeps what it has and no Session is started only to look at the window again. A Session that is running when the reserve is reached finishes.
export function reservedSession(run: Session, o: ReserveOptions): Session {
	return (req) => {
		const held = o.login.read(o.now());
		if (held?.limit === 'reserve') {
			const refused: SessionResult = {
				kind: 'rate-limited',
				limit: 'reserve',
				window: held.window,
				fill: held.fill,
				...(held.reserve === undefined ? {} : { reserve: held.reserve }),
				resetsAt: held.reset === null ? null : Date.parse(held.reset) / 1000,
				sessionId: req.resume ?? req.sessionId
			};
			return Promise.resolve(refused);
		}
		return run({
			...req,
			onReading: (reading) => {
				req.onReading?.(reading);
				const now = o.now();
				const reserve = o.reserve();
				const stored = reserve === undefined ? null : reservePauseOf(reading, reserve, now);
				if (stored === null) return;
				try {
					o.login.write(stored, now);
				} catch (error) {
					o.say(`could not store the pause for the Claude login's other runs: ${why(error)}`);
				}
			}
		});
	};
}
