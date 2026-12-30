// The Tracker seam (docs/adr/0001): the build loop calls nothing else there.
import { endsWithFooter } from './footer.js';
import type { Signal } from './signals.js';
import { readMarker } from './template.js';

// An item's id as its Tracker spells it (`42`, `PROJ-123`); Nightjar never reads meaning into it.
export type ItemId = string;

// A Feature (GLOSSARY.md): what Nightjar builds into one draft pull request, from its Tickets.
export interface Feature {
	readonly id: ItemId;
	readonly title: string;
	readonly body: string;
	// a lone issue: an issue with no sub-issues, built as a Feature of one Ticket, itself
	readonly lone?: true;
}

// A Feature that waits on a person, with the Signal it carries; needs info when it carries both.
export interface WaitingFeature extends Feature {
	readonly signal: Extract<Signal, 'needsInfo' | 'human'>;
}

// waitingOn from a lookup of one Signal at a time, as a Tracker query cannot ask for either of two.
export async function waitingFrom(
	featuresWith: (signal: WaitingFeature['signal']) => Promise<Feature[]>
): Promise<WaitingFeature[]> {
	const found = new Map<ItemId, WaitingFeature>();
	// needs info is read last, so it wins on a Feature that carries both
	for (const signal of ['human', 'needsInfo'] as const) {
		for (const f of await featuresWith(signal)) found.set(f.id, { ...f, signal });
	}
	return [...found.values()].sort((a, b) => a.id.localeCompare(b.id, 'en', { numeric: true }));
}

// featuresFrom from what a Tracker's search found: those whose first marker names `source` (a search matches text anywhere, so a payload that quotes a marker is no Feature of it), oldest first.
export function sourcedFrom(
	source: string,
	found: readonly { id: ItemId; body: string; open: boolean; at: string }[]
): SourcedFeature[] {
	const sourced: SourcedFeature[] = [];
	for (const { id, body, open, at } of found) {
		const marker = readMarker(body);
		if (marker?.source === source) sourced.push({ id, key: marker.key, open, at });
	}
	return sourced.sort(
		(a, b) =>
			Date.parse(a.at) - Date.parse(b.at) || a.id.localeCompare(b.id, 'en', { numeric: true })
	);
}

// A Ticket (GLOSSARY.md): one piece of a Feature, which one Session builds.
export interface Ticket {
	readonly id: ItemId;
	readonly title: string;
	readonly body: string;
	readonly open: boolean;
	readonly signals: readonly Signal[];
	// the Tickets that must be closed or built first
	readonly blockedBy: readonly Blocker[];
}

// An item a Ticket is blocked by, and whether it is still open.
export interface Blocker {
	readonly id: ItemId;
	readonly open: boolean;
}

// A comment on an item: who wrote it, what it says, when, and whether its author is trusted.
export interface Comment {
	readonly author: string;
	readonly body: string;
	readonly at: string;
	// whether its author is trusted, so the comment may reach the Coding agent
	readonly trusted: boolean;
}

// How a Ticket is linked to a pull request: `text` goes where the Code host shows references.
export interface TicketReference {
	readonly id: ItemId;
	readonly text: string;
}

// Who a Feature is assigned to and which Signals it carries.
export interface Standing {
	readonly assignees: readonly string[];
	readonly signals: readonly Signal[];
	// the Feature that owns this item, when it has no Tickets of its own and is itself one; only a Tracker with `loneIssues` says it
	readonly parent?: ItemId;
	// set when the item is closed on the Tracker
	readonly closed?: true;
}

// A Feature a Source made, found by the marker in its body.
export interface SourcedFeature {
	readonly id: ItemId;
	// what the marker says is the event's key; empty when the Source has none
	readonly key: string;
	readonly open: boolean;
	// when the Tracker made it, as an ISO date
	readonly at: string;
}

// The Tracker account the run is signed in as, which a client compares with the person it shows (docs/adr/0015); `id` is null where the Tracker gives only a name.
export interface Account {
	readonly name: string;
	readonly id: string | null;
}

