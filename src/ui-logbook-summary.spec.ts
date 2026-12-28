// How the Summary tab draws a summary: the figures, the rows and the fold of the smooth Tickets. What a summary says of a history is feature-summary.spec.ts's, and the tab on its page is ui.spec.ts's.
import { fromPartial } from '@total-typescript/shoehorn';
import { describe, expect, it } from 'vitest';
import type { Figures, StoryRow } from './feature-summary.js';
import { summaryHtml, ticketsKnown } from './ui-logbook-summary.js';

const figures: Figures = {
	built: 8,
	of: 8,
	left: 0,
	solved: 4,
	costUsd: 31.2,
	ms: 160 * 60_000,
	builds: 4,
	soFar: false
};
const row = (over: Partial<StoryRow> = {}): StoryRow => ({
	kind: 'ticket',
	name: 'Ticket #1',
	state: 'done',
	said: 'Built',
	told: [],
	...over
});
const line = (over: Partial<Figures> = {}) =>
	(
		/<p class="lb-figures">(.*?)<\/p>/.exec(
			summaryHtml({ figures: { ...figures, ...over }, rows: [] })
		)?.[1] ?? ''
	).replace(/<[^>]*>/g, '');

describe('the figures', () => {
	it('says them on one line', () => {
		expect(line()).toBe(
			'8 of 8 Tickets built · 0 problems left, 4 solved · $31.20, 2h 40m in Sessions · 4 Builds'
		);
		expect(line({ built: 1, of: 1, left: 1, solved: 0, builds: 1 })).toBe(
			'1 of 1 Ticket built · 1 problem left · $31.20, 2h 40m in Sessions · 1 Build'
		);
	});

	it('says so far while a Build goes on, and leaves out what nothing recorded', () => {
		expect(line({ built: 3, of: null, soFar: true })).toBe(
			'3 Tickets built · 0 problems left, 4 solved so far · $31.20, 2h 40m in Sessions so far · 4 Builds'
		);
		expect(line({ of: null, solved: 0, ms: null, builds: 0 })).toBe(
			'8 Tickets built · $31.20 in Sessions'
		);
		expect(line({ built: 0, of: null, solved: 0, costUsd: null, builds: 0 })).toBe('');
	});

	it('says no zero, and not that they are all, where it may miss some', () => {
		expect(line({ solved: 0, partial: 'unreadable' })).toBe(
			'8 of 8 Tickets built · $31.20, 2h 40m in Sessions · 4 Builds · counted from the Logbook lines that could be read'
		);
		expect(line({ of: null, partial: 'unrecorded' })).toBe(
			'8 Tickets built · 4 problems solved · $31.20, 2h 40m in Sessions'
		);
	});
});

describe('the rows', () => {
	it('gives each its mark, its name, its title as text and its state in words, a problem left in bold', () => {
		const drawn = summaryHtml({
			figures,
			rows: [
				row({
					title: 'Use <b>',
					state: 'failed',
					said: 'Not built',
					told: [
						{ text: 'Red check, solved in 1 fix round.', left: 0, solved: 1 },
						{ text: '`npm ci` failed.', left: 1, solved: 0 }
					]
				})
			]
		});
		expect(drawn).toMatch(
			/<ol class="lb-story" aria-label="What happened"><li><svg class="wf-mark"/
		);
		expect(drawn).toContain(
			'<p class="lb-part"><span><b>Ticket #1</b> Use &#60;b&#62;</span><span class="sr">, </span><span class="lb-said">Not built</span></p><p class="lb-told">Red check, solved in 1 fix round. <strong><code>npm ci</code> failed.</strong></p>'
		);
	});

	it('says since when the part in flight has been worked on', () => {
		const drawn = summaryHtml({
			figures,
			rows: [row({ state: 'live', said: 'Building now', since: '2026-10-30T09:00:00.000Z' })]
		});
		expect(drawn).toContain(
			'<span class="lb-said">Building now since <time datetime="2026-10-30T09:00:00.000Z">'
		);
	});

	it('folds the smooth Tickets into one line that opens to list them, and stays open across a live event by its key', () => {
		const drawn = summaryHtml({
			figures,
			rows: [
				{
					kind: 'smooth',
					tickets: [row({ title: 'Plans' }), row({ name: 'Ticket #2' })]
				}
			]
		});
		expect(drawn).toContain(
			'<details class="lb-row lb-smooth" data-key="smooth"><summary>2 Tickets built without problems</summary><ul><li><b>Ticket #1</b> Plans</li><li><b>Ticket #2</b></li></ul></details>'
		);
	});

	it('links the pull request from its name, but never to an address that is no web page', () => {
		const drawn = (url: string) =>
			summaryHtml({ figures, rows: [row({ kind: 'pull', name: 'Pull request #240', url })] });
		expect(drawn('https://example.test/pull/240')).toContain(
			'<b><a class="ext" href="https://example.test/pull/240"'
		);
		expect(drawn('javascript:alert(1)')).toContain('<b>Pull request #240</b>');
	});

	it('links each row to its part on the map, where it has one, the pull request beside its own link', () => {
		const ids: Partial<Record<string, string>> = {
			'ticket:1': 'part-2',
			'ticket:2': 'part-3',
			pull: 'part-5'
		};
		const drawn = summaryHtml(
			{
				figures,
				rows: [
					{
						kind: 'smooth',
						tickets: [row({ key: 'ticket:1' }), row({ key: 'ticket:3', name: 'Ticket #3' })]
					},
					row({ key: 'ticket:2', name: 'Ticket #2' }),
					row({
						key: 'pull',
						kind: 'pull',
						name: 'Pull request #240',
						url: 'https://example.test/pull/240'
					})
				]
			},
			(key) => ids[key]
		);
		expect(drawn).toContain(
			'<li><b><a class="lb-on-map" href="#part-2" aria-label="Ticket #1 on the map">Ticket #1</a></b></li><li><b>Ticket #3</b></li>'
		);
		expect(drawn).toContain(
			'<b><a class="lb-on-map" href="#part-3" aria-label="Ticket #2 on the map">Ticket #2</a></b>'
		);
		expect(drawn).toContain(
			'</a></b> <a class="lb-on-map" href="#part-5" aria-label="Pull request #240 on the map">on the map</a>'
		);
	});

	it('says so where there is no row to draw', () => {
		expect(summaryHtml({ figures, rows: [] })).toContain('<p class="empty">Nothing');
	});
});

describe('what the page knows of the Tickets', () => {
	it('takes their titles from Waiting on you, and their number from the lists or the last pull request, the larger', () => {
		const known = ticketsKnown(
			'9',
			'Billing',
			fromPartial({
				completed: [
					{ event: { kind: 'pull', feature: '9', tickets: { built: 2, total: 6 } } },
					{ event: { kind: 'pull', feature: '8', tickets: { built: 9, total: 9 } } }
				],
				status: {
					builds: [],
					waitingOnYou: { items: [{ kind: 'ticket', id: '12', title: 'Pay' }] }
				}
			}),
			[{ id: '9', ticketCounts: { total: 5, closed: 0 } }]
		);
		expect(known.titleOf?.('12')).toBe('Pay');
		expect(known.titleOf?.('13')).toBeUndefined();
		expect(known.tickets).toBe(6);
	});
});
