// The Usage reserve (docs/adr/0019): the percent of each usage limit window the person keeps for their own use of Claude. A Session's own limit events say how full a window is, so the reading is taken from them as they come; once a window is as full as 100 minus the reserve, the Pause is stored for the Claude login and no Session starts until that window resets.
import { reservePauseOf, type LoginPauses } from './login-pause.js';
import type { Session, SessionResult } from './session.js';
import { why } from './say.js';

export interface ReserveOptions {
	// the person's `usageReserve`, 0 to 99
	readonly reserve: number;
	// the Claude login's Pause, which every run on the login reads
	readonly login: LoginPauses;
	readonly now: () => Date;
	// how long the Pause lasts when the reading gave no reset still ahead
	readonly lookMs: number;
	readonly say: (line: string) => void;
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
				const stored = reservePauseOf(reading, o.reserve, now, o.lookMs);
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
