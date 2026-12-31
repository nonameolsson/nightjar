// The Tickets a run handed back, kept until it ends, when the Feature's one Hand-back comment names each with why (docs/adr/0073). The Logbook holds them too, so the next run reads back what one that ended without an outcome never said.
import type { Cause } from './cause.js';
import type { LogbookEntry } from './logbook.js';
import { needsAPerson, type Waiting } from './plan.js';
import { bodyFaults, type ContractGap } from './ticket-contract.js';
import type { ItemId, Ticket } from './tracker.js';

// What stopped a Ticket: its build Session ran out of budget or time, met a passing or a lasting fault, changed no file, or claimed the work was there on a red check; its text fails the Ticket contract; or it has questions, which `unclear` still has after its last round.
export type HandedKind =
	'budget' | 'passing' | 'lasting' | 'unchanged' | 'claimed' | 'contract' | 'question' | 'unclear';

export interface HandedTicket {
	readonly id: ItemId;
	readonly kind: HandedKind;
	// the reason as the Logbook has it
	readonly why: string;
	readonly cause: Cause;
	// the local branch that keeps the attempt, when it left anything
	readonly branch?: string;
	// the comment on the Ticket that asks its questions, when the Tracker gave its address
	readonly link?: string;
	// what a Session or a command said, which no pull request holds
	readonly details?: string;
}

export const UNCHANGED = 'it said it built the Ticket but changed no file';
export const CLAIMED = 'it said the branch already does what the Ticket asks, but the check is red';
export const contractWhy = (faults: readonly string[]): string =>
	`it fails the Ticket contract: ${faults.join(' ')}`;
export const askedWhy = (questions: number, round: number): string =>
	`it asked ${String(questions)} question${questions === 1 ? '' : 's'}, round ${String(round)}`;
export const unclearWhy = (rounds: number): string =>
	`still unclear after ${String(rounds)} question rounds, so a person builds it`;

// What stopped a Ticket, from the reason and the Cause its hand-back recorded.
export function handedKind(why: string, cause: Cause): HandedKind {
	if (why === UNCHANGED) return 'unchanged';
	if (why === CLAIMED) return 'claimed';
	if (cause === 'contract') return 'contract';
	if (cause === 'question') return why.startsWith('still unclear') ? 'unclear' : 'question';
	if (cause === 'passing') return 'passing';
	return cause === 'outOfReach' ? 'budget' : 'lasting';
}

// A Ticket handed back that still waits on the person, with what its text lacks where it fails the Ticket contract.
export interface LeftTicket extends HandedTicket {
	readonly gaps?: readonly ContractGap[];
}

// Of the Tickets left waiting, those on the person whose hand-back is `known`; `tickets` holds each one's text as it is now.
export const leftOf = (
	left: readonly Waiting[],
	known: ReadonlyMap<ItemId, HandedTicket>,
	tickets: readonly Ticket[]
): LeftTicket[] =>
	left.filter(needsAPerson).flatMap(({ id }) => {
		const handed = known.get(id);
		if (handed?.kind !== 'contract') return handed === undefined ? [] : [handed];
		const body = tickets.find((t) => t.id === id)?.body ?? '';
		return [{ ...handed, gaps: bodyFaults(body).map((f) => f.gap) }];
	});

// The Tickets a Feature's Logbook says were handed back and not built or started since, each with its last reason and attempt branch.
export function handedInLog(entries: readonly LogbookEntry[]): Map<ItemId, HandedTicket> {
	const handed = new Map<ItemId, HandedTicket>();
	for (const e of entries) {
		const id = e.ticket;
		if (id === undefined) continue;
		if (e.kind === 'ticketStarted' || e.kind === 'ticketBuilt') handed.delete(id);
		else if (e.kind === 'handed') {
			const cause = e.cause ?? 'unknown';
			handed.set(id, { id, kind: handedKind(e.why, cause), why: e.why, cause });
		} else if (e.kind === 'thrownAway' && e.branch !== null) {
			const last = handed.get(id);
			// the attempt is kept right after the hand-back, for the same reason
			if (last?.why === e.why) handed.set(id, { ...last, branch: e.branch });
		}
	}
	return handed;
}
