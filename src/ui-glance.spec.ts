import { Script } from 'node:vm';
import { describe, expect, it } from 'vitest';
import { doneText, sinceText, tabIcon, tabTitle, windowStart } from './ui-glance.js';

// Wed 2 Dec 2026, 09:00 local
const now = new Date(2026, 11, 2, 9, 0).getTime();
const midnight = new Date(2026, 11, 2).getTime();
const minutes = (n: number) => n * 60_000;

describe("Today's window, since the person left", () => {
	it('starts at the local day on a first visit, or when what was kept does not read', () => {
		for (const kept of [null, undefined, 'x', 7, {}, { since: 1 }, { seen: 'then' }]) {
			expect(windowStart(kept, now)).toBe(midnight);
		}
		// a moment kept in the future is a clock that moved, not a visit
		expect(windowStart({ since: now, seen: now + minutes(5) }, now)).toBe(midnight);
	});

	it('moves on by itself to when the person left, once they were away half an hour or more', () => {
		const left = new Date(2026, 11, 1, 18, 2).getTime();
		expect(windowStart({ since: left - minutes(600), seen: left }, now)).toBe(left);
		expect(windowStart({ since: 0, seen: now - minutes(30) }, now)).toBe(now - minutes(30));
	});

	it('stays where it was after a reload or a short look elsewhere', () => {
		const since = new Date(2026, 11, 1, 18, 2).getTime();
		expect(windowStart({ since, seen: now - minutes(2) }, now)).toBe(since);
		// a start after the last look does not read, so the day's start stands
		expect(windowStart({ since: now, seen: now - minutes(2) }, now)).toBe(midnight);
	});

	it('says the window as today, a time, a weekday and a time, or a date and a time', () => {
		expect(sinceText(midnight, now)).toBe('today');
		const time = (d: Date) => d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
		const earlier = new Date(2026, 11, 2, 7, 30);
		expect(sinceText(earlier.getTime(), now)).toBe(`since ${time(earlier)}`);
		const yesterday = new Date(2026, 11, 1, 18, 2);
		const weekday = yesterday.toLocaleDateString([], { weekday: 'short' });
		expect(sinceText(yesterday.getTime(), now)).toBe(`since ${weekday} ${time(yesterday)}`);
		const old = new Date(2026, 10, 20, 18, 2);
		const date = old.toLocaleDateString([], { month: 'short', day: 'numeric' });
		expect(sinceText(old.getTime(), now)).toBe(`since ${date} ${time(old)}`);
	});

	it('counts the pull requests opened and merged in words, of the cards Done shows alone', () => {
		expect(doneText(2, 1)).toBe('2 pull requests opened, 1 merged');
		expect(doneText(1, 0)).toBe('1 pull request opened');
		expect(doneText(0, 3)).toBe('3 merged');
		expect(doneText(0, 0)).toBe('');
	});
});

describe('the tab', () => {
	it('leads its title with the Features waiting on the person, then the repo', () => {
		expect(tabTitle(2, 'o/app')).toBe('(2) nightjar · o/app');
		expect(tabTitle(0, 'o/app')).toBe('nightjar · o/app');
		expect(tabTitle(0, '')).toBe('nightjar');
	});

	it('draws its icon in the colours it is given, with an amber dot only when someone waits', () => {
		const quiet = decodeURIComponent(tabIcon('#111', '#fff', '#a70', false));
		const waits = decodeURIComponent(tabIcon('#111', '#fff', '#a70', true));
		expect(quiet).toMatch(/^data:image\/svg\+xml,<svg /);
		expect(quiet).not.toContain('#a70');
		expect(waits).toContain('<circle cx="24.5" cy="7.5" r="7" fill="#a70"');
	});

	it('runs each function in the browser as written, with nothing from outside it', () => {
		for (const fn of [windowStart, sinceText, doneText, tabTitle, tabIcon]) {
			expect(() => new Script(`const f = ${String(fn)};`)).not.toThrow();
		}
		const run: unknown = new Script(
			`(${String(windowStart)})({ since: 1, seen: ${String(now - minutes(45))} }, ${String(now)})`
		).runInNewContext({ Date });
		expect(run).toBe(now - minutes(45));
		const said: unknown = new Script(`(${String(doneText)})(1, 2)`).runInNewContext({});
		expect(said).toBe('1 pull request opened, 2 merged');
	});

	it('leaves a pull request in Your move out of the words: a third argument no longer subtracts or adds a clause', () => {
		// the page names such a pull request by its id in a line of its own, so Done's words are of its cards alone
		const said: unknown = new Script(`(${String(doneText)})(2, 1, 1)`).runInNewContext({});
		expect(said).toBe('2 pull requests opened, 1 merged');
	});
});
