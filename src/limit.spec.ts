import { describe, expect, it } from 'vitest';
import {
	alsoWords,
	fromNow,
	limitEvent,
	localMidnightAfter,
	localTime,
	overageStands,
	overageWords,
	pauseWords,
	warningWords,
	workWords,
	type PauseData
} from './limit.js';

const NOW = new Date('2026-11-30T11:55:00.000Z');

const pause = (over: Partial<PauseData> = {}): PauseData => ({
	limit: 'usage',
	window: 'fiveHour',
	fill: 100,
	reset: '2026-11-30T14:50:00.000Z',
	work: null,
	...over
});

describe('pauseWords', () => {
	it("names Claude's five-hour usage limit, says it is the login's and that the person's own use spends against it, and when it resets", () => {
		expect(pauseWords(pause(), NOW, 'UTC')).toBe(
			"Claude's five-hour usage limit was reached. It is your Claude login's, so your own use of Claude spends against it too. It resets at 14:50 (in 2 h 55 min), and the run goes on then."
		);
	});

	it("names Claude's weekly usage limit, with the date and weekday of a reset that is not today", () => {
		const words = pauseWords(
			pause({ window: 'weekly', reset: '2026-12-03T09:00:00.000Z' }),
			NOW,
			'UTC'
		);
		expect(words).toContain("Claude's weekly usage limit was reached.");
		expect(words).toContain('It resets at Thu 3 Dec 09:00 (in 2 days 21 h)');
	});

	it('gives the reset in the zone it is asked for, which is the machine local time unless a zone is named', () => {
		const stockholm = pauseWords(pause(), NOW, 'Europe/Stockholm');
		expect(stockholm).toContain('It resets at 15:50 (in 2 h 55 min)');
		// across local midnight the date is said
		const late = pause({ reset: '2026-11-30T23:30:00.000Z' });
		expect(pauseWords(late, NOW, 'Europe/Stockholm')).toContain('It resets at Tue 1 Dec 00:30');
	});

	it('promises no build before tomorrow where the Daily limit is reached too, unless the reset is later still', () => {
		expect(pauseWords(pause(), NOW, 'UTC', true)).toContain(
			'It resets at 14:50 (in 2 h 55 min), but your Daily limit is reached too, so no new build starts before tomorrow.'
		);
		const weekly = pause({ window: 'weekly', reset: '2026-12-03T09:00:00.000Z' });
		expect(pauseWords(weekly, NOW, 'UTC', true)).toBe(pauseWords(weekly, NOW, 'UTC'));
	});

	it('says what it does not know: the window, the reset', () => {
		const words = pauseWords(pause({ window: null, fill: null, reset: null }), NOW);
		expect(words).toContain(
			"Claude's usage limit was reached, and Claude did not say whether it is the five-hour or the weekly window."
		);
		expect(words).toContain('The limit did not say when it resets, so Nightjar looks again later.');
		expect(words).not.toContain('undefined');
	});

	it('says how full the window was when it was not full', () => {
		expect(pauseWords(pause({ fill: 92 }), NOW, 'UTC')).toContain('The window was 92% used.');
		expect(pauseWords(pause({ fill: 100 }), NOW, 'UTC')).not.toContain('% used');
	});

	it('says each limit in its own words', () => {
		expect(pauseWords(pause({ limit: 'daily', window: null, fill: null }), NOW, 'UTC')).toContain(
			'Your daily limit for this repo was reached.'
		);
		expect(
			pauseWords(pause({ limit: 'reserve', window: 'weekly', fill: 80, reserve: 20 }), NOW, 'UTC')
		).toContain('Your weekly usage is at 80%, you keep 20%: that is your Usage reserve.');
		expect(pauseWords(pause({ limit: 'overage', window: null, fill: null }), NOW, 'UTC')).toContain(
			'going on would spend past your plan into paid overage, which is billed. Nightjar pauses instead; set useOverage to true in your own config to allow it.'
		);
	});

	it('says paid overage that is itself used up without offering useOverage, which cannot go past it', () => {
		const words = pauseWords(
			pause({ limit: 'overage', window: null, fill: null, overageUsedUp: true }),
			NOW,
			'UTC'
		);
		expect(words).toContain(
			"Your Claude login's plan limit is used up, and so is the paid overage it may spend past the plan, or the plan allows none. Nothing is left to spend until the window resets, and useOverage cannot change that."
		);
		expect(words).not.toContain('set useOverage to true');
		expect(words).toContain('It resets at 14:50 (in 2 h 55 min), and the run goes on then.');
	});

	it('says a Pause on the Usage reserve as the reserve, with the fill, what the person keeps and the day and time it goes on', () => {
		const words = pauseWords(
			pause({
				limit: 'reserve',
				window: 'weekly',
				fill: 85,
				reserve: 20,
				reset: '2026-12-03T09:00:00.000Z'
			}),
			NOW,
			'UTC'
		);
		expect(words).toBe(
			'Your weekly usage is at 85%, you keep 20%: that is your Usage reserve. Nightjar starts no new work until the window resets, so the rest stays yours. It resets at Thu 3 Dec 09:00 (in 2 days 21 h), and the run goes on then.'
		);
		const fiveHour = pauseWords(
			pause({ limit: 'reserve', window: 'fiveHour', fill: 70, reserve: 30 }),
			NOW,
			'UTC'
		);
		expect(fiveHour).toContain('Your five-hour usage is at 70%, you keep 30%');
	});

	it('says what it does not know of a Pause on the reserve, never undefined or null', () => {
		const words = pauseWords(
			pause({ limit: 'reserve', window: null, fill: null, reset: null }),
			NOW,
			'UTC'
		);
		expect(words).toContain('Your Claude usage, you keep the rest: that is your Usage reserve.');
		expect(words).not.toMatch(/null|undefined|NaN/);
	});

	it("says the daily limit's amount and, like a usage limit, when it resets in local time and how long from now", () => {
		const daily = pause({
			limit: 'daily',
			window: null,
			fill: null,
			usd: 60,
			reset: '2026-11-30T23:00:00.000Z'
		});
		expect(pauseWords(daily, NOW, 'Europe/Stockholm')).toBe(
			"Your daily limit for this repo, $60.00, was reached. It is the limit you set for Nightjar here, so only Nightjar's own spending counts against it. It resets at Tue 1 Dec 00:00 (in 11 h 5 min), and the run goes on then."
		);
	});

	it('names the Feature and Ticket in flight and whether its work was kept or set aside', () => {
		const set = pauseWords(
			pause({ work: { feature: '12', ticket: '13', kept: false } }),
			NOW,
			'UTC'
		);
		expect(set).toContain(
			'Feature #12, Ticket #13 was in flight; its work was set aside and the Ticket is built again.'
		);
		expect(workWords({ feature: '12', ticket: '13', kept: true })).toBe(
			'Feature #12, Ticket #13 was in flight; its work is kept.'
		);
		expect(workWords({ feature: '12', ticket: null, kept: true })).toBe(
			'Feature #12 was in flight; its work is kept.'
		);
	});

	it('says a reset that has passed as passed, never as a time ahead', () => {
		const words = pauseWords(pause({ reset: '2026-11-30T11:00:00.000Z' }), NOW, 'UTC');
		expect(words).toContain('It reset at 11:00; the run goes on at its next look.');
	});

	it('names each login of a paused Login pool by its entry, its limit and when it frees, then which is free first', () => {
		const logins = [
			{ name: 'work', limit: 'usage', window: 'weekly', until: '2026-12-03T09:00:00.000Z' },
			{ name: 'default', limit: 'reserve', window: 'fiveHour', until: '2026-11-30T14:50:00.000Z' },
			{ name: 'spare', limit: 'overage', window: null, until: '2026-11-30T15:00:00.000Z' }
		] as const;
		const paused = pause({ logins, work: { feature: '7', ticket: '9', kept: true } });
		const words = pauseWords(paused, NOW, 'UTC');
		expect(words).toContain(
			"Every login in your Login pool is paused: work on Claude's weekly usage limit until Thu 3 Dec 09:00; default on your Usage reserve of the five-hour window until 14:50; spare on paid overage past its plan until 15:00. The login default is free first, at 14:50 (in 2 h 55 min), and the run goes on then."
		);
		expect(words.endsWith(workWords({ feature: '7', ticket: '9', kept: true }))).toBe(true);
		expect(alsoWords(paused, NOW, 'UTC')).toBe(
			'Every login in your Login pool is paused too, until 14:50.'
		);
	});

	it('ends with a full stop and never says a missing fact as undefined or null', () => {
		const words = pauseWords(pause({ window: null, fill: null, reset: null }), NOW);
		expect(words.endsWith('.')).toBe(true);
		expect(words).not.toMatch(/null|undefined|NaN/);
	});
});

