import { describe, expect, it } from 'vitest';
import {
	buildOrder,
	needsAPerson,
	nextTicket,
	NOT_MARKED_READY,
	progress,
	startable,
	waiting
} from './plan.js';
import type { Ticket } from './tracker.js';

const ticket = (id: number, over: Partial<Ticket> = {}): Ticket => ({
	id: String(id),
	title: `Ticket ${String(id)}`,
	body: '',
	open: true,
	signals: ['ready'],
	blockedBy: [],
	...over
});

describe('buildOrder', () => {
	const ids = (tickets: readonly Ticket[]) => tickets.map((t) => t.id);

	it("puts a Ticket after its blockers, else keeps the Feature's own order, closed Tickets among them", () => {
		const tickets = [
			ticket(1, { blockedBy: [{ id: '3', open: true }] }),
			ticket(2, { open: false }),
			ticket(3, { blockedBy: [{ id: '2', open: false }] }),
			ticket(4)
		];
		expect(ids(buildOrder(tickets))).toEqual(['2', '3', '1', '4']);
	});

	it('puts last, in their order, the Tickets an open blocker of another Feature or a loop holds back', () => {
		const tickets = [
			ticket(1, { blockedBy: [{ id: '99', open: true }] }),
			ticket(2, { blockedBy: [{ id: '3', open: true }] }),
			ticket(3, { blockedBy: [{ id: '2', open: true }] }),
			ticket(4),
			ticket(5, { blockedBy: [{ id: '99', open: false }] })
		];
		expect(ids(buildOrder(tickets))).toEqual(['4', '5', '1', '2', '3']);
	});

	it('is the order nextTicket builds them in', () => {
		const tickets = [ticket(1, { blockedBy: [{ id: '2', open: true }] }), ticket(2), ticket(3)];
		const built = new Set<string>();
		const order: string[] = [];
		for (let next = nextTicket(tickets, built); next !== null; next = nextTicket(tickets, built)) {
			order.push(next.id);
			built.add(next.id);
		}
		expect(ids(buildOrder(tickets))).toEqual(order);
	});
});

describe('nextTicket', () => {
	it('takes the first ready Ticket, in the order the Feature lists them', () => {
		expect(nextTicket([ticket(7), ticket(5)], new Set())?.id).toBe('7');
	});

	it('skips a Ticket whose blocker is still open and not built', () => {
		const tickets = [ticket(2, { blockedBy: [{ id: '1', open: true }] }), ticket(3)];
		expect(nextTicket(tickets, new Set())?.id).toBe('3');
	});

	it('takes a Ticket whose open blocker was built on this branch', () => {
		const tickets = [ticket(2, { blockedBy: [{ id: '1', open: true }] })];
		expect(nextTicket(tickets, new Set(['1']))?.id).toBe('2');
	});

	it('takes a Ticket whose blocker is closed', () => {
		const tickets = [ticket(2, { blockedBy: [{ id: '1', open: false }] })];
		expect(nextTicket(tickets, new Set())?.id).toBe('2');
	});

	it('never takes a closed Ticket, a built one, or one not marked ready', () => {
		const tickets = [ticket(1, { open: false }), ticket(2), ticket(3, { signals: ['needsInfo'] })];
		expect(nextTicket(tickets, new Set(['2']))).toBeNull();
	});
});

describe('startable', () => {
	it('gives every Ticket the run would start now: open, marked ready, not built, its blockers closed or built', () => {
		const tickets = [
			ticket(1),
			ticket(2, { open: false }),
			ticket(3, { signals: [] }),
			ticket(4, { blockedBy: [{ id: '1', open: true }] }),
			ticket(5, { blockedBy: [{ id: '9', open: false }] }),
			ticket(6),
			ticket(7, { blockedBy: [{ id: '6', open: true }] })
		];
		expect(startable(tickets, new Set(['6'])).map((t) => t.id)).toEqual(['1', '5', '7']);
	});

	it('gives none when no Ticket can start', () => {
		expect(startable([ticket(1, { signals: [] }), ticket(2, { open: false })], new Set())).toEqual(
			[]
		);
	});
});

describe('waiting', () => {
	it('names each open Ticket left unbuilt, with why', () => {
		const tickets = [
			ticket(1),
			ticket(2, { signals: ['needsInfo'] }),
			ticket(3, { signals: ['human'] }),
			ticket(4, { blockedBy: [{ id: '2', open: true }] }),
			ticket(5, { signals: [] }),
			ticket(6, { open: false })
		];
		expect(waiting(tickets, new Set(['1']))).toEqual([
			{ id: '2', title: 'Ticket 2', why: 'needs info' },
			{ id: '3', title: 'Ticket 3', why: 'needs a person' },
			{ id: '4', title: 'Ticket 4', why: 'blocked by', blocker: '2' },
			{ id: '5', title: 'Ticket 5', why: NOT_MARKED_READY }
		]);
	});

	it('words a Ticket no Signal marks ready as NOT_MARKED_READY, and leaves a ready one not reached, needing no person', () => {
		const got = waiting([ticket(1, { signals: [] }), ticket(2)], new Set());
		expect(got.map((w) => w.why)).toEqual([NOT_MARKED_READY, 'not reached']);
		expect(got.some(needsAPerson)).toBe(false);
	});
});

describe('waiting on a Ticket outside the Feature', () => {
	it("marks a blocker that is not among the Feature's Tickets, and only that", () => {
		const tickets = [
			ticket(1),
			ticket(2, { blockedBy: [{ id: '1', open: true }] }),
			ticket(3, { blockedBy: [{ id: '90', open: true }] })
		];
		expect(waiting(tickets, new Set())).toEqual([
			{ id: '1', title: 'Ticket 1', why: 'not reached' },
			{ id: '2', title: 'Ticket 2', why: 'blocked by', blocker: '1' },
			{ id: '3', title: 'Ticket 3', why: 'blocked by', blocker: '90', outside: true }
		]);
	});

	it('keeps the reason `blocked by`, with the blocker, for the Board and Waiting on you', () => {
		const tickets = [ticket(3, { blockedBy: [{ id: '90', open: true }] })];
		const [w] = waiting(tickets, new Set());
		expect(w).toMatchObject({ why: 'blocked by', blocker: '90' });
		expect(needsAPerson(w ?? {})).toBe(false);
		expect(progress(tickets, new Set(), null)).toEqual([
			{ id: '3', title: 'Ticket 3', state: 'waiting', why: 'blocked by #90' }
		]);
	});
});
