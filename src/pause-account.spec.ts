// Whose limit a Pause is on and how to go on with another account, in the words the terminal and the page share.
import { describe, expect, it } from 'vitest';
import {
	asideLines,
	pauseAside,
	runPauseAside,
	storedPauseAside,
	type HowToStart
} from './pause-account.js';
import type { LoginPause } from './login-pause.js';
import type { ClaudeAccount, PauseProfile, Status } from './status-shape.js';
import type { FactoryView } from './status-reader.js';

const now = new Date('2026-11-10T09:00:00.000Z');
const later = '2026-11-12T09:00:00.000Z';
const known = (email: string, organization: string | null = null): ClaudeAccount => ({
	kind: 'known',
	email,
	organization
});
const WORK = known('ann@work.example', 'Acme');
const HOME = known('ann@home.example');
const TOKEN: ClaudeAccount = { kind: 'token' };
const on = (
	name: string,
	account: ClaudeAccount,
	pausedUntil: string | null = null
): PauseProfile => ({
	name,
	account,
	pausedUntil
});
const WATCH: HowToStart = { command: 'nightjar --watch', stopFirst: true };
const lines = (account: ClaudeAccount, profiles?: readonly PauseProfile[], how = WATCH) =>
	asideLines(
		pauseAside({ account, ...(profiles === undefined ? {} : { profiles }) }, now, how, 'UTC')
	);

describe('what is said beside a Pause', () => {
	it('names the account and gives the command for each profile on another one', () => {
		expect(lines(WORK, [on('personal', HOME)])).toEqual([
			"This is ann@work.example's limit (Acme). To go on now, stop this run and start it on another account:",
			'  nightjar --watch --profile personal (ann@home.example)'
		]);
	});

	it('says when the Pause a profile has of its own ends, after those that can go on now', () => {
		const side = known('ann@side.example');
		expect(lines(WORK, [on('a', side, later), on('b', HOME)]).slice(1)).toEqual([
			'  nightjar --watch --profile b (ann@home.example)',
			'  nightjar --watch --profile a (ann@side.example, its own Pause ends Thu 12 Nov 09:00)'
		]);
		// one that ended since the run asked holds nothing
		expect(lines(WORK, [on('a', side, '2026-11-10T08:59:00.000Z')])[1]).toBe(
			'  nightjar --watch --profile a (ann@side.example)'
		);
	});

	it('promises no going on now where every other account has a Pause of its own', () => {
		const [first] = lines(WORK, [on('a', HOME, later)]);
		expect(first).toContain(
			'Every other account signed in on this machine has a Pause of its own.'
		);
		expect(first).not.toContain('To go on now');
	});

	it('says how to sign another account in where none is', () => {
		const [first, ...commands] = lines(WORK, []);
		expect(first).toContain('No other account is signed in on this machine.');
		expect(commands).toEqual([
			'  CLAUDE_CONFIG_DIR=~/.claude-NAME claude auth login',
			'  nightjar --watch --profile NAME'
		]);
	});

	it('claims nothing of the run’s own account, which the profiles leave out, where whose limit it is is not known', () => {
		for (const account of [TOKEN, { kind: 'unknown' } as const]) {
			expect(lines(account, [])[0]).toContain('No other account is signed in on this machine.');
			expect(lines(account, [on('a', HOME, later)])[0]).toContain(
				'Every other account signed in on this machine has a Pause of its own.'
			);
		}
	});

	it('says a saved token’s limit is a token’s, whose account is not known, and claims no profile is another account', () => {
		const [first, command] = lines(TOKEN, [on('default', WORK)]);
		expect(first).toBe(
			"This is a saved token's limit, and the token's account is not known. To go on now, stop this run and start it on a profile whose account is not at its limit:"
		);
		expect(command).toBe('  nightjar --watch --profile default (ann@work.example)');
	});

	it('says only whose limit it is while the profiles are not known', () => {
		expect(lines(WORK)).toEqual(["This is ann@work.example's limit (Acme)."]);
		expect(lines({ kind: 'unknown' })).toEqual([
			'Which Claude account this limit is on is not known.'
		]);
	});

	it('names the organization of an offered account only where its email is not enough', () => {
		const other = known('Ann@Work.example', 'Globex');
		const plain = known('ann@home.example', 'Initech');
		expect(lines(WORK, [on('b', other), on('c', plain)]).slice(1)).toEqual([
			'  nightjar --watch --profile b (Ann@Work.example, Globex)',
			'  nightjar --watch --profile c (ann@home.example)'
		]);
	});

	it('gives the command of the run that ends on the Pause, with nothing to stop, and quotes a name a shell would read', () => {
		const how = { command: 'nightjar 42', stopFirst: false };
		expect(lines(WORK, [on('~/.claude-default', HOME)], how)).toEqual([
			"This is ann@work.example's limit (Acme). To go on now, start it on another account:",
			"  nightjar 42 --profile '~/.claude-default' (ann@home.example)"
		]);
	});
});

