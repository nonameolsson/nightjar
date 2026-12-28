// What is wrong across a Feature's Tickets rather than in one Ticket's body (docs/ticket-contract.md): checked by `nightjar doctor FEATURE`, shown in the `nightjar ui` detail panel (`readFeature` in src/ui-tracker.ts), and checked by a run as it takes a Feature (src/build.ts).
import { blockingFault, type BlockedTicket } from './blocking-words.js';
import { startable } from './plan.js';
import { bodyFaults, type ContractFault, type ContractGap } from './ticket-contract.js';
import type { Feature, ItemId, Ticket } from './tracker.js';
import { workflowLine } from './workflow.js';

export interface FeatureFaults {
	// the faults of each open Ticket, by its id; a Ticket that holds is absent
	readonly tickets: ReadonlyMap<ItemId, readonly string[]>;
	// the faults of the Feature as a whole
	readonly feature: readonly string[];
}

// The groups of open Tickets that wait on each other, each as its members in the Feature's order.
function loops(open: readonly Ticket[]): Ticket[][] {
	const byId = new Map(open.map((t) => [t.id, t]));
	const next = (t: Ticket): Ticket[] =>
		t.blockedBy.flatMap((b) => {
			const blocker = byId.get(b.id);
			return blocker === undefined ? [] : [blocker];
		});
	// Tarjan's strongly connected components
	const index = new Map<ItemId, number>();
	const low = new Map<ItemId, number>();
	const stack: Ticket[] = [];
	const onStack = new Set<ItemId>();
	const found: Ticket[][] = [];
	let counter = 0;
	const visit = (t: Ticket): void => {
		index.set(t.id, counter);
		low.set(t.id, counter);
		counter += 1;
		stack.push(t);
		onStack.add(t.id);
		for (const n of next(t)) {
			if (!index.has(n.id)) {
				visit(n);
				low.set(t.id, Math.min(low.get(t.id) ?? 0, low.get(n.id) ?? 0));
			} else if (onStack.has(n.id)) {
				low.set(t.id, Math.min(low.get(t.id) ?? 0, index.get(n.id) ?? 0));
			}
		}
		if (low.get(t.id) !== index.get(t.id)) return;
		const group: Ticket[] = [];
		for (;;) {
			const member = stack.pop();
			if (member === undefined) break;
			onStack.delete(member.id);
			group.push(member);
			if (member.id === t.id) break;
		}
		if (group.length > 1 || next(t).some((n) => n.id === t.id)) found.push(group);
	};
	for (const t of open) if (!index.has(t.id)) visit(t);
	const order = (t: Ticket) => open.indexOf(t);
	return found.map((g) => g.sort((a, b) => order(a) - order(b)));
}

// The faults across a Feature's Tickets, each with what it is
interface Across {
	readonly tickets: ReadonlyMap<ItemId, readonly ContractFault[]>;
	readonly feature: readonly ContractFault[];
}

const worded = (faults: readonly ContractFault[]) => faults.map((f) => f.fault);

// The faults across `tickets`, the whole of a Feature's Tickets: an open blocker outside them, a blocking loop,
// an open Ticket a build would skip, no open Ticket, and a Workflow `workflows` does not name.
// `ref` spells an item's id as the Tracker does. `blocking`, what the Blocking Features reader (src/blocking-features.ts)
// found of these Tickets, names each outside blocker's Feature, its pull request and where it stands; without it, only the blocker.
export function featureFaults(
	feature: Feature,
	tickets: readonly Ticket[],
	workflows: readonly string[],
	ref: (id: ItemId) => string,
	blocking: readonly BlockedTicket[] = []
): FeatureFaults {
	const across = faultsAcross(feature, tickets, workflows, ref, blocking);
	return {
		tickets: new Map([...across.tickets].map(([id, faults]) => [id, worded(faults)])),
		feature: worded(across.feature)
	};
}

function faultsAcross(
	feature: Feature,
	tickets: readonly Ticket[],
	workflows: readonly string[],
	ref: (id: ItemId) => string,
	blocking: readonly BlockedTicket[]
): Across {
	const open = tickets.filter((t) => t.open);
	const own = new Set(tickets.map((t) => t.id));
	const forTickets = new Map<ItemId, ContractFault[]>();
	const add = (id: ItemId, fault: string, gap: ContractGap) =>
		forTickets.set(id, [...(forTickets.get(id) ?? []), { fault, gap }]);
	for (const ticket of open) {
		for (const blocker of ticket.blockedBy) {
			if (blocker.open && !own.has(blocker.id)) {
				const found = blocking.find((b) => b.ticket.id === ticket.id && b.blocker === blocker.id);
				const wait = found ?? {
					ticket,
					blocker: blocker.id,
					feature: null,
					pull: null,
					state: null
				};
				add(ticket.id, blockingFault(wait, ref), { kind: 'blocked', blocker: blocker.id });
			}
		}
		if (!ticket.signals.includes('ready')) {
			add(
				ticket.id,
				'It does not carry the ready Signal, so a build skips it; give it the Signal or close it.',
				{ kind: 'ready' }
			);
		}
	}
	const forFeature: ContractFault[] = [];
	const addFeature = (fault: string, gap: ContractGap) => forFeature.push({ fault, gap });
	if (open.length === 0) {
		addFeature('It has no open Ticket, so a build has nothing to do.', { kind: 'noTicket' });
	}
	for (const group of loops(open)) {
		const names = group.map((t) => ref(t.id)).join(', ');
		addFeature(`The Tickets ${names} block each other in a loop, so none of them is built.`, {
			kind: 'loop',
			tickets: group.map((t) => t.id)
		});
	}
	const asked = workflowLine(feature.body);
	if (asked !== undefined && !workflows.some((n) => n.toLowerCase() === asked.toLowerCase())) {
		const known = workflows.length === 0 ? 'factory.json names none' : workflows.join(', ');
		addFeature(
			`Its **Workflow:** line names \`${asked}\`, which factory.json does not have. The Workflows known: ${known}.`,
			{ kind: 'workflow', known: workflows }
		);
	}
	return { tickets: forTickets, feature: forFeature };
}

