// The moves between the logins of a Login pool: which start of a Session is one, and why (docs/adr/0076).
import { describe, expect, it } from 'vitest';
import {
	loginMoves,
	moveLine,
	moveReason,
	type HeldLogin,
	type LoginStart
} from './login-moves.js';

const now = new Date('2026-11-30T11:55:00.000Z');
const until = '2026-11-30T14:05:00.000Z';
const start = (session: string, login: string, held: readonly HeldLogin[] = []): LoginStart => ({
	session,
	login,
	held,
	said: false
});
const paused = (name: string, why: 'usage' | 'reserve' | 'overage' = 'usage'): HeldLogin => ({
	name,
	why,
	window: 'fiveHour',
	until
});

describe('the moves of one piece of work', () => {
	it('are none on its first Session, nor while it stays on its login', () => {
		const moved = loginMoves(() => null);
		expect(moved(start('a', 'work'))).toBeNull();
		expect(moved(start('a', 'work'))).toBeNull();
		expect(moved(start('b', 'work', [paused('home')]))).toBeNull();
	});

	it.each(['usage', 'reserve', 'overage'] as const)(
		'name both logins, the limit %s and until when it holds the one left',
		(why) => {
			const moved = loginMoves(() => null);
			moved(start('a', 'work'));
			expect(moved(start('a', 'home', [paused('work', why)]))).toEqual({
				from: 'work',
				to: 'home',
				why,
				window: 'fiveHour',
				until
			});
		}
	);

	it('say a login failed to authenticate, and one that is free again', () => {
		const moved = loginMoves(() => null);
		moved(start('a', 'work'));
		expect(moved(start('b', 'home', [{ name: 'work', why: 'signedOut' }]))).toEqual({
			from: 'work',
			to: 'home',
			why: 'signedOut'
		});
		expect(moved(start('c', 'work'))).toEqual({ from: 'home', to: 'work', why: 'free' });
	});

	it('are each Session’s own where two run side by side, and one for new Sessions after a move', () => {
		const moved = loginMoves(() => null);
		moved(start('standards', 'work'));
		moved(start('spec', 'work'));
		const held = [paused('work')];
		expect(moved(start('standards', 'home', held))).not.toBeNull();
		expect(moved(start('spec', 'home', held))).not.toBeNull();
		expect(moved(start('next', 'home', held))).toBeNull();
	});

	it('count the login an earlier run left the Session on', () => {
		const moved = loginMoves((session) => (session === 'cut' ? 'work' : null));
		expect(moved(start('cut', 'home', [paused('work')]))).toMatchObject({ from: 'work' });
	});
});

describe('the words of a move', () => {
	it('say both logins and the reason', () => {
		const move = { from: 'work', to: 'home' };
		const line = moveLine({ ...move, why: 'usage', window: 'weekly', until }, now);
		expect(line).toMatch(
			/^the login work is paused on Claude's weekly usage limit until .+; the work goes on from the login work to the login home$/
		);
		const reason = (why: 'reserve' | 'signedOut' | 'free') => moveReason({ ...move, why }, String);
		expect(reason('reserve')).toBe('the login work is paused on your Usage reserve');
		expect(reason('signedOut')).toBe('the login work failed to authenticate');
		expect(reason('free')).toBe('the login home is free again and comes first in the pool');
	});
});