// Where Nightjar reads Features and Tickets and sets Signals (GLOSSARY.md: Tracker). Each method is one thing the build loop asks of it; an optional one may be left out, and Nightjar skips what needs it.
export interface Tracker {
	// true when the Tracker can tell whether an issue has sub-issues, so an issue with none and no parent is a lone issue, a Feature of one Ticket; left out, it lists no such issue and builds nothing for one
	readonly loneIssues?: boolean;
	// the person Nightjar acts for when `me` is another login: config.json's `assignee` under a Nightjar App, whose bot `me` gives (docs/adr/0051). A Status note this person wrote, marker and footer both, is the Feature's until Nightjar writes its own (`statusNoteOf`). The comment that says a Feature waits on a person opens with an @mention of this person, and the Code host is asked to request their review of each draft (`CodeHost.requestReview`), as the acts of `me` never notify them. Left out where `me` is the person.
	readonly owner?: string;
	// the login Nightjar acts as: the signed-in person, or a Nightjar App's bot
	me(): Promise<string>;
	// optional, so a Tracker module written before it still loads: the signed-in account, with the name `me` gives and the Tracker's own id for it; left out, the run records `me`'s name with no id
	account?(): Promise<Account>;
	// the open Features assigned to `person` that carry the Go, oldest first
	assignedFeatures(person: string): Promise<Feature[]>;
	feature(id: ItemId): Promise<Feature>;
	// read before `nightjar <id>` claims a Feature; the signed-in person goes by the name `me` gives
	standing(id: ItemId): Promise<Standing>;
	// the Feature's Tickets in its own child order, each with its blockers
	tickets(featureId: ItemId): Promise<Ticket[]>;
	// the comments on a Feature or Ticket, oldest first
	comments(id: ItemId): Promise<Comment[]>;
	addSignal(id: ItemId, signal: Signal): Promise<void>;
	// a Signal the item does not carry is no fault
	removeSignal(id: ItemId, signal: Signal): Promise<void>;
	// A Tracker may resolve with the web address of the comment it made, or of the item it made it on, as a string; the Status note links a handed-back Ticket there. One that resolves with anything else leaves the link out.
	comment(id: ItemId, body: string): Promise<unknown>;
	reference(id: ItemId): TicketReference;
	// optional, so a Tracker module written before it still loads: the open Features assigned to `person` that carry needs info or needs a person, oldest first
	waitingOn?(person: string): Promise<WaitingFeature[]>;
	// optional, so a Tracker module written before it still loads: the Features, open or closed, whose body holds the marker of Source `source` (`nightjar:source=<name> key=<key>`), oldest first; the Tracker is the record of what a Source made
	featuresFrom?(source: string): Promise<SourcedFeature[]>;
	// optional, so a Tracker module written before it still loads: assigns the Feature to `person`, so a Source with `go: true` can give it the Go in their name
	assign?(id: ItemId, person: string): Promise<void>;
	// optional, so a Tracker module written before it still loads: whether `person` is trusted, by factory.json's trusted list when set, else the Tracker's own default (GitHub: write access; Azure DevOps: the project's Contributors group)
	trusts?(person: string): Promise<boolean>;
	// optional, so a Tracker module written before it still loads: how many Tickets each Feature has and how many are closed; every id asked about is answered, null for one whose count cannot be read
	ticketCounts?(featureIds: readonly ItemId[]): Promise<Map<ItemId, TicketCount | null>>;
	// optional, so a Tracker module written before it still loads: `person`'s Shelf, the open Features assigned to them that carry no Signal (a stray ready counts as none), most recently updated first, at most `max` of them, with how many there are in all (docs/adr/0009)
	shelf?(person: string, max: number): Promise<Shelf>;
	// optional, so a Tracker module written before it still loads: writes the Feature's Status note (docs/adr/0012), `body` with its marker first. The first call comments as the signed-in person; each later one edits that same comment in place, which notifies no one. A comment by anyone else is never touched, marker or not.
	statusNote?(id: ItemId, body: string): Promise<void>;
	// optional, so a Tracker module written before it still loads: closes the Feature as done, not as ruled out (GitHub: closed as completed; Azure DevOps: moved to its type's completed state), so it is no longer open anywhere `assignedFeatures`, `waitingOn` and `shelf` list. Closing one already closed is no fault. Only a Feature Nightjar made is closed this way (the base-red report, docs/adr/0029). Left out, the Feature stays open, and the caller says what it would have closed.
	closeFeature?(id: ItemId): Promise<void>;
	// optional, so a Tracker module written before it still loads: rewrites the title and body of a Feature Nightjar made, in place, so the report of a red base (docs/adr/0029) says what is true now. It touches nothing else (no Signal, no assignee, no state). Left out, the report keeps the text it was made with.
	rewriteFeature?(id: ItemId, text: ItemText): Promise<void>;
	// optional, so a Tracker module written before it still loads: up to `max` items that the body or a comment of `id` refers to, in the order they are first referred to (the body, then the comments oldest first), each with its title, body and comments. One level deep: what those items refer to is not followed. An item that cannot be read is skipped, and does not count toward `max`; `id` itself is never one of them. Read for an Exploration, whose agent has no network.
	referenced?(id: ItemId, max: number): Promise<ReferencedItem[]>;
	// optional, so a Tracker module written before it still loads: the open items assigned to `person` that carry the explore Signal and not the working Signal, oldest first, each with when the Tracker made it. Any item will do, a Feature or not. `--watch` runs these as Explorations, and `doctor` lists them; a Tracker without it is said to have no explore support, and `--watch` leaves Explorations on it alone.
	explorations?(person: string): Promise<WaitingExploration[]>;
	// optional, so a Tracker module written before it still loads: puts the Nightjar mark on the Feature, under the name factory.json's `mark` gave when the Tracker was built (GLOSSARY.md). Adding it to an item that has it is no fault. The mark is no Signal: Nightjar never reads it and never takes it off, so a Tracker has no method for either. Left out, the Tracker never marks.
	addMark?(id: ItemId): Promise<void>;
	// optional, so a Tracker module written before it still loads: writes `standing` to the item's own status, as a mirror for people (docs/adr/0043), mapped to the Tracker's own names (GitHub's issue status: queue is Todo, building and waiting are In progress, pull is In review). The run calls it only when factory.json's `issueStatus` is on, and only when the Standing changes; it never reads the status back, and it never asks for a status that closes the item. Left out, nothing is written.
	mirrorStanding?(id: ItemId, standing: MirroredStanding): Promise<void>;
	// optional, so a Tracker module written before it still loads: the Feature that owns the item, read now: the item itself when it is a Feature (GitHub: it has sub-issues; Azure DevOps: it is of the Feature's type), else its parent (GitHub: the sub-issue parent; Azure DevOps: the `Hierarchy-Reverse` link); null for an item with neither, such as a lone issue or a Ticket with no parent. The Blocking Features reader (src/blocking-features.ts) asks it of each open blocker outside a Feature; left out, a wait on another Feature names only the blocking item.
	featureOf?(id: ItemId): Promise<Feature | null>;
	// optional, so a Tracker module written before it still loads: many items read now in as few calls as the Tracker can (GitHub: one GraphQL query for each 50, and one more for the Tickets' blockers), each with what `feature` and `standing` give and, as `ask` says, what `comments` gives, its Tickets in outline, and the id of the Feature `featureOf` gives. `nightjar ui` reads its lists' Features, and the blockers of their Tickets, with it each minute, so those calls do not grow with them; the page's Not building list still reads the Tickets of each Feature of the Queue with `tickets`, as it needs their bodies and Signals. An item the Tracker cannot read is left out. Left out, the page reads each item alone.
	readMany?(ids: readonly ItemId[], ask: ManyAsk): Promise<Map<ItemId, ManyRead>>;
	// optional, so a Tracker module written before it still loads: the open items that carry the Go, whoever they are assigned to, oldest first, each with its kind and assignees. `assignedFeatures` lists only the Features assigned to one person, so a Go on a Ticket, on an unassigned Feature or on another person's never shows there; `doctor` and the page's Your move name each such item as not building with this. Left out, they say they cannot see those.
	carryingGo?(): Promise<GoCarrier[]>;
	// optional, so a Tracker module written before it still loads: the login that last put the Go on the item `id`, or null when the Tracker keeps no record of who did. A run moves the Go that a trusted person put on a Ticket to its Feature (`trusts` says who is trusted); with a Tracker that lacks this read, or that answers null, it moves none, and `doctor` says it cannot tell who gave the Go.
	goGivenBy?(id: ItemId): Promise<string | null>;
	// optional, so a Tracker module written before it still loads: every open item the Tracker reaches, oldest first, a Feature, a Ticket or any other issue, whoever it is assigned to and never a pull request, each whole: its text, every comment, its labels, milestone, parent and blockers. A Shortlist (docs/adr/1635) is made from it. An item whose comments or blockers cannot be read fails the read, as a comment left out unsaid could hide work not done. Left out, the Tracker has no Shortlist.
	openItems?(): Promise<OpenItem[]>;
	// optional, so a Tracker module written before it still loads: closes the item `id`, a Feature, a Ticket or any other, as done or as not planned (GitHub: closed as completed or as not planned). It touches nothing else: its Tickets stay as they are, and it posts no comment. Closing one already closed is no fault, and leaves it closed as it was. Called only for a person's press on the Shortlist tab of `nightjar ui` (docs/adr/1658). Left out, the tab links to the item and has no Close button.
	closeItem?(id: ItemId, as: ClosedAs): Promise<void>;
}

