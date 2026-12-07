// How a Tracker, or a client of @nonameolsson/nightjar/tickets, orders a Feature's children and makes a Lone issue's Ticket (docs/adr/0016).
import { describe, expect, it } from 'vitest';
import { checkTickets } from './tickets.js';
import { loneTicket, rankOrder } from './ticket-making.js';
import type { Feature } from './tracker.js';

describe('rankOrder', () => {
	const rank: Record<string, number | undefined> = { a: 3, b: 1, c: undefined, d: 1, e: undefined };
	const of = (id: string) => rank[id];

	it('puts the ranked first by rank, ties and the unranked in the given link order', () => {
		expect(rankOrder(['a', 'b', 'c', 'd', 'e'], of)).toEqual(['b', 'd', 'a', 'c', 'e']);
	});

	it('keeps the link order where nothing is ranked, and gives none from none', () => {
		expect(rankOrder(['e', 'c'], of)).toEqual(['e', 'c']);
		expect(rankOrder([], of)).toEqual([]);
	});

	it('does not change the list it is given', () => {
		const given = ['a', 'b'];
		rankOrder(given, of);
		expect(given).toEqual(['a', 'b']);
	});
});

describe('loneTicket', () => {
	const body = '## Acceptance criteria\n\n- [ ] it works';
	const lone: Feature = { id: '7', title: 'A lone issue', body, lone: true };
	const blocker = { id: '90', open: true };

	it('is the Feature as its own one Ticket, ready when the issue lacks the ready Signal', () => {
		expect(loneTicket(lone, ['working'], [blocker])).toEqual({
			id: '7',
			title: 'A lone issue',
			body,
			open: true,
			signals: ['working', 'ready'],
			blockedBy: [blocker]
		});
		expect(
			checkTickets(lone, [loneTicket(lone, [], [])], [], (id) => `#${id}`).tickets.get('7')
		).toEqual([]);
	});

	it('does not add the ready Signal twice', () => {
		expect(loneTicket(lone, ['ready', 'needsInfo'], []).signals).toEqual(['ready', 'needsInfo']);
	});

	it('is closed when the Tracker says so', () => {
		expect(loneTicket(lone, [], [], false).open).toBe(false);
	});
});