describe('alsoWords', () => {
	const pause = { limit: 'usage', window: 'fiveHour', fill: 100, reset: null, work: null } as const;
	const now = new Date('2026-11-02T09:00:00Z');
	it('says another limit is reached too, and until when where that is known', () => {
		expect(alsoWords(pause, now, 'UTC')).toBe("Claude's five-hour usage limit is reached too.");
		expect(alsoWords({ ...pause, reset: '2026-11-02T12:00:00Z' }, now, 'UTC')).toBe(
			"Claude's five-hour usage limit is reached too, until 12:00."
		);
		expect(alsoWords({ ...pause, limit: 'reserve' }, now, 'UTC')).toBe(
			'Your Usage reserve is reached too.'
		);
	});
});

describe('fromNow and localTime', () => {
	it('says minutes under an hour, hours and minutes under two days, else days and hours', () => {
		expect(fromNow(20_000)).toBe('now');
		expect(fromNow(45 * 60_000)).toBe('in 45 min');
		expect(fromNow(3 * 3_600_000)).toBe('in 3 h');
		expect(fromNow(3 * 3_600_000 + 12 * 60_000)).toBe('in 3 h 12 min');
		expect(fromNow(50 * 3_600_000)).toBe('in 2 days 2 h');
		expect(fromNow(72 * 3_600_000)).toBe('in 3 days');
	});

	it('says only the clock for a time on the same local day', () => {
		expect(localTime(new Date('2026-11-30T14:50:00.000Z'), NOW, 'UTC')).toBe('14:50');
		expect(localTime(new Date('2026-12-01T00:05:00.000Z'), NOW, 'UTC')).toBe('Tue 1 Dec 00:05');
	});
});