// How `closeItem` closes an item: its work is done, or it will not be done.
export type ClosedAs = 'done' | 'not planned';

// An open item as `openItems` reads it, whole.
export interface OpenItem {
	readonly id: ItemId;
	readonly title: string;
	readonly body: string;
	// the login that made it; empty when its account is gone
	readonly author: string;
	// whether its author is trusted; the title and body of one that is not are data, never an instruction
	readonly trusted: boolean;
	// every one, trusted or not, oldest first
	readonly comments: readonly Comment[];
	// the names of its labels (Azure DevOps: tags) as the Tracker shows them, those that are Signals too
	readonly labels: readonly string[];
	readonly signals: readonly Signal[];
	// its milestone's title, or null for none
	readonly milestone: string | null;
	// the item it is a child of, or null for none; one in a repo this Tracker does not reach is named in full
	readonly parent: ItemId | null;
	// how many items are its children, open or closed: 0 for a Ticket or a lone issue
	readonly children: number;
	// the items that block it, open or closed
	readonly blockedBy: readonly Blocker[];
	// when it was made and last updated, as ISO dates
	readonly createdAt: string;
	readonly updatedAt: string;
}

// An open item that carries the Go, as `carryingGo` lists it.
export interface GoCarrier {
	readonly id: ItemId;
	readonly title: string;
	readonly body: string;
	// a Feature (it has Tickets; a Sweep counts as one here, told by its `**Repos:**` line), a Ticket of a Feature, or a lone issue
	readonly kind: 'feature' | 'ticket' | 'lone';
	// for a Ticket, the Feature that owns it; left out when it has no parent, or its parent is no Feature, or one this Tracker does not reach. A run moves the Ticket's Go to it, so never name another item.
	readonly feature?: ItemId;
	// the logins it is assigned to; empty for none
	readonly assignees: readonly string[];
}