// A Feature's Tickets against the Ticket contract (docs/ticket-contract.md).
export interface TicketChecks {
	// the faults of each open Ticket, in the Tracker's order, by its id; none for one that holds. A closed Ticket is not checked.
	readonly tickets: ReadonlyMap<ItemId, readonly string[]>;
	// the faults of the Feature as a whole
	readonly feature: readonly string[];
}

// The check `nightjar doctor FEATURE` runs and the Feature detail panel of `nightjar ui` shows: each open Ticket's own faults
// (its body, then what its Feature's Tickets say of it), and the Feature's. A lone issue is its own one Ticket, so it is checked as that.
// `blocking` is what the Blocking Features reader found of these Tickets, as `featureFaults` takes it.
export function checkTickets(
	feature: Feature,
	tickets: readonly Ticket[],
	workflows: readonly string[],
	ref: (id: ItemId) => string,
	blocking: readonly BlockedTicket[] = []
): TicketChecks {
	const found = checked(feature, tickets, faultsAcross(feature, tickets, workflows, ref, blocking));
	return {
		tickets: new Map([...found.tickets].map(([id, faults]) => [id, worded(faults)])),
		feature: worded(found.feature)
	};
}

// Each open Ticket's own faults, its body's then those `across` its Feature's Tickets say of it, and the Feature's
function checked(feature: Feature, tickets: readonly Ticket[], across: Across): Across {
	const each = new Map<ItemId, readonly ContractFault[]>();
	for (const ticket of tickets) {
		if (!ticket.open) continue;
		each.set(ticket.id, [...bodyFaults(ticket.body), ...(across.tickets.get(ticket.id) ?? [])]);
	}
	return { tickets: each, feature: across.feature };
}

// A fault a run hands a Feature back for: its line, opened by what has it, the item that has it and what it is
export interface ClaimFault extends ContractFault {
	readonly on: ItemId;
}

// The faults a run hands a Feature back for as it takes it: those of `checkTickets`, but for what the build handles in its own way, which is a Ticket blocked by another Feature, and a Ticket without the ready Signal while another can be built. The build skips that Ticket, so nothing of it is checked, its body neither: the others are built, and its own faults are said once it is ready.
// One line per fault, opened by the `ref` of what has it; a Lone issue is its own one Ticket, so its lines name none. None when the Feature passes. With `workflows` null, as for a Feature of another repo read ahead of the run, its Workflow line is not checked.
export function claimFaults(
	feature: Feature,
	tickets: readonly Ticket[],
	workflows: readonly string[] | null,
	ref: (id: ItemId) => string
): ClaimFault[] {
	const othersBuild = startable(tickets, new Set()).length > 0;
	const taken = othersBuild
		? tickets.filter((t) => !t.open || t.signals.includes('ready'))
		: tickets;
	const own = new Set(taken.map((t) => t.id));
	// the Tickets as the check reads them here, without what the build handles: a wait on a Ticket it skips, or on one of another Feature, is no fault
	const read = taken.map((t) => ({
		...t,
		blockedBy: t.blockedBy.filter((b) => own.has(b.id))
	}));
	// names not known are taken to hold the one the Feature asks for
	const known = workflows ?? [workflowLine(feature.body) ?? ''];
	const checks = checked(feature, read, faultsAcross(feature, read, known, ref, []));
	const named = (on: ItemId, { fault, gap }: ContractFault): ClaimFault => ({
		on,
		fault: feature.lone === true ? fault : `${ref(on)}: ${fault}`,
		gap
	});
	return [
		...[...checks.tickets].flatMap(([id, faults]) => faults.map((f) => named(id, f))),
		...checks.feature.map((f) => named(feature.id, f))
	];
}

// How many of the checked Tickets meet the Ticket contract (`meet`), of how many (`of`).
export interface Tally {
	readonly meet: number;
	readonly of: number;
}

// How many of the checked Tickets hold, of how many; a Feature's own faults do not count here.
export function tallyChecks(checks: TicketChecks): Tally {
	const faults = [...checks.tickets.values()];
	return { meet: faults.filter((f) => f.length === 0).length, of: faults.length };
}
