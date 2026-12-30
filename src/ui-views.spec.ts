// The views of `nightjar ui`, which the sidebar lists and a link to a Logbook or a Session names in `?from=`.
import { describe, expect, it } from 'vitest';
import { FIRST_VIEW, TRAIL_START, VIEWS, viewOf, viewWord } from './ui-views.js';

describe('the views of the page', () => {
	it('are Today, the Board, the Table, the Overview, the Fleet, the Measures, the Survey and the Shortlist, in the order the sidebar lists them, Today first', () => {
		expect(VIEWS.map(([, word]) => word)).toEqual([
			'Today',
			'Board',
			'Table',
			'Overview',
			'Fleet',
			'Measures',
			'Survey',
			'Shortlist'
		]);
		expect(FIRST_VIEW).toBe('today');
	});

	it('are what a `?from=` may name, and nothing else', () => {
		for (const [view] of VIEWS) expect(viewOf(view)).toBe(view);
		for (const not of ['', 'nope', 'Today', 'today ', '../x', '<script>', null, undefined])
			expect(viewOf(not)).toBeNull();
	});

	it('start a trail at the Board when the link names none', () => {
		expect(TRAIL_START).toBe('board');
		expect(viewWord(TRAIL_START)).toBe('Board');
		expect(viewWord('overview')).toBe('Overview');
	});
});