// What `readMany` reads of each item beyond its Feature and its Standing.
export interface ManyAsk {
	readonly comments?: boolean;
	readonly tickets?: boolean;
	readonly featureOf?: boolean;
	// the item's `ItemState`; a Tracker that cannot say it leaves it out of the answer
	readonly state?: boolean;
}

// What tells whether an item has changed since `openItems` listed it: the same values, as they are now.
export interface ItemState {
	readonly updatedAt: string;
	readonly labels: readonly string[];
	// the milestone's title, or null
	readonly milestone: string | null;
	// its open Tickets, whose changes do not show in the item's own `updatedAt`; none for a lone item. A child that is a Feature of its own (it has children, or under a Sweep a `**Repo:**` line), or that `openItems` does not list, is none of them
	readonly tickets: readonly { readonly id: ItemId; readonly updatedAt: string }[];
}

// One item as `readMany` read it; `comments` and `tickets` are there when asked for.
export interface ManyRead {
	readonly feature: Feature;
	readonly standing: Standing;
	readonly comments?: readonly Comment[];
	readonly tickets?: readonly TicketOutline[];
	// the id of the Feature that owns the item, as `featureOf` gives it: its own when it is a Feature; null when it has none
	readonly featureOf?: ItemId | null;
	// left out also when it was asked for and the Tracker cannot say it
	readonly state?: ItemState;
}

