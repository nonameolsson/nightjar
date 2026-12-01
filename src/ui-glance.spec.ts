import { Script } from 'node:vm';
import { describe, expect, it } from 'vitest';
import {
	changesSince,
	changesText,
	glanceOf,
	tabIcon,
	tabTitle,
	type GlanceRow
} from './ui-glance.js';

const row = (id: string, state: string, built: number | null = null): GlanceRow => ({
	id,
	state,
	built
});

describe('what changed while the person was away', () => {
	it('counts the Tickets built and the Features that moved into Pull request, Merged and Waiting on you', () => {
		const before = glanceOf([
			row('1', 'building', 1),
			row('2', 'building', 2),
			row('3', 'queue', 0),
			row('4', 'pull'),
			row('5', 'shelf')
		]);
		const now = [
			row('1', 'building', 3),
			row('2', 'pull', 3),
			row('3', 'waiting', 0),
			row('4', 'merged'),
			row('5', 'shelf')
		];
		const c = changesSince(before, now);
		expect(c).toEqual({
			built: 3,
			builtIn: ['1', '2'],
			pull: ['2'],
			merged: ['4'],
			waiting: ['3']
		});
		expect(changesText(c)).toEqual([
			['built', '3 Tickets built'],
			['pull', '1 pull request opened'],
			['merged', '1 merged'],
			['waiting', '1 Feature needs you']
		]);
	});

	it('counts only Features the person saw before, and no move within a Standing', () => {
		const before = glanceOf([row('1', 'waiting'), row('2', 'queue', null)]);
		// a Feature new to the page is no change the person missed; one still waiting has not moved; an unknown count builds nothing
		const c = changesSince(before, [row('9', 'pull'), row('1', 'waiting'), row('2', 'queue', 2)]);
		expect(changesText(c)).toEqual([]);
	});

	it('says one and many in words', () => {
		const c = changesSince(glanceOf([row('1', 'queue', 0), row('2', 'queue'), row('3', 'queue')]), [
			row('1', 'queue', 1),
			row('2', 'waiting'),
			row('3', 'waiting')
		]);
		expect(changesText(c)).toEqual([
			['built', '1 Ticket built'],
			['waiting', '2 Features need you']
		]);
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
		for (const fn of [glanceOf, changesSince, changesText, tabTitle, tabIcon]) {
			expect(() => new Script(`const f = ${String(fn)};`)).not.toThrow();
		}
		const run: unknown = new Script(
			`(${String(changesSince)})({ a: ['queue', 0] }, [{ id: 'a', state: 'pull', built: 1 }])`
		).runInNewContext({});
		expect(run).toEqual({ built: 1, builtIn: ['a'], pull: ['a'], merged: [], waiting: [] });
	});
});
