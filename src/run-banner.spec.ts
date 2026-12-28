// What a run says first: its Pause and the warning before a limit, as the page reads them from its own view of `.factory/`.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ownLogin } from './fakes/login.js';
import { fileSpend, ledgerPath } from './ledger.js';
import { pauseWords, warningWords } from './limit.js';
import { bannersOf, runBanners, warningsOf } from './run-banner.js';
import { readFactory } from './status-reader.js';
import { StatusFile } from './status.js';

// the machine's own Claude login and its Pause never reach a read
ownLogin();
let root: string;
beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), 'nightjar-banner-'));
});
afterEach(() => {
	rmSync(root, { recursive: true, force: true });
});

const at = new Date('2026-11-10T09:00:00.000Z');
const status = () =>
	new StatusFile({
		path: join(root, '.factory', 'status.json'),
		spend: fileSpend(ledgerPath(root)),
		now: () => at,
		pid: 42,
		dailyUsd: 8
	});
const view = (alive = true) => readFactory(root, { now: () => at, alive: () => alive });

const usage = {
	limit: 'usage',
	window: 'fiveHour',
	fill: null,
	reset: '2026-11-10T12:00:00.000Z',
	work: { feature: '7', ticket: '9', kept: true }
} as const;
const resetsAt = Date.parse('2026-11-12T09:00:00.000Z') / 1000;

describe('bannersOf, the page’s read of a run', () => {
	it('says a Pause on a limit with the core’s words, and a warning with the core’s words', () => {
		const file = status();
		file.doing({ kind: 'paused', why: 'said when it paused', until: usage.reset, ...usage });
		file.limitRead({ window: 'weekly', fill: 82, resetsAt });
		expect(bannersOf(view(), at, 'UTC')).toEqual([
			{ kind: 'pause', text: pauseWords(usage, at, 'UTC') },
			{
				kind: 'warning',
				text: warningWords(
					{ window: 'weekly', fill: 82, resetsAt, readAt: at.toISOString() },
					at,
					'UTC'
				)
			}
		]);
	});

	it('says the Pause with the Daily limit in mind once today’s spend has reached it, and not before', () => {
		const paused = (spentToday: number) => {
			const file = new StatusFile({
				path: join(root, '.factory', 'status.json'),
				spend: { ...fileSpend(ledgerPath(root)), today: () => spentToday },
				now: () => at,
				pid: 42,
				dailyUsd: 8
			});
			file.doing({ kind: 'paused', why: 'said when it paused', until: usage.reset, ...usage });
			return bannersOf(view(), at, 'UTC')[0]?.text;
		};
		expect(paused(8)).toBe(pauseWords(usage, at, 'UTC', true));
		expect(paused(8)).toContain('no new build starts before tomorrow');
		expect(paused(7.99)).toBe(pauseWords(usage, at, 'UTC'));
	});

	it('counts "from now" from the clock it is given, not from when the run paused', () => {
		status().doing({ kind: 'paused', why: 'x', until: usage.reset, ...usage });
		const [soon] = bannersOf(view(), new Date('2026-11-10T11:00:00.000Z'), 'UTC');
		expect(soon?.text).toContain('It resets at 12:00 (in 1 h), and the run goes on then.');
	});

	it('says a Pause that is no limit’s in the run’s words, with when it goes on', () => {
		status().doing({ kind: 'paused', why: 'the day is over $8.00', until: usage.reset });
		expect(bannersOf(view(), at, 'UTC')).toEqual([
			{ kind: 'pause', text: 'the day is over $8.00. The run goes on at 12:00 (in 3 h).' }
		]);
	});

	it('says nothing of a Pause once the run’s process is gone, nor while nothing is paused', () => {
		const file = status();
		file.doing({ kind: 'idle', nextPollAt: usage.reset });
		expect(bannersOf(view(), at, 'UTC')).toEqual([]);
		file.doing({ kind: 'paused', why: 'x', until: usage.reset, ...usage });
		expect(bannersOf(view(false), at, 'UTC')).toEqual([]);
	});

	it('says settings that do not load as a warning of its own, after the Pause, until they load again or the run ends', () => {
		const file = status();
		file.doing({ kind: 'paused', why: 'x', until: usage.reset, ...usage });
		file.settingsRead({ dailyUsd: 8, settingsFault: 'config.json is not JSON' });
		expect(bannersOf(view(), at, 'UTC').slice(1)).toEqual([
			{
				kind: 'warning',
				settings: true,
				text: 'Your settings do not load, so this run goes on with the last ones that did. config.json is not JSON.'
			}
		]);
		expect(bannersOf(view(false), at, 'UTC')).toEqual([]);
		file.settingsRead({ dailyUsd: 8 });
		expect(bannersOf(view(), at, 'UTC')).toHaveLength(1);
		file.settingsRead({ dailyUsd: 8, settingsFault: 'config.json is not JSON' });
		file.doing({ kind: 'off' });
		expect(bannersOf(view(), at, 'UTC')).toEqual([]);
	});

	it('names the setting of a Pause on the Daily limit or on the Usage reserve, which a client is not given', () => {
		const file = status();
		for (const [limit, setting] of [
			['daily', 'dailyUsd'],
			['reserve', 'usageReserve'],
			['usage', undefined],
			['overage', undefined]
		] as const) {
			file.doing({ kind: 'paused', why: 'x', until: usage.reset, ...usage, limit });
			expect(bannersOf(view(), at, 'UTC')[0]?.setting, limit).toBe(setting);
			const run = { state: 'paused', wroteAt: at.toISOString() } as const;
			const pause = { why: 'x', until: usage.reset, ...usage, limit };
			expect(runBanners({ run: { ...run, pause }, warnings: [] }, at, 'UTC')[0]).not.toHaveProperty(
				'setting'
			);
		}
	});

	it('says whose limit a Pause is on beside its words, on the page alone', () => {
		const file = status();
		file.doing({ kind: 'paused', why: 'x', until: usage.reset, ...usage });
		file.pausedOn({
			account: { kind: 'known', email: 'ann@work.example', organization: 'Acme' },
			profiles: []
		});
		const [banner] = bannersOf(view(), at, 'UTC');
		expect(banner?.aside?.whose).toBe("This is ann@work.example's limit (Acme).");
		expect(banner?.aside?.commands).toHaveLength(2);
		expect(banner?.text).toBe(pauseWords(usage, at, 'UTC'));
		file.doing({ kind: 'paused', why: 'x', until: usage.reset, ...usage, limit: 'daily' });
		expect(bannersOf(view(), at, 'UTC')[0]).not.toHaveProperty('aside');
	});

	it('says nothing with no status.json at all', () => {
		expect(bannersOf(view(), at, 'UTC')).toEqual([]);
	});
});