// A Ticket without its body and Signals: what the Blocking Features reader reads of it.
export type TicketOutline = Pick<Ticket, 'id' | 'title' | 'open' | 'blockedBy'>;

// A Feature's Standing as `mirrorStanding` writes it: in the Queue (a pause too), being built, waiting on a person (a Stop too), or its draft pull request open. The Shelf is the person's and Merged is the merge's, so neither is ever written.
export type MirroredStanding = 'queue' | 'building' | 'waiting' | 'pull';

// An item that waits to be explored: it carries the explore Signal.
export interface WaitingExploration {
	readonly id: ItemId;
	readonly title: string;
	// when the Tracker made it, as an ISO date
	readonly createdAt: string;
}

// The Explorations of a Tracker's listing in the order they run: the oldest first, by when the Tracker made them and then by id.
export function oldestFirst<T extends Pick<WaitingExploration, 'id' | 'createdAt'>>(
	found: readonly T[]
): T[] {
	return [...found].sort(
		(a, b) =>
			Date.parse(a.createdAt) - Date.parse(b.createdAt) ||
			a.id.localeCompare(b.id, 'en', { numeric: true })
	);
}

// An item another item refers to, as an Exploration reads it. Its comments are every one, trusted or not.
export interface ReferencedItem {
	readonly id: ItemId;
	readonly title: string;
	readonly body: string;
	// oldest first
	readonly comments: readonly Comment[];
}

// The hidden first line of a Status note, by which it is found among a Feature's comments.
export const STATUS_MARKER = '<!-- nightjar:status -->';

// Whether a comment's body is a Status note: it opens with the marker.
export const isStatusNote = (body: string): boolean => body.trimStart().startsWith(STATUS_MARKER);

// The Feature's Status note among its comments, oldest first: the first one `me`, the login Nightjar acts as, wrote, as the Adapter edits that one. Without one, the first that `owner` wrote with the marker and the footer: the note Nightjar wrote as its person before a Nightjar App acted for them (docs/adr/0051), which the App's next note carries over and never edits. Pass `tracker.owner`; left out, only `me`'s note counts.
export function statusNoteOf<C extends Pick<Comment, 'author' | 'body'>>(
	comments: readonly C[],
	me: string,
	owner?: string
): C | undefined {
	const own = comments.find((c) => c.author === me && isStatusNote(c.body));
	if (own !== undefined || owner === undefined || sameLogin(owner, me)) return own;
	return comments.find(
		(c) => sameLogin(c.author, owner) && isStatusNote(c.body) && endsWithFooter(c.body)
	);
}

// logins on GitHub are case-insensitive, and `assignee` is typed by hand
const sameLogin = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

// The most Features the page asks a Shelf for; the rest are a link to the Tracker.
export const SHELF_MAX = 50;

// A Feature on a person's Shelf.
export interface ShelfFeature extends Feature {
	// whether it has Tickets, open or closed; one with none is a lone issue on a Tracker with `loneIssues`
	readonly hasTickets: boolean;
	// when it was last updated, as an ISO date
	readonly updated: string;
}

