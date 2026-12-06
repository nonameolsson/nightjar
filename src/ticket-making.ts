// How a Tracker makes a Feature's Tickets, as a client of @nonameolsson/nightjar/tickets makes them too (docs/adr/0016). Pure: it loads no Adapter and reads no file.
import type { Signal } from './signals.js';
import type { Blocker, Feature, Ticket } from './tracker.js';

// A Feature's children, given in their link order, by their backlog rank first and by that order where ranks tie; an item `rankOf` gives no rank (undefined) comes after every ranked one.
export function rankOrder<T>(items: readonly T[], rankOf: (item: T) => number | undefined): T[] {
	return items
		.map((item, at) => ({ item, at, rank: rankOf(item) ?? Infinity }))
		.sort((a, b) => (a.rank === b.rank ? a.at - b.at : a.rank < b.rank ? -1 : 1))
		.map((r) => r.item);
}

// A Lone issue as its own one Ticket, ready by its Go: it carries the ready Signal whether or not the issue does, and keeps its other Signals. `open` is true unless the Tracker says the issue is closed.
export function loneTicket(
	feature: Feature,
	signals: readonly Signal[],
	blockedBy: readonly Blocker[],
	open = true
): Ticket {
	return {
		id: feature.id,
		title: feature.title,
		body: feature.body,
		open,
		signals: signals.includes('ready') ? signals : [...signals, 'ready'],
		blockedBy
	};
}