describe('localMidnightAfter', () => {
	it("is the start of the day after the time's in the zone given, in epoch seconds", () => {
		// 22:00 in New York on 30 October, summer time
		const late = new Date('2026-10-31T02:00:00.000Z');
		expect(localMidnightAfter(late, 'America/New_York')).toBe(
			Date.parse('2026-10-31T04:00:00.000Z') / 1000
		);
		// a minute past midnight is a whole day from the next one
		const early = new Date('2026-10-31T04:01:00.000Z');
		expect(localMidnightAfter(early, 'America/New_York')).toBe(
			Date.parse('2026-11-01T04:00:00.000Z') / 1000
		);
		expect(localMidnightAfter(late, 'UTC')).toBe(Date.parse('2026-11-01T00:00:00.000Z') / 1000);
	});

	it('finds the midnight of a day whose clock changes, at the offset it has then', () => {
		// New York leaves summer time at 02:00 on 1 November 2026: that day's midnight is still at -4, the next one at -5
		expect(localMidnightAfter(new Date('2026-11-01T12:00:00.000Z'), 'America/New_York')).toBe(
			Date.parse('2026-11-02T05:00:00.000Z') / 1000
		);
		expect(localMidnightAfter(new Date('2026-10-31T12:00:00.000Z'), 'America/New_York')).toBe(
			Date.parse('2026-11-01T04:00:00.000Z') / 1000
		);
		// a zone ahead of UTC: 23:30 in Tokyo is already the next UTC day's 14:30
		expect(localMidnightAfter(new Date('2026-10-30T14:30:00.000Z'), 'Asia/Tokyo')).toBe(
			Date.parse('2026-10-30T15:00:00.000Z') / 1000
		);
	});
});