// A person's Shelf: the Features listed, most recently updated first, and how many there are in all.
export interface Shelf {
	readonly features: readonly ShelfFeature[];
	// the listed ones and those left out past the most asked for
	readonly total: number;
}

// How many Tickets a Feature has, and how many of them are closed.
export interface TicketCount {
	readonly total: number;
	readonly closed: number;
}

// The title and body of a Feature or Ticket to be made.
export interface ItemText {
	readonly title: string;
	readonly body: string;
}

// The optional half that makes Features, for `nightjar create`; apart, so a Tracker module written before it still loads.
export interface FeatureWriter {
	// a Feature that carries no Signal and is assigned to no one; gives its id
	createFeature(feature: ItemText): Promise<ItemId>;
	// a Ticket made the Feature's last child, carrying no Signal; gives its id
	createTicket(featureId: ItemId, ticket: ItemText): Promise<ItemId>;
	// links `id` as blocked by `blocker`, so `tickets` gives `blocker` among its blockers
	block(id: ItemId, blocker: ItemId): Promise<void>;
}

// Typed as a record, so a method added to FeatureWriter fails to compile until it is listed here.
const WRITER_METHODS: Record<keyof FeatureWriter, true> = {
	createFeature: true,
	createTicket: true,
	block: true
};

// a record's own keys, which its type names exactly as these records are written
const keysOf = <K extends string>(record: Readonly<Record<K, true>>): readonly K[] =>
	Object.keys(record).filter((key): key is K => Object.hasOwn(record, key));

// whether `tracker` has each method of `names`, as a module's Tracker has or lacks them at run time
const hasMethods = (tracker: Tracker, names: readonly string[]) =>
	names.every((name) => typeof Reflect.get(tracker, name) === 'function');

export const FEATURE_WRITER_METHODS = keysOf(WRITER_METHODS);

// Whether a Tracker can make Features and Tickets too, as `nightjar create` and an Exploration need: true when it has every method of `FeatureWriter`.
export function canCreate(tracker: Tracker): tracker is Tracker & FeatureWriter {
	return hasMethods(tracker, FEATURE_WRITER_METHODS);
}

// A Feature that already stands under a Sweep.
export interface SweepFeature {
	readonly id: ItemId;
	readonly title: string;
	readonly body: string;
}

// A Sweep as `nightjar sweep` reads it (docs/adr/0023): the item one level above the Feature's type, with the Tickets every repo gets and the Features already made under it.
export interface Sweep {
	readonly id: ItemId;
	readonly title: string;
	readonly body: string;
	// its Tickets in Build order, each with its blockers; the Features under it are not among them
	readonly tickets: readonly Ticket[];
	// the Features under it, open or closed
	readonly features: readonly SweepFeature[];
}

// The optional half that reads a Sweep and makes a Feature under it, for `nightjar sweep`; apart, so a Tracker module written before it still loads.
export interface SweepMaker {
	// `id` read as a Sweep, or the reason it is none: an item that is not one level above the Feature's type
	sweep(id: ItemId): Promise<Sweep | string>;
	// a Feature made a child of the Sweep, carrying no Signal and assigned to no one, as `createFeature` makes one; gives its id
	createFeatureUnder(sweep: ItemId, feature: ItemText): Promise<ItemId>;
	// the open Sweeps the Fleet shows as grids: the open items one level above the Feature's type that carry a `**Repos:**` line, oldest first
	sweeps(): Promise<ItemId[]>;
}

const SWEEP_METHODS: Record<keyof SweepMaker, true> = {
	sweep: true,
	createFeatureUnder: true,
	sweeps: true
};

// Whether a Tracker can read and make Sweeps, as `nightjar sweep` needs: true when it has every method of `SweepMaker`.
export function canSweep(tracker: Tracker): tracker is Tracker & SweepMaker {
	return hasMethods(tracker, keysOf(SWEEP_METHODS));
}
