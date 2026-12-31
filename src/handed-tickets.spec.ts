import { describe, expect, it } from 'vitest';
import { memoryLogbook } from './fakes/logbook.js';
import {
	askedWhy,
	CLAIMED,
	contractWhy,
	handedInLog,
	handedKind,
	leftOf,
	UNCHANGED,
	unclearWhy
} from './handed-tickets.js';
import { noteFor } from './logbook.js';

describe('handedKind', () => {
	it('tells what stopped a Ticket from the reason and the Cause its hand-back recorded', () => {
		expect(handedKind(UNCHANGED, 'outOfReach')).toBe('unchanged');
		expect(handedKind(CLAIMED, 'check')).toBe('claimed');
		expect(handedKind(contractWhy(['It has no list.']), 'contract')).toBe('contract');
		expect(handedKind(askedWhy(2, 1), 'question')).toBe('question');
		expect(handedKind(unclearWhy(3), 'question')).toBe('unclear');
		expect(handedKind('read ECONNRESET', 'passing')).toBe('passing');
		expect(handedKind('it reached its budget', 'outOfReach')).toBe('budget');
		expect(handedKind('the login is rejected', 'machine')).toBe('lasting');
	});
});

describe('handedInLog', () => {
	const logged = () => {
		const logbook = memoryLogbook();
		return {
			note: noteFor(logbook, '1', () => new Date('2026-12-03T14:13:00Z')),
			read: () => handedInLog(logbook.read('1') ?? [])
		};
	};
	const why = 'it reached its budget';

	it('reads back a Ticket with its reason, its Cause and the branch that keeps its attempt', () => {
		const { note, read } = logged();
		note({ kind: 'handed', to: 'needsInfo', why, cause: 'outOfReach', ticket: '2' });
		note({ kind: 'thrownAway', branch: 'factory/1-attempt-2', why, ticket: '2' });
		expect([...read().values()]).toEqual([
			{ id: '2', kind: 'budget', why, cause: 'outOfReach', branch: 'factory/1-attempt-2' }
		]);
	});

	it('leaves out one started or built since, and what is no Ticket’s', () => {
		const { note, read } = logged();
		note({ kind: 'handed', to: 'needsInfo', why, cause: 'outOfReach', ticket: '2' });
		note({ kind: 'handed', to: 'needsInfo', why, cause: 'outOfReach', ticket: '3' });
		note({ kind: 'handed', to: 'needsInfo', why: '1 Ticket waits', cause: 'question' });
		note({ kind: 'ticketStarted', ticket: '2', title: 'Share the function' });
		expect([...read().keys()]).toEqual(['3']);
	});

	it('takes no branch from an attempt thrown away for another reason', () => {
		const { note, read } = logged();
		note({ kind: 'handed', to: 'needsInfo', why, cause: 'outOfReach', ticket: '2' });
		note({ kind: 'thrownAway', branch: 'factory/1-attempt-2', why: 'another', ticket: '2' });
		expect(read().get('2')).not.toHaveProperty('branch');
	});
});

describe('leftOf', () => {
	it('keeps the Tickets on the person whose hand-back is known', () => {
		const handed = { id: '2', kind: 'budget', why: 'it reached its budget', cause: 'outOfReach' };
		const known = new Map([['2', { ...handed, kind: 'budget', cause: 'outOfReach' } as const]]);
		const left = [
			{ id: '2', title: 'A', why: 'needs info' },
			{ id: '3', title: 'B', why: 'needs info' },
			{ id: '4', title: 'C', why: 'not reached' }
		];
		expect(leftOf(left, known, [])).toEqual([handed]);
	});
});
