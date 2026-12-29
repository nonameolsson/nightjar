// Which login of a Login pool each Session starts on, and the moves between two of them: the login left, the login taken and why (docs/adr/0076). A login is named by its entry in the pool alone, as the Logbook keeps what this says.
import { localTime, loginLimitWords, type PausedLogin, type PauseWindow } from './limit.js';

// A login a Session cannot start on now, and why: the limit its Pause is on, or that it is signed out: it was as the run started, or failed to authenticate since.
export type HeldLogin =
	| {
			readonly name: string;
			readonly why: PausedLogin['limit'];
			readonly window: PauseWindow | null;
			readonly until: string;
	  }
	| { readonly name: string; readonly why: 'signedOut' };

// What a Session on the pool tells as it starts on a login.
export interface LoginStart {
	readonly session: string;
	readonly login: string;
	// the other logins of the pool that are not free now
	readonly held: readonly HeldLogin[];
	// true where the terminal has said the move already, as a limit or a failed login cut the Session off
	readonly said: boolean;
}

// Why work moved: what holds the login it left, or `free` where that one is free and the one taken comes before it in the pool and has room again.
export const MOVE_REASONS = ['usage', 'reserve', 'overage', 'signedOut', 'free'] as const;
export type MoveReason = (typeof MOVE_REASONS)[number];

export interface LoginMove {
	readonly from: string;
	readonly to: string;
	readonly why: MoveReason;
	// the usage window and the end of the Pause that holds the login left; absent for any other reason
	readonly window?: PauseWindow | null;
	readonly until?: string;
}

// Follows one piece of work from login to login: gives the move each start of a Session is, or null when it stays where it was. A Session that ran before is compared with its own last login (`before` knows those of an earlier run), so two Sessions side by side each move for themselves; a new one with the login the work's last Session started on.
export function loginMoves(
	before: (session: string) => string | null
): (start: LoginStart) => LoginMove | null {
	const bySession = new Map<string, string>();
	let last: string | null = null;
	return ({ session, login, held }) => {
		const from = bySession.get(session) ?? before(session) ?? last;
		bySession.set(session, login);
		last = login;
		if (from === null || from === login) return null;
		const left = held.find((one) => one.name === from);
		if (left === undefined) return { from, to: login, why: 'free' };
		if (left.why === 'signedOut') return { from, to: login, why: 'signedOut' };
		return { from, to: login, why: left.why, window: left.window, until: left.until };
	};
}

// Why the work left the login, in words: `at` writes the end of its Pause.
export function moveReason(move: LoginMove, at: (until: string) => string): string {
	if (move.why === 'free') return `the login ${move.to} is free again and comes first in the pool`;
	if (move.why === 'signedOut') return `the login ${move.from} is signed out`;
	const until = move.until === undefined ? '' : ` until ${at(move.until)}`;
	const limit = loginLimitWords({ limit: move.why, window: move.window ?? null });
	return `the login ${move.from} is paused on ${limit}${until}`;
}

// The terminal's line for a move between two Sessions.
export const moveLine = (move: LoginMove, now: Date): string =>
	`${moveReason(move, (until) => localTime(new Date(until), now))}; the work goes on from the login ${move.from} to the login ${move.to}`;
