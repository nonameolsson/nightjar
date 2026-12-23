// A Go on a Ticket (docs/articles/the-go.md): a Ticket is built by its Feature, never alone, so the Go a trusted person gave a Ticket means its Feature. This module reads those Gos and says which a run moves to the Feature and which it leaves, and makes the move: the Go on the Feature, off the Ticket, a comment on each, and a note in the Feature's Logbook. `nightjar doctor` and Today's Your move read the same plan, and write nothing.
import { DOCS_SITE, footer } from './footer.js';
import { noteFor, type Logbook } from './logbook.js';
import { why } from './say.js';
import { RateLimit } from './rate-limit.js';
import type { Feature, GoCarrier, ItemId, Tracker } from './tracker.js';
import { idMark } from './view-text.js';

// Where the Article that says it is, which each comment links.
export const GO_ON_A_TICKET_URL = `${DOCS_SITE}/the-go/#a-go-on-a-ticket`;

// An item as the plan names it.
interface Named {
	readonly id: ItemId;
	readonly title: string;
}

// A Go a trusted person gave a Ticket, which a run moves to the Ticket's Feature.
export interface GoMove {
	readonly ticket: Named;
	readonly feature: Feature;
	// the trusted login that gave it
	readonly by: string;
	// whether the Feature carries the Go already, so only the Ticket's is taken off
	readonly already: boolean;
	// the logins the Feature is assigned to, empty for none; null when the Tracker cannot say
	readonly assignees: readonly string[] | null;
}

// A Go on a Ticket that a run leaves where it is, and why.
export interface GoLeft {
	readonly ticket: Named;
	// the Feature that owns the Ticket, when the Tracker names one it reaches
	readonly feature?: ItemId;
	// whether that Feature is closed, so a Go put on it would build nothing
	readonly closed?: boolean;
	// what follows "a run does not move it: "
	readonly why: string;
}

// What a run does with the Gos on Tickets.
export interface TicketGos {
	readonly moves: readonly GoMove[];
	readonly left: readonly GoLeft[];
}

// The reads the plan makes of the Tracker. A Tracker without `goGivenBy`, or without `trusts`, cannot say whether a Go is a trusted person's, so none is moved.
export type GoReader = Partial<Pick<Tracker, 'goGivenBy' | 'trusts' | 'standing' | 'feature'>>;

// Who gave the Ticket the Go, when a trusted person did; else why a run does not move it.
async function giverOf(
	tracker: GoReader,
	ticket: ItemId
): Promise<{ readonly by: string } | { readonly why: string }> {
	if (tracker.goGivenBy === undefined) return { why: 'this Tracker cannot say who gave the Go' };
	const by = await tracker.goGivenBy(ticket);
	if (by === null) return { why: 'the Tracker keeps no record of who gave the Go' };
	if (tracker.trusts === undefined) {
		return { why: `this Tracker cannot say whether @${by}, who gave the Go, is trusted` };
	}
	return (await tracker.trusts(by)) ? { by } : { why: `@${by}, who gave the Go, is not trusted` };
}

// What a run does with the Go on `carrier`, a Ticket of Feature `id`. A Tracker fault is thrown.
async function ticketGoOf(
	tracker: GoReader,
	carrier: GoCarrier,
	id: ItemId,
	carriers: readonly GoCarrier[]
): Promise<GoMove | GoLeft> {
	const ticket = { id: carrier.id, title: carrier.title };
	const owner = carriers.find((o) => o.id === id);
	// read before who gave the Go: whoever did, the way on is not to put it on a closed Feature. A carrier is open
	const standing = owner === undefined ? await tracker.standing?.(id) : undefined;
	if (standing?.closed === true) {
		return { ticket, feature: id, closed: true, why: `its Feature, ${idMark(id)}, is closed` };
	}
	const given = await giverOf(tracker, carrier.id);
	if ('why' in given) return { ticket, feature: id, why: given.why };
	if (owner !== undefined) {
		return {
			ticket,
			feature: { id: owner.id, title: owner.title, body: owner.body },
			by: given.by,
			already: true,
			assignees: owner.assignees
		};
	}
	const feature = await tracker.feature?.(id);
	return {
		ticket,
		feature: feature ?? { id, title: '', body: '' },
		by: given.by,
		already: false,
		assignees: standing?.assignees ?? null
	};
}

// The Gos on Tickets among `carriers` (the items `carryingGo` lists), each as a move or left where it is. A Ticket the Tracker refuses to say enough of is left with the refusal as its reason, so it holds up no other. A Rate limit, which would refuse the rest too, is thrown.
export async function ticketGosOf(
	tracker: GoReader,
	carriers: readonly GoCarrier[]
): Promise<TicketGos> {
	const moves: GoMove[] = [];
	const left: GoLeft[] = [];
	for (const c of carriers) {
		if (c.kind !== 'ticket') continue;
		const ticket = { id: c.id, title: c.title };
		if (c.feature === undefined) {
			left.push({ ticket, why: 'the Tracker names no Feature of it that this run reaches' });
			continue;
		}
		try {
			const go = await ticketGoOf(tracker, c, c.feature, carriers);
			if ('why' in go) left.push(go);
			else moves.push(go);
		} catch (fault) {
			if (fault instanceof RateLimit) throw fault;
			left.push({
				ticket,
				feature: c.feature,
				why: `could not read who gave the Go, or its Feature: ${why(fault)}`
			});
		}
	}
	return { moves, left };
}