describe('runBanners', () => {
	it('says a Login pool’s Pause once, and beside it only the warnings of windows no login of it is paused on', () => {
		const readAt = at.toISOString();
		const until = '2026-11-10T12:00:00.000Z';
		const logins = [
			{ name: 'work', limit: 'usage', window: 'weekly', until },
			{ name: 'home', limit: 'reserve', window: 'fiveHour', until }
		] as const;
		const paused = {
			why: '',
			until,
			window: 'weekly',
			fill: 100,
			reset: until,
			work: null,
			logins
		} as const;
		const warning = { window: 'weekly', fill: 90, resetsAt, readAt } as const;
		const banners = runBanners(
			{
				run: { state: 'paused', wroteAt: readAt, pause: { ...paused, limit: 'usage' } },
				// whichever login frees first, it is the one Pause
				loginPause: { ...paused, limit: 'reserve' },
				warnings: [
					{ ...warning, loginName: 'work' },
					{ ...warning, loginName: 'home' }
				]
			},
			at,
			'UTC'
		);
		expect(banners.map((b) => b.kind)).toEqual(['pause', 'warning']);
		expect(banners[0]?.text).toContain('Every login in your Login pool is paused');
		expect(banners[1]?.text).toContain('on the login home');
	});

	it('drops a warning whose window has reset since it was read', () => {
		const readAt = at.toISOString();
		const reset = {
			window: 'fiveHour',
			fill: 90,
			resetsAt: at.getTime() / 1000 - 3600,
			readAt
		} as const;
		const weekly = { window: 'weekly', fill: 82, resetsAt, readAt } as const;
		// a reading that names no window and no reset stands for five hours after it was read
		const unnamed = { window: null, fill: null, resetsAt: null, readAt } as const;
		const run = { state: 'idle', wroteAt: readAt } as const;
		expect(runBanners({ run, warnings: [reset, weekly, unnamed] }, at, 'UTC')).toEqual([
			{ kind: 'warning', text: warningWords(weekly, at, 'UTC') },
			{ kind: 'warning', text: warningWords(unnamed, at, 'UTC') }
		]);
	});

	it('drops a warning that gave no reset five hours after it was read', () => {
		const run = { state: 'idle', wroteAt: at.toISOString() } as const;
		const warning = {
			window: 'fiveHour',
			fill: 92,
			resetsAt: null,
			readAt: new Date(at.getTime() - 5 * 3_600_000 + 60_000).toISOString()
		} as const;
		expect(runBanners({ run, warnings: [warning] }, at, 'UTC')).toEqual([
			{ kind: 'warning', text: warningWords(warning, at, 'UTC') }
		]);
		const later = new Date(at.getTime() + 60_000);
		expect(runBanners({ run, warnings: [warning] }, later, 'UTC')).toEqual([]);
	});

	it('says no warning of a window that a Pause already says', () => {
		const readAt = at.toISOString();
		const five = { window: 'fiveHour', fill: 99, resetsAt, readAt } as const;
		const weekly = { window: 'weekly', fill: 99, resetsAt, readAt } as const;
		const run = {
			state: 'paused',
			wroteAt: readAt,
			pause: { why: '', until: null, ...usage, fill: 100 }
		} as const;
		expect(runBanners({ run, warnings: [five, weekly] }, at, 'UTC')).toEqual([
			{ kind: 'pause', text: pauseWords({ ...usage, fill: 100 }, at, 'UTC') },
			{ kind: 'warning', text: warningWords(weekly, at, 'UTC') }
		]);
	});

	it('says a Pause with no words from the run as paused', () => {
		const run = {
			state: 'paused',
			wroteAt: at.toISOString(),
			pause: {
				why: '',
				until: null,
				limit: null,
				window: null,
				fill: null,
				reset: null,
				work: null
			}
		} as const;
		expect(runBanners({ run, warnings: [] }, at, 'UTC')).toEqual([
			{ kind: 'pause', text: 'The run is paused.' }
		]);
	});
});

describe('warningsOf', () => {
	it('keeps each reading with its time, and leaves out what is none', () => {
		expect(
			warningsOf([
				{ window: 'weekly', fill: 91, resetsAt: 5, readAt: 'x' },
				{ window: 'odd', readAt: 'y' },
				{ window: 'weekly', readAt: 17 },
				'no'
			])
		).toEqual([
			{ window: 'weekly', fill: 91, resetsAt: 5, readAt: 'x' },
			{ window: null, fill: null, resetsAt: null, readAt: 'y' }
		]);
		expect(warningsOf(undefined)).toEqual([]);
	});
});