describe('limitEvent', () => {
	it('reads the status, the window, the fill and the reset of an event', () => {
		expect(
			limitEvent({
				status: 'allowed_warning',
				rateLimitType: 'seven_day_sonnet',
				utilization: 0.9,
				resetsAt: 1796374800
			})
		).toEqual({
			status: 'allowed_warning',
			limit: 'usage',
			intoOverage: false,
			windows: [],
			reading: { window: 'weekly', fill: 90, resetsAt: 1796374800 }
		});
	});

	it('says an event moves the login into paid overage when it says it is using overage, names an overage type, or refuses a window whose overage is allowed', () => {
		const into = (info: Record<string, unknown>) => limitEvent(info)?.intoOverage;
		expect(into({ status: 'allowed', rateLimitType: 'overage' })).toBe(true);
		expect(into({ status: 'allowed', rateLimitType: 'seven_day_overage_included' })).toBe(true);
		expect(into({ status: 'allowed', rateLimitType: 'five_hour', isUsingOverage: true })).toBe(
			true
		);
		expect(into({ status: 'rejected', rateLimitType: 'five_hour', overageStatus: 'allowed' })).toBe(
			true
		);
		// a window that is merely warned of, or an overage that is on offer but not used, is no move into it
		expect(into({ status: 'allowed', rateLimitType: 'five_hour', overageStatus: 'allowed' })).toBe(
			false
		);
		expect(into({ status: 'allowed_warning', rateLimitType: 'seven_day' })).toBe(false);
		// a refusal of paid overage itself, and a refusal whose overage is no option, are the limit reached
		expect(into({ status: 'rejected', rateLimitType: 'overage' })).toBe(false);
		expect(
			into({ status: 'rejected', rateLimitType: 'five_hour', overageStatus: 'rejected' })
		).toBe(false);
		expect(into({ status: 'rejected', rateLimitType: 'seven_day_overage_included' })).toBe(false);
	});

	it("takes the overage's own reset when the event gives no other", () => {
		const event = limitEvent({
			status: 'allowed',
			isUsingOverage: true,
			overageResetsAt: 1796374800
		});
		expect(event?.reading.resetsAt).toBe(1796374800);
		expect(limitEvent({ status: 'allowed', overageResetsAt: 1796374800 })?.reading.resetsAt).toBe(
			null
		);
	});

	it('reads an event with no known status as none, and one with nothing else as unknown facts', () => {
		expect(limitEvent({ status: 'something' })).toBeNull();
		expect(limitEvent('rejected')).toBeNull();
		expect(limitEvent({ status: 'rejected' })).toEqual({
			status: 'rejected',
			limit: 'usage',
			intoOverage: false,
			windows: [],
			reading: { window: null, fill: null, resetsAt: null }
		});
	});

	it('takes a fill given as a percent as it is, and caps one over 100', () => {
		const fill = (utilization: number) =>
			limitEvent({ status: 'allowed_warning', rateLimitType: 'five_hour', utilization })?.reading
				.fill;
		expect(fill(87)).toBe(87);
		expect(fill(250)).toBe(100);
		expect(fill(-1)).toBeNull();
	});
});

describe('overageWords and overageStands', () => {
	const reading = {
		window: 'fiveHour' as const,
		fill: 100,
		resetsAt: 1796050800,
		readAt: '2026-11-30T11:40:00.000Z'
	};

	it('says the run spends past the plan because the person allows it, when the window resets and how old the reading is', () => {
		expect(overageWords(reading, NOW, 'UTC')).toBe(
			"Spending past your plan into paid overage, as useOverage in your own config allows. Claude's five-hour usage limit resets at 15:00. Read 15 min ago."
		);
	});

	it('says what it does not know, never undefined or null', () => {
		const words = overageWords(
			{ window: null, fill: null, resetsAt: null, readAt: NOW.toISOString() },
			NOW
		);
		expect(words).toBe(
			"Spending past your plan into paid overage, as useOverage in your own config allows. Claude did not say when Claude's usage limit resets. Read just now."
		);
		expect(words).not.toMatch(/null|undefined|NaN/);
	});

	it('stands until the window resets, or for five hours after a reading that named no reset', () => {
		expect(overageStands(reading, NOW)).toBe(true);
		expect(overageStands(reading, new Date('2026-11-30T15:00:00.000Z'))).toBe(false);
		const unknown = { ...reading, resetsAt: null };
		expect(overageStands(unknown, new Date('2026-11-30T16:30:00.000Z'))).toBe(true);
		expect(overageStands(unknown, new Date('2026-11-30T16:41:00.000Z'))).toBe(false);
	});
});

describe('warningWords', () => {
	it('names the login of the Login pool the reading came from', () => {
		const reading = {
			window: 'weekly',
			fill: 85,
			resetsAt: null,
			readAt: NOW.toISOString()
		} as const;
		expect(warningWords({ ...reading, loginName: 'work' }, NOW, 'UTC')).toContain(
			"Claude's weekly usage limit on the login work is 85% used"
		);
	});

	it('says how full a window is, when it resets and how old the reading is', () => {
		const words = warningWords(
			{ window: 'weekly', fill: 91, resetsAt: 1796374800, readAt: '2026-11-30T11:40:00.000Z' },
			NOW,
			'UTC'
		);
		expect(words).toBe(
			"Claude's weekly usage limit is 91% used, resets at Fri 4 Dec 09:00; read 15 min ago."
		);
	});

	it('says what it does not know', () => {
		const words = warningWords(
			{ window: null, fill: null, resetsAt: null, readAt: NOW.toISOString() },
			NOW
		);
		expect(words).toBe(
			"Claude's usage limit is nearly full, and Claude did not say when it resets; read just now."
		);
		expect(words).not.toMatch(/null|undefined|NaN/);
	});
});