describe('what a view says beside a Pause', () => {
	const status = (over: Partial<Status>): Status => ({
		at: now.toISOString(),
		pid: 42,
		spentTodayUsd: 0,
		dailyUsd: 8,
		doing: { kind: 'paused', why: 'x', until: later, limit: 'usage' },
		claudeAccount: WORK,
		recent: [],
		...over
	});
	const view = (over: Partial<FactoryView>): FactoryView => ({
		status: null,
		stopped: false,
		tail: [],
		completed: [],
		featureCostUsd: 0,
		builtToday: 0,
		...over
	});
	const pauseAccount = { account: TOKEN, profiles: [on('personal', HOME)] };

	it('is what the run wrote, for each limit of a Claude login, and nothing on the Daily limit', () => {
		for (const limit of ['usage', 'reserve', 'overage'] as const) {
			const doing = { kind: 'paused', why: 'x', until: later, limit } as const;
			const aside = runPauseAside(view({ status: status({ doing, pauseAccount }) }), now);
			expect(aside?.whose, limit).toContain("saved token's limit");
			expect(aside?.commands, limit).toHaveLength(1);
		}
		const daily = { kind: 'paused', why: 'x', until: later, limit: 'daily' } as const;
		expect(runPauseAside(view({ status: status({ doing: daily, pauseAccount }) }), now)).toBeNull();
	});

	it('is the run’s own account until the run has said whose, and nothing of a run that is gone', () => {
		expect(runPauseAside(view({ status: status({}) }), now)).toEqual({
			whose: "This is ann@work.example's limit (Acme).",
			lead: null,
			commands: []
		});
		expect(runPauseAside(view({ status: status({}), stopped: true }), now)).toBeNull();
		expect(runPauseAside(view({}), now)).toBeNull();
	});

	it('is whose the stored Pause on the Usage reserve is until the run has said whose, as that one refused it a Session', () => {
		const loginPause: LoginPause = {
			owner: { kind: 'token', fingerprint: '0123456789ab' },
			limit: 'reserve',
			window: 'weekly',
			fill: 85,
			reset: later,
			until: later,
			at: now.toISOString()
		};
		const paused = (limit: 'usage' | 'reserve') =>
			status({ doing: { kind: 'paused', why: 'x', until: later, limit } });
		expect(runPauseAside(view({ status: paused('reserve'), loginPause }), now)).toEqual({
			whose: "This is a saved token's limit, and the token's account is not known.",
			lead: null,
			commands: []
		});
		// a limit of Claude's the run reached itself
		expect(runPauseAside(view({ status: paused('usage'), loginPause }), now)?.whose).toBe(
			"This is ann@work.example's limit (Acme)."
		);
	});

	it('names the account a stored Pause is on, with no command', () => {
		const loginPause: LoginPause = {
			owner: { kind: 'account', email: 'ann@work.example', organization: 'Acme' },
			limit: 'usage',
			window: 'weekly',
			fill: 100,
			reset: later,
			until: later,
			at: now.toISOString()
		};
		expect(storedPauseAside(view({ loginPause }), now)).toEqual({
			whose: "This is ann@work.example's limit (Acme).",
			lead: null,
			commands: []
		});
		expect(storedPauseAside(view({}), now)).toBeNull();
	});

	it('says a Pause of the whole Login pool is on every login’s limit, and names no account', () => {
		const logins = ['work', 'home'].map((name) => ({
			name,
			limit: 'usage' as const,
			window: 'weekly' as const,
			until: later
		}));
		const pool = {
			whose: 'These are the limits of every login in your Login pool.',
			lead: null,
			commands: []
		};
		const loginPause: LoginPause = {
			owner: { kind: 'account', email: 'ann@work.example', organization: 'Acme' },
			limit: 'usage',
			window: 'weekly',
			fill: 100,
			reset: later,
			until: later,
			at: now.toISOString(),
			logins
		};
		expect(storedPauseAside(view({ loginPause }), now)).toEqual(pool);
		// the run's own, before it found the profiles outside the pool and once it has
		const doing = { kind: 'paused', why: 'x', until: later, limit: 'usage', logins } as const;
		expect(runPauseAside(view({ status: status({ doing }) }), now)).toEqual(pool);
		const found = { account: WORK, profiles: [on('spare', HOME)], pool: true };
		const aside = runPauseAside(view({ status: status({ doing, pauseAccount: found }) }), now);
		expect(aside?.whose).toBe(pool.whose);
		expect(aside?.commands).toHaveLength(1);
	});
});
