// The Blocking Features of a Feature (GLOSSARY.md): for each open Ticket that waits on an open item outside the Feature, that item's Feature, its pull request and where it stands. The one reader `nightjar doctor FEATURE`, the build and the page share, so they never disagree; it reads, and never changes a Signal or posts. What it gives, and its words, are src/blocking-words.ts's.
import type { BlockedTicket, BlockingPull, BlockingState } from './blocking-words.js';
import type { CodeHost } from './code-host.js';
import type { Feature, ItemId, Ticket, TicketOutline, Tracker } from './tracker.js';
import { BRANCH_PREFIX, branchFor } from './worktree.js';

export type { BlockedTicket, BlockingPull, BlockingState } from './blocking-words.js';

// What is read of one Blocking Feature, once however many Tickets wait on it.
interface Stand {
	readonly pull: BlockingPull | null;
	readonly state: Exclude<BlockingState, 'no-feature'>;
}

const HELD = new Set(['needsInfo', 'human']);
const GIVEN = new Set(['go', 'working']);

// The Feature's state from its Signals and its pull requests, found by its branch under each of the Code host's prefixes. One level only: what the Blocking Feature itself waits on is not read.
async function standingOf(
	feature: Pick<Feature, 'id' | 'title'>,
	tracker: Pick<Tracker, 'standing'>,
	host: Pick<CodeHost, 'openPull' | 'mergedPulls' | 'branchPrefixes'>
): Promise<Stand> {
	const branches = (host.branchPrefixes ?? [BRANCH_PREFIX]).map((prefix) =>
		branchFor(feature.id, feature.title, prefix)
	);
	const { signals } = await tracker.standing(feature.id);
	let pull: BlockingPull | null = null;
	for (const branch of branches) {
		const open = await host.openPull(branch);
		if (open !== null) {
			pull = { reference: `#${String(open.id)}`, url: open.url };
			break;
		}
	}
	if (signals.some((s) => HELD.has(s))) return { pull, state: 'waiting' };
	if (pull !== null) return { pull, state: 'draft' };
	if (host.mergedPulls !== undefined) {
		for (const branch of branches) {
			if ((await host.mergedPulls(branch)).length > 0) return { pull, state: 'merged-open' };
		}
	}
	return { pull, state: signals.some((s) => GIVEN.has(s)) ? 'queued' : 'no-go' };
}

// Whether no Ticket of `tickets`, the whole of one Feature's, can be built until a Blocking Feature moves: there is an open Ticket, and every open one waits on `blocked`, their waits as `blockerWaits` or the reader gives them, itself or through an open Ticket of the Feature that does.
export function everyTicketWaits(
	tickets: readonly Ticket[],
	blocked: readonly { readonly ticket: Pick<Ticket, 'id'> }[]
): boolean {
	const open = tickets.filter((t) => t.open);
	const held = new Set(blocked.map((b) => b.ticket.id));
	for (let grew = true; grew;) {
		grew = false;
		for (const t of open) {
			if (!held.has(t.id) && t.blockedBy.some((b) => b.open && held.has(b.id))) {
				held.add(t.id);
				grew = true;
			}
		}
	}
	return open.length > 0 && open.every((t) => held.has(t.id));
}

// Each open Ticket's wait on an open blocker outside `tickets`, the whole of one Feature's Tickets, in the Tickets' order and each Ticket's blockers' order: the waits whose blocker's Feature is a Blocking Feature.
export function blockerWaits(
	tickets: readonly TicketOutline[]
): { readonly ticket: TicketOutline; readonly blocker: ItemId }[] {
	const own = new Set(tickets.map((t) => t.id));
	return tickets.flatMap((ticket) =>
		ticket.open
			? ticket.blockedBy
					.filter((b) => b.open && !own.has(b.id))
					.map((b) => ({ ticket, blocker: b.id }))
			: []
	);
}

// Every open Ticket's wait on an open blocker outside `tickets`, the whole of one Feature's Tickets, in the Tickets' order and each Ticket's blockers' order. Each blocker's Feature, and each Blocking Feature's standing, is read once.
export async function blockingFeatures(
	tickets: readonly TicketOutline[],
	tracker: Pick<Tracker, 'featureOf' | 'standing'>,
	host: Pick<CodeHost, 'openPull' | 'mergedPulls' | 'branchPrefixes'>
): Promise<BlockedTicket[]> {
	const owners = new Map<ItemId, Promise<Pick<Feature, 'id' | 'title'> | null>>();
	const standings = new Map<ItemId, Promise<Stand>>();
	const ownerOf = (blocker: ItemId) => {
		if (tracker.featureOf === undefined) return null;
		let found = owners.get(blocker);
		if (found === undefined) {
			// a Tracker that throws before it answers fails this blocker alone, as one that rejects does
			found = Promise.resolve(blocker).then((id) => tracker.featureOf?.(id) ?? null);
			owners.set(blocker, found);
		}
		return found;
	};
	const standingFor = (feature: Pick<Feature, 'id' | 'title'>) => {
		let found = standings.get(feature.id);
		if (found === undefined) {
			found = standingOf(feature, tracker, host);
			standings.set(feature.id, found);
		}
		return found;
	};
	const found: BlockedTicket[] = [];
	for (const { ticket, blocker } of blockerWaits(tickets)) {
		const waits = { ticket: { id: ticket.id, title: ticket.title }, blocker };
		const unknown = { ...waits, feature: null, pull: null, state: null };
		const owner = ownerOf(blocker);
		if (owner === null) {
			found.push(unknown);
			continue;
		}
		try {
			const feature = await owner;
			if (feature === null) {
				found.push({ ...waits, feature: null, pull: null, state: 'no-feature' });
				continue;
			}
			const { pull, state } = await standingFor({ id: feature.id, title: feature.title });
			found.push({ ...waits, feature: { id: feature.id, title: feature.title }, pull, state });
		} catch {
			// a blocker the Tracker or Code host cannot read is named as before, alone
			found.push(unknown);
		}
	}
	return found;
}