// What `doctor` says of a move a run would make.
export const moveLine = (move: GoMove): string =>
	move.already
		? `would take the Go off Ticket ${idMark(move.ticket.id)}: its Feature, ${idMark(move.feature.id)}, carries it already`
		: `would move the Go from Ticket ${idMark(move.ticket.id)} to its Feature, ${idMark(move.feature.id)}`;

// The comment on the Feature the Go moved to.
const featureComment = (move: GoMove): string =>
	`Nightjar moved the Go here from Ticket ${idMark(move.ticket.id)}, as a Ticket is built by its Feature and never alone ([The Go](${GO_ON_A_TICKET_URL})).${footer('the-go')}`;

// The comment on the Ticket the Go came off.
const ticketComment = (move: GoMove): string =>
	move.already
		? `Nightjar took the Go off this Ticket, as its Feature, ${idMark(move.feature.id)}, carries it already and a Ticket is built by its Feature, never alone ([The Go](${GO_ON_A_TICKET_URL})).${footer('the-go')}`
		: `Nightjar moved the Go from this Ticket to its Feature, ${idMark(move.feature.id)}, as a Ticket is built by its Feature and never alone ([The Go](${GO_ON_A_TICKET_URL})).${footer('the-go')}`;

export interface MoveDeps {
	readonly tracker: Pick<Tracker, 'addSignal' | 'removeSignal' | 'comment'>;
	readonly say: (line: string) => void;
	readonly logbook?: Logbook;
	readonly now: () => Date;
}

// Moves one Go: the Go on the Feature first, then off the Ticket, so a fault between the two leaves the Go on both and the next tick finishes it (docs/adr/0064); then a comment on each (on the Ticket alone when the Feature carried the Go), which a fault never undoes, and the Logbook note. A fault in either Signal write is thrown, a Rate limit too; a fault in a comment or the Logbook is said.
export async function moveGo(deps: MoveDeps, move: GoMove): Promise<void> {
	const { tracker, say } = deps;
	if (!move.already) await tracker.addSignal(move.feature.id, 'go');
	await tracker.removeSignal(move.ticket.id, 'go');
	say(
		move.already
			? `took the Go off Ticket ${idMark(move.ticket.id)} ${move.ticket.title}: its Feature, ${idMark(move.feature.id)}, carries it already`
			: `moved the Go from Ticket ${idMark(move.ticket.id)} ${move.ticket.title} to its Feature, ${idMark(move.feature.id)} ${move.feature.title}`
	);
	const comments: [ItemId, string][] = move.already
		? [[move.ticket.id, ticketComment(move)]]
		: [
				[move.feature.id, featureComment(move)],
				[move.ticket.id, ticketComment(move)]
			];
	for (const [id, body] of comments) {
		try {
			await tracker.comment(id, body);
		} catch (fault) {
			say(`${idMark(id)}: could not comment on the Go that moved: ${why(fault)}`);
		}
	}
	if (deps.logbook !== undefined) {
		try {
			noteFor(
				deps.logbook,
				move.feature.id,
				deps.now
			)({
				kind: 'goMoved',
				from: move.ticket.id,
				by: move.by,
				...(move.already ? { already: true } : {})
			});
		} catch (fault) {
			say(
				`${idMark(move.feature.id)}: could not write the Go's move to the Logbook: ${why(fault)}`
			);
		}
	}
}

// The moves a run makes now, each Feature's first move putting the Go on it and any later one for the same Feature only taking the Ticket's off; a Feature in `busy` (a Slot holds it) waits for its work to end. A Rate limit is thrown, for the run to pause on; another fault is said, and the Go stays where it is for the next tick. `left` are said once each, through `told`. `held` becomes the Features of the moves not made: one may carry the Go while its Ticket still does, and building it now would have the Ticket's Go move again after the build and build it twice.
export async function moveGos(
	deps: MoveDeps,
	gos: TicketGos,
	busy: ReadonlySet<ItemId>,
	told: Set<string>,
	held: Set<ItemId>
): Promise<void> {
	for (const l of gos.left) {
		const line = `${idMark(l.ticket.id)} ${l.ticket.title}: the Go is on Ticket ${idMark(l.ticket.id)} and a run does not move it: ${l.why}`;
		if (told.has(line)) continue;
		told.add(line);
		deps.say(line);
	}
	const unmade = new Set(gos.moves);
	const put = new Set<ItemId>();
	try {
		for (const move of gos.moves) {
			if (busy.has(move.feature.id)) continue;
			const next = put.has(move.feature.id) ? { ...move, already: true } : move;
			try {
				await moveGo(deps, next);
				put.add(move.feature.id);
				unmade.delete(move);
			} catch (fault) {
				if (fault instanceof RateLimit) throw fault;
				deps.say(
					`${idMark(move.ticket.id)}: could not move its Go to ${idMark(move.feature.id)}, which is not built until it has moved: ${why(fault)}`
				);
			}
		}
	} finally {
		// a Rate limit ends the moves early, and --once goes on to build
		held.clear();
		for (const move of unmade) held.add(move.feature.id);
	}
}
