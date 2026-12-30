// `nightjar ui`'s own read of the Tracker (docs/adr/0009): the Queue, Waiting on you and the Shelf, read-only, so all are known while Nightjar is off; and one Feature for its detail panel.
import { makeAdapters, personOf, reachOf, type Seams } from './adapters.js';
import { blockerWaits, blockingFeatures } from './blocking-features.js';
import type { BlockedTicket } from './blocking-words.js';
import { featureOfBody } from './build.js';
import type { Remote } from './case-file-remote.js';
import { handBackWhy } from './claim.js';
import { nightjarPulls, type CodeHost, type OpenPull } from './code-host.js';
import { loadConfig } from './config.js';
import { checkTickets, type TicketChecks } from './feature-faults.js';
import type { Env } from './git.js';
import { notBuildingOf, notTheirs, skipsOf, type NotBuildingList } from './not-building.js';
import { buildOrder, NEEDS_A_PERSON, NEEDS_INFO } from './plan.js';
import { inProject, repoOf, repoOfItem, sameRepo, type RepoReach } from './repo-line.js';
import { why } from './say.js';
import { readStatusNote, waitingOfNote, type NoteState } from './status-note.js';
import type { FeaturePull, HandBack, Queued, TicketCounts, WaitingItem } from './status-shape.js';
import type { TrackerView } from './stranded.js';
import {
	SHELF_MAX,
	statusNoteOf,
	type Comment,
	type Feature,
	type FeatureWriter,
	type ItemId,
	type ItemState,
	type ManyAsk,
	type Shelf,
	type Standing,
	type SweepMaker,
	type Ticket,
	type TicketOutline,
	type Tracker,
	type WaitingFeature
} from './tracker.js';
import { idMark } from './view-text.js';
import { TICKET_TRAILER, trailersOf } from './worktree.js';

// how often the page reads the Tracker again; a change under .factory/ never reads it
export const TRACKER_EVERY_MS = 60_000;

// how long the page's Code host has one list of the open pull requests serve its calls, so one poll, a minute from the next, lists them once (Seams.listShareMs)
export const LIST_SHARE_MS = 10_000;

// The Tracker as the page holds it: reads only, so the page can give no Signal, assign no one and write no comment (docs/adr/0003).
// `comments` and `me` are read to find a Waiting on you Feature's Status note; a Tracker without either leaves the note unread. `standing` and `feature` are read for a Feature a run took and left, to tell whether the Tracker still shows it as taken (`taken`); a Tracker without either shows none. `readMany`, where the Tracker has it, reads them for many Features in a few calls (`itemReads`).
type Lists = Pick<Tracker, 'assignedFeatures' | 'waitingOn' | 'ticketCounts' | 'shelf'>;
export type ReadingTracker = Lists &
	Partial<
		Pick<
			Tracker,
			| 'comments'
			| 'me'
			| 'owner'
			| 'standing'
			| 'feature'
			| 'readMany'
			| 'carryingGo'
			| 'goGivenBy'
			| 'trusts'
		>
	>;

// The reads the Feature detail panel makes of one Feature, when it opens.
export type FeatureReader = Pick<Tracker, 'feature' | 'tickets' | 'reference'>;

// The one write the page makes of the Tracker (docs/adr/0021): a Signal put on or taken off a Feature, in the name of the person signed in, when they press Retry or Hand back on the Fleet. It assigns no one, comments nothing and moves no Tracker state (docs/adr/0002).
export type SignalWriter = Pick<Tracker, 'addSignal' | 'removeSignal'>;

// The Code host as the page holds it, read-only: Nightjar's open pull requests, read to count the Tickets their branches built and to stand a Feature in Pull request; which of them are drafts, how their Pull checks stand, and whether they conflict; whether a pull request merged, for Merged and the Measures; and the picks on the Home repo's Reviews, which free the Go (docs/adr/0066).
export type PullReader = Pick<
	CodeHost,
	'openPulls' | 'pullState' | 'nightjarDrafts' | 'conflicts' | 'branchPrefixes' | 'questions'
>;

// The Code host of a repo a Sweep's Feature builds in, read-only: what the Sweep grid shows of its pull request (docs/adr/0023), and whether one marked ready conflicts, which the Fleet reads of it.
export type SweepCodeHost = Pick<
	CodeHost,
	'openPulls' | 'pullState' | 'nightjarDrafts' | 'conflicts' | 'releaseState' | 'branchPrefixes'
>;

// What the Fleet's Sweep grids read, through the Tracker and a Code host for each repo (docs/adr/0023).
export interface SweepAccess {
	// reads the Sweeps and the Features under them; it never makes one
	readonly tracker: Pick<SweepMaker, 'sweeps' | 'sweep'>;
	// the Code host of a repo as a Feature's `**Repo:**` line names it; undefined for a repo the page reaches none of
	readonly codeHostOf: (repo: string) => SweepCodeHost | undefined;
	// the Home repo, as its Code host names it
	readonly home: string;
}

// The Code host the page reads, its open list shared: the Tracker read and the look at the Code host's pull requests (src/ui-pulls.ts) begin together every minute, and a call for the list within `withinMs` of one that is in flight or has just answered gets that answer, so the Code host is listed once a minute, as the Tracker is read. A failed list is not kept.
export function shareOpenPulls(
	codeHost: CodeHost,
	withinMs = 20_000,
	now: () => number = () => Date.now()
): PullReader {
	const list = codeHost.openPulls?.bind(codeHost);
	const drafts = codeHost.nightjarDrafts?.bind(codeHost);
	const conflicts = codeHost.conflicts?.bind(codeHost);
	const state = codeHost.pullState?.bind(codeHost);
	let last: { at: number; prefix: string; answer: Promise<OpenPull[]> } | null = null;
	const shared = (prefix: string): Promise<OpenPull[]> => {
		const at = now();
		if (last !== null && last.prefix === prefix && at - last.at < withinMs) return last.answer;
		const answer: Promise<OpenPull[]> = list === undefined ? Promise.resolve([]) : list(prefix);
		last = { at, prefix, answer };
		answer.catch(() => {
			if (last?.answer === answer) last = null;
		});
		return answer;
	};
	return {
		...(list === undefined ? {} : { openPulls: shared }),
		...(drafts === undefined ? {} : { nightjarDrafts: drafts }),
		...(conflicts === undefined ? {} : { conflicts }),
		...(state === undefined ? {} : { pullState: state })
	};
}

export interface PageTracker<T = ReadingTracker> {
	readonly tracker: T;
	// whose Features the page shows: config.json's assignee, else the person signed in to the Tracker, as a run builds for
	readonly person: string;
	// left out, or without openPulls, a Feature's built count is the Tracker's closed Tickets alone
	readonly codeHost?: PullReader;
	// what Retry and Hand back put a Signal on with; left out, the page offers neither
	readonly writer?: SignalWriter;
	// what the Survey tab's Make this the Feature makes a Feature and its Tickets with, or why the Tracker cannot make one; left out, the tab draws no button
	readonly maker?: (Tracker & FeatureWriter) | string;
	// what the Fleet's Sweep grids read; left out, the page has no grid
	readonly sweeps?: SweepAccess;
	// the Code host of another repo the person's run builds in, by its name, for its Features' Pull request and Merged Standings on the Fleet; left out, or undefined for a repo, the page knows those pull requests only from the repo's Logbook
	readonly codeHostOf?: (repo: string) => PullReader | undefined;
	// the Tracker and the Code host whole, which a Feature's Case file reads (src/case-file.ts) through calls the narrower views above leave out; it only reads. Left out, the Case file says the page holds neither.
	readonly hosts?: { readonly tracker: Tracker; readonly codeHost: CodeHost };
	// the names of the Workflows factory.json defines, which the Ticket contract check holds a Feature's Workflow line against. With `hosts`, the read checks each Feature of the Queue as a run's claim does, for Not building; without either, none is checked.
	readonly workflows?: readonly string[];
	// the repos a run in this checkout builds in, by which it skips a Feature for its `**Repo:**` line; left out where the Code host names no repo, and then none is skipped
	readonly reach?: RepoReach;
}

// What one read of the Tracker gave.
export interface Upcoming {
	// the Features with the Go, oldest first
	readonly queue: readonly Queued[];
	// the Features that carry needs info or needs a person
	readonly waiting: readonly WaitingItem[];
	// true when the Tracker has no waitingOn, so `waiting` is empty
	readonly trackerCannotList: boolean;
	// the person's Shelf, at most SHELF_MAX Features, newest update first; null when the Tracker has no `shelf`
	readonly shelf: Shelf | null;
	// whose Features these are; the link to the rest of the Shelf on the Tracker names them
	readonly person: string;
	// when it was read, as an ISO date
	readonly at: string;
	// what the Tracker shows of each Feature a run took on this machine and left unended that is on neither the Queue nor Waiting on you, and is the person's and no Ticket's: its Signals, and what its Status note says. One the Tracker could not say is left out. Absent when there is none, and in a hand-made read.
	readonly taken?: ReadonlyMap<ItemId, Taken>;
	// the Blocking Features each Feature of the Queue, Waiting on you, the Shelf and the open pull requests waits on, by its id and each once, as the Blocking Features reader (src/blocking-features.ts) found them; a Feature that waits on none, or whose Tickets could not be read, is left out. Absent when there is none, when the page holds no Tracker and Code host whole, and in a hand-made read.
	readonly blocking?: ReadonlyMap<ItemId, readonly ItemId[]>;
	// whether the Tracker shows each Feature the read asked about as closed (as completed or as not planned): true closed, false open. A Feature the Tracker could not say is left out, so the page can tell "open" from "cannot tell". Absent when none was asked about, and in a hand-made read.
	readonly closed?: ReadonlyMap<ItemId, boolean>;
	// the open items that carry the Go and that a run will not build, as `nightjar doctor` lists them under Not building (src/not-building.ts), which Today's Your move shows; or why they could not be read. Absent when the Tracker listed them and there are none, and in a hand-made read.
	readonly notBuilding?: NotBuildingRead;
	// each issue the newest Shortlist names, as the Tracker shows it now, which the Shortlist tab marks its rows by; one the Tracker could not read is left out. Absent when none was asked about.
	readonly shortlisted?: ReadonlyMap<ItemId, ShortlistedItem>;
}

// The issues of the newest Shortlist, which a read of the lists reads again.
export interface ShortlistAsk {
	// the ranked ones, each also checked as a run's claim would
	readonly next: readonly ItemId[];
	// the ones it proposes to close, and the Features of the finished pull requests
	readonly others: readonly ItemId[];
}

// An issue the newest Shortlist names, as the Tracker shows it now.
export interface ShortlistedItem {
	readonly closed: boolean;
	readonly signals: Standing['signals'];
	// left out where the Tracker does not say when an item last changed
	readonly state?: ItemState;
	// what a ranked issue lacks for a run to build it, each a clause that follows the issue's name; empty when a run would build it once it has the Go. Left out for an issue that is not ranked, is closed or has the Go, and where the page could not check.
	readonly lacks?: readonly string[];
}

// The Not building list as the page has it, or `unread`, why the read of it failed, so the page never shows a list it could not read as an empty one.
export type NotBuildingRead = NotBuildingList | { readonly unread: string };

// A Feature as the Tracker shows it to the page, when a run took it and left it: its title with the Signals and the Status note `strandedOf` judges.
export interface Taken extends TrackerView {
	readonly title: string;
}

// Why the last read failed, and when.
export interface ReadFault {
	readonly at: string;
	readonly why: string;
}

// What the page knows of the Tracker: the last lists read, kept when a later read fails.
export interface TrackerLists {
	// null until a read has gone well
	readonly last: Upcoming | null;
	// null when the last read went well
	readonly fault: ReadFault | null;
}

// The repo a Feature builds in: its `**Repo:**` line's, else the repo it lives in, where the Tracker reads many (docs/adr/0026); nothing for one that names neither, which builds in the Home repo.
export function repoNamed(f: Feature): { readonly repo?: string } {
	const named = repoOf(f.body);
	const repo = named !== null && 'repo' in named ? named.repo : repoOfItem(f.id);
	return repo === null ? {} : { repo };
}

// A Feature that waits on the person, in the words the run writes to status.json.
const waitingItem = (f: WaitingFeature): WaitingItem => ({
	kind: 'feature',
	id: f.id,
	title: f.title,
	why: f.signal === 'needsInfo' ? NEEDS_INFO : NEEDS_A_PERSON,
	...repoNamed(f)
});

const samePerson = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

// The reads of one item a read of the lists makes; one the Tracker cannot make is left out.
interface ItemReads {
	readonly standing?: (id: ItemId) => Promise<Standing>;
	readonly feature?: (id: ItemId) => Promise<Feature>;
	readonly comments?: (id: ItemId) => Promise<readonly Comment[]>;
	readonly tickets?: (id: ItemId) => Promise<readonly TicketOutline[]>;
	// the id of the Feature that owns the item, as `featureOf` gives it
	readonly featureOf?: (id: ItemId) => Promise<ItemId | null>;
	// undefined where the Tracker cannot say it
	readonly state?: (id: ItemId) => Promise<ItemState | undefined>;
}

// The reads of each of `ids`: through one `readMany` of them all where the Tracker has it, so a poll's calls do not grow with its Features, else one read of each. An item `readMany` left out, or a `readMany` that failed, fails that item's reads, as a read of it alone that failed would; it is not read again alone, so a Tracker that fails is asked no more until the next poll.
function itemReads(
	tracker: Partial<
		Pick<Tracker, 'standing' | 'feature' | 'comments' | 'tickets' | 'featureOf' | 'readMany'>
	>,
	ids: readonly ItemId[],
	ask: ManyAsk
): ItemReads {
	const { readMany } = tracker;
	if (readMany === undefined) {
		return {
			...(tracker.standing === undefined ? {} : { standing: tracker.standing.bind(tracker) }),
			...(tracker.feature === undefined ? {} : { feature: tracker.feature.bind(tracker) }),
			...(tracker.comments === undefined ? {} : { comments: tracker.comments.bind(tracker) }),
			...(tracker.tickets === undefined ? {} : { tickets: tracker.tickets.bind(tracker) }),
			...(tracker.featureOf === undefined
				? {}
				: {
						featureOf: async (id: ItemId) => (await tracker.featureOf?.(id))?.id ?? null
					})
		};
	}
	const many =
		ids.length === 0
			? Promise.resolve(new Map<ItemId, never>())
			: readMany.call(tracker, ids, ask).catch(() => new Map<ItemId, never>());
	const of = async (id: ItemId) => {
		const read = (await many).get(id);
		if (read === undefined) throw new Error(`the Tracker could not read ${id}`);
		return read;
	};
	const whole = <T>(value: T | undefined, id: ItemId): T => {
		if (value === undefined) throw new Error(`the Tracker did not read ${id} whole`);
		return value;
	};
	return {
		standing: async (id) => (await of(id)).standing,
		feature: async (id) => (await of(id)).feature,
		...(ask.comments === true
			? { comments: async (id: ItemId) => whole((await of(id)).comments, id) }
			: {}),
		...(ask.tickets === true
			? { tickets: async (id: ItemId) => whole((await of(id)).tickets, id) }
			: {}),
		...(ask.featureOf === true
			? { featureOf: async (id: ItemId) => whole((await of(id)).featureOf, id) }
			: {}),
		...(ask.state === true ? { state: async (id: ItemId) => (await of(id)).state } : {})
	};
}

// What the Tracker shows of each Feature a run took on this machine and left unended (`candidates`), those the lists above do not hold: they carry the working Signal, or none, so the Queue and Waiting on you miss them, and a Shelf cut at SHELF_MAX may too. A Feature that is not the person's or is a Ticket of another is left out, as is one the Tracker could not read: like the counts, a nicety, which at worst leaves a Stranded Feature off the page until the next read.
async function takenOf(
	tracker: ReadingTracker,
	person: string,
	candidates: readonly ItemId[],
	now: () => Date
): Promise<Map<ItemId, Taken>> {
	const taken = new Map<ItemId, Taken>();
	const { me } = tracker;
	if (candidates.length === 0) return taken;
	const { standing, feature, comments } = itemReads(tracker, candidates, { comments: true });
	if (standing === undefined || feature === undefined) return taken;
	let who: string | null = null;
	try {
		who = me === undefined ? null : await me.call(tracker);
	} catch {
		who = null;
	}
	await Promise.all(
		candidates.map(async (id) => {
			try {
				const stands = await standing(id);
				// as a run judges it: a Ticket of another Feature, or someone else's, is no Stranded Feature of the person's
				if (stands.parent !== undefined) return;
				if (!stands.assignees.some((a) => samePerson(a, person))) return;
				const found = await feature(id);
				// working says the run took it; the note only tells a Feature with no Signal
				let note: NoteState | null = null;
				if (!stands.signals.includes('working') && comments !== undefined && who !== null) {
					const mine = statusNoteOf(await comments(id), who, tracker.owner);
					if (mine !== undefined)
						note = readStatusNote(mine.body, now().toISOString()).current?.state ?? null;
				}
				taken.set(id, { title: found.title, signals: stands.signals, note });
			} catch {
				// left out: the page cannot say it is Stranded
			}
		})
	);
	return taken;
}

// How many Features' Tracker standing the page reads at once to learn which are closed
const CLOSED_READS = 4;

// Whether the Tracker shows each of `ids` as closed, read a few at a time. Like the counts, a nicety: a Feature whose standing cannot be read is left out, as is every Feature when the Tracker has no `standing`.
async function closedOf(
	tracker: ReadingTracker,
	ids: readonly ItemId[]
): Promise<Map<ItemId, boolean>> {
	const found = new Map<ItemId, boolean>();
	if (ids.length === 0) return found;
	const { standing } = itemReads(tracker, ids, {});
	if (standing === undefined) return found;
	const read = await fewAtOnce(ids, CLOSED_READS, standing);
	for (const [id, stands] of read) found.set(id, stands.closed === true);
	return found;
}

// What an open issue without the Go lacks for a run of the person's to build it, by the checks a run makes: whose it is, whether it is a Ticket of a Feature, the repo it names, and its Tickets.
async function lacksOf(
	{ person, hosts, workflows, reach }: PageTracker,
	feature: Feature,
	stands: Standing
): Promise<readonly string[] | undefined> {
	if (stands.parent !== undefined)
		return [
			`is a Ticket of Feature ${idMark(stands.parent)}, and the Go goes on the whole Feature`
		];
	const whose = notTheirs(stands.assignees, person);
	const skipped = skipsOf({ reach: reach === undefined ? undefined : () => reach }, [feature]).get(
		feature.id
	);
	const known = [
		...(whose === null ? [] : [whose]),
		...(skipped === undefined ? [] : [`would be skipped: ${skipped}`])
	];
	if (hosts === undefined || workflows === undefined) return known.length > 0 ? known : undefined;
	try {
		const back = await handBackWhy({ ...hosts, workflows, reach }, feature);
		return back === null ? known : [...known, `would be handed back: ${back}`];
	} catch {
		return known.length > 0 ? known : undefined;
	}
}

// Each issue of the newest Shortlist as the Tracker shows it now. Like the counts, a nicety: one that cannot be read is left out, as is every one when the Tracker has no `standing`.
async function shortlistedOf(
	page: PageTracker,
	ask: ShortlistAsk
): Promise<Map<ItemId, ShortlistedItem>> {
	const ids = [...new Set([...ask.next, ...ask.others])];
	const ranked = new Set(ask.next);
	const { standing, feature, state } = itemReads(page.tracker, ids, { state: true });
	if (ids.length === 0 || standing === undefined) return new Map();
	return fewAtOnce(ids, CLOSED_READS, async (id): Promise<ShortlistedItem> => {
		const stands = await standing(id);
		const closed = stands.closed === true;
		const now = await state?.(id);
		const lacks =
			!ranked.has(id) || closed || stands.signals.includes('go') || feature === undefined
				? undefined
				: await lacksOf(page, await feature(id), stands);
		return {
			closed,
			signals: stands.signals,
			...(now === undefined ? {} : { state: now }),
			...(lacks === undefined ? {} : { lacks })
		};
	});
}

// The items that carry the Go and that a run will not build, as `doctor` lists them; null when there are none and the Tracker could list them all. A Go that a run moves to its Feature asks nothing of the person, so it is left out. A fault in the read is given as `unread`, and never leaves the other lists unread.
// Each Feature of the Queue has its Tickets read whole, one Feature after another: the claim's check needs their bodies and Signals, which `readMany` does not give. On GitHub a read that finds nothing changed costs no rate limit (src/github/conditional.ts).
async function notBuildingRead(
	{ tracker, person, hosts, workflows, reach }: PageTracker,
	listed: readonly Feature[]
): Promise<NotBuildingRead | null> {
	const handBack =
		hosts === undefined || workflows === undefined
			? undefined
			: (feature: Feature) => handBackWhy({ ...hosts, workflows, reach }, feature);
	try {
		const { items, cannotSee } = await notBuildingOf(
			{ tracker, person, handBack, reach: reach === undefined ? undefined : () => reach },
			listed
		);
		return items.length === 0 && !cannotSee ? null : { items, cannotSee };
	} catch (fault) {
		return { unread: why(fault) };
	}
}

// One read of the lists. Ticket counts are a nicety: a fault there leaves each count unknown, never the lists unread. `candidates` are the Features a run took on this machine and left unended, whose Tracker standing `taken` gives. `ended` are the Features whose latest Build here Failed, was Handed back or was Stopped, which the Fleet lists until the Tracker shows them closed (`closed`); one the lists below hold is open, so it is not asked about. `shortlist` are the issues of the newest Shortlist (`shortlisted`).
export async function readUpcoming(
	page: PageTracker,
	now: () => Date,
	candidates: readonly ItemId[] = [],
	ended: readonly ItemId[] = [],
	shortlist: ShortlistAsk = { next: [], others: [] }
): Promise<Upcoming> {
	const { tracker, person } = page;
	const [features, waitingOn, shelf, pulls] = await Promise.all([
		tracker.assignedFeatures(person),
		tracker.waitingOn?.(person),
		tracker.shelf?.(person, SHELF_MAX),
		pullsOf(page.codeHost)
	]);
	const found = (waitingOn ?? []).map(waitingItem);
	const notBuilding = await notBuildingRead(page, features);
	const notes = await notesOf(tracker, found);
	const waiting = found.map((w): WaitingItem => {
		const note = notes.get(w.id);
		return note === undefined ? w : { ...w, note };
	});
	const queue = features.map((f): Queued => ({ id: f.id, title: f.title, ...repoNamed(f) }));
	// the Queue and Waiting on you hold a Feature the Tracker shows with the Go or a hand-back, which no run left Stranded
	const listed = new Set([...queue, ...waiting].map((f) => f.id));
	// the Features a card marks "Waits on Feature #N" can stand on: the Shelf's with Tickets or alone, and those with an open pull request, which stand in Pull request
	const subjects = [
		...new Set([
			...listed,
			...(shelf?.features ?? []).filter((f) => f.hasTickets || f.lone === true).map((f) => f.id),
			...pulls.keys()
		])
	];
	// the Queue, Waiting on you and the Shelf list open Features alone, so a Feature on one is never asked about
	const openOnLists = new Set([...listed, ...(shelf?.features ?? []).map((f) => f.id)]);
	const [counts, taken, blocking, closed, shortlisted] = await Promise.all([
		countsOf(tracker, [...queue, ...waiting]),
		takenOf(
			tracker,
			person,
			candidates.filter((id) => !listed.has(id)),
			now
		),
		blockingOf(page.hosts, subjects),
		closedOf(
			tracker,
			[...new Set(ended)].filter((id) => !openOnLists.has(id))
		),
		shortlistedOf(page, shortlist)
	]);
	// left out when the Tracker cannot count, as the run writes it
	const withCount = <T extends { readonly id: ItemId }>(item: T): T =>
		counts === null ? item : { ...item, ticketCounts: counts.get(item.id) ?? null };
	const withPull = <T extends { readonly id: ItemId }>(item: T): T => {
		const pull = pulls.get(item.id);
		return pull === undefined ? item : { ...item, pull };
	};
	return {
		queue: queue.map(withCount).map(withPull),
		waiting: waiting.map(withCount).map(withPull),
		trackerCannotList: tracker.waitingOn === undefined,
		shelf: shelf ?? null,
		person,
		at: now().toISOString(),
		...(taken.size === 0 ? {} : { taken }),
		...(notBuilding === null ? {} : { notBuilding }),
		...(blocking.size === 0 ? {} : { blocking }),
		...(closed.size === 0 ? {} : { closed }),
		...(shortlisted.size === 0 ? {} : { shortlisted })
	};
}

// How many Features' Tickets, and blockers' Features, the page reads at once for the Blocking Features where the Tracker reads one item at a time, so a long Shelf is read at the Tracker's pace and not all at once (docs/adr/0009)
const BLOCKING_READS = 4;

// `read` of each of `ids`, `atOnce` at a time; one that fails is left out.
async function fewAtOnce<T>(
	ids: readonly ItemId[],
	atOnce: number,
	read: (id: ItemId) => Promise<T>
): Promise<Map<ItemId, T>> {
	const found = new Map<ItemId, T>();
	let next = 0;
	const worker = async () => {
		for (let id = ids[next++]; id !== undefined; id = ids[next++]) {
			try {
				found.set(id, await read(id));
			} catch {
				// left out: the page goes without it
			}
		}
	};
	await Promise.all(Array.from({ length: Math.min(atOnce, ids.length) }, worker));
	return found;
}

// The Blocking Features of each Feature in `ids` that has some: the Features of the blockers its open Tickets wait on outside it (`blockerWaits`, as the Blocking Features reader picks them), each blocker's Feature read once for the whole read of the lists. The page shows only which Features they are, so their Signals and pull requests are not read. Like the counts, a nicety: a Feature whose Tickets cannot be read, or a blocker whose Feature cannot, is left out, and a Tracker with no `featureOf`, or a page with no Tracker and Code host whole, gives none, as no Blocking Feature can then be told from the blocking Ticket.
async function blockingOf(
	hosts: PageTracker['hosts'],
	ids: readonly ItemId[]
): Promise<Map<ItemId, ItemId[]>> {
	const found = new Map<ItemId, ItemId[]>();
	if (hosts === undefined || hosts.tracker.featureOf === undefined || ids.length === 0)
		return found;
	const { tickets: ticketsOf } = itemReads(hosts.tracker, ids, { tickets: true });
	if (ticketsOf === undefined) return found;
	const waits = await fewAtOnce(ids, BLOCKING_READS, async (id) =>
		blockerWaits(await ticketsOf(id)).map((w) => w.blocker)
	);
	const blockers = [...new Set([...waits.values()].flat())];
	const { featureOf } = itemReads(hosts.tracker, blockers, { featureOf: true });
	if (featureOf === undefined) return found;
	const owners = await fewAtOnce(blockers, BLOCKING_READS, featureOf);
	for (const [id, waitsOn] of waits) {
		const features = new Set(waitsOn.flatMap((b) => owners.get(b) ?? []));
		features.delete(id);
		if (features.size > 0) found.set(id, [...features]);
	}
	return found;
}

// What each waiting Feature's Status note says (docs/adr/0012): a read of its comments, so the card is right after a restart or on another machine. Like the counts, a nicety: a Feature with no note in the Waiting on you state, or whose comments cannot be read, is left out.
async function notesOf(
	tracker: ReadingTracker,
	items: readonly WaitingItem[]
): Promise<Map<ItemId, HandBack>> {
	const notes = new Map<ItemId, HandBack>();
	const { me } = tracker;
	if (me === undefined || items.length === 0) return notes;
	let who: string;
	try {
		who = await me.call(tracker);
	} catch {
		return notes;
	}
	const { comments } = itemReads(
		tracker,
		items.map((i) => i.id),
		{ comments: true }
	);
	if (comments === undefined) return notes;
	await Promise.all(
		items.map(async (item) => {
			try {
				const note = statusNoteOf(await comments(item.id), who, tracker.owner);
				const waiting = note === undefined ? null : waitingOfNote(note.body, note.at);
				if (note !== undefined && waiting !== null) {
					notes.set(item.id, {
						feature: item.id,
						ticket: null,
						why: waiting.why,
						...(waiting.next.length === 0 ? {} : { next: waiting.next }),
						cause: waiting.cause,
						// when the hand-back was written: the note is one comment edited in place, whose own time is that of its first run
						at: readStatusNote(note.body, note.at).current?.at ?? note.at
					});
				}
			} catch {
				// the note is a nicety: the card falls back to status.json
			}
		})
	);
	return notes;
}

// The Ticket count of each Feature, null for one that could not be read; null in all when the Tracker cannot count.
async function countsOf(
	tracker: ReadingTracker,
	items: readonly { readonly id: ItemId }[]
): Promise<Map<ItemId, TicketCounts | null> | null> {
	if (tracker.ticketCounts === undefined) return null;
	const ids = [...new Set(items.map((i) => i.id))];
	try {
		return await tracker.ticketCounts(ids);
	} catch {
		return new Map();
	}
}

// The Tickets a pull request's branch built, from its commits' trailers, as a run reads them from the branch.
export function builtOn(pull: OpenPull): string[] {
	const ids = pull.commits.flatMap((c) => {
		const m = /^#(\S+)$/.exec(trailersOf(c.message).get(TICKET_TRAILER) ?? '');
		return m?.[1] === undefined ? [] : [m[1]];
	});
	return [...new Set(ids)];
}

// Each Feature's open pull request, by the Feature its body names. Like the counts, a nicety: none when the Code host cannot list them or the read fails.
async function pullsOf(codeHost: PullReader | undefined): Promise<Map<ItemId, FeaturePull>> {
	const found = new Map<ItemId, FeaturePull>();
	const list = codeHost?.openPulls?.bind(codeHost);
	if (list === undefined) return found;
	let pulls: OpenPull[];
	try {
		pulls = await nightjarPulls({ branchPrefixes: codeHost?.branchPrefixes, openPulls: list });
	} catch {
		return found;
	}
	for (const p of pulls) {
		const feature = featureOfBody(p.body);
		// the oldest one, should a Feature have two
		if (feature !== undefined && !found.has(feature))
			found.set(feature, { id: p.pull.id, url: p.pull.url, built: builtOn(p) });
	}
	return found;
}

// Opens the Tracker on the first call and again after a call that could not open it, so the lists and the Feature detail panel share one.
export function openOnce<P>(open: () => Promise<P>): () => Promise<P> {
	let opened: Promise<P> | null = null;
	return async () => {
		opened ??= open();
		try {
			return await opened;
		} catch (fault) {
			// gh signed out, or factory.json being edited: the next read tries again
			opened = null;
			throw fault;
		}
	};
}

// Reads the lists through `page`, which gives the Tracker; wrap it in `openOnce` so the lists and the detail panel share one. Each read is told the Features a run took on this machine and left unended, to say what the Tracker shows of them.
export function listsFrom(
	page: () => Promise<PageTracker>,
	now: () => Date = () => new Date()
): (
	candidates?: readonly ItemId[],
	ended?: readonly ItemId[],
	shortlist?: ShortlistAsk
) => Promise<Upcoming> {
	return async (candidates, ended, shortlist) =>
		readUpcoming(await page(), now, candidates, ended, shortlist);
}

// The Tracker and the Code host a Feature's Case file reads, through the Tracker `page` gives, the one the lists read; a page that holds neither says so as a read that failed. A fault that opens the Tracker passes on to the Case file, which says it could not read.
export function remoteFrom(
	page: () => Promise<Pick<PageTracker<unknown>, 'hosts'>>
): () => Promise<Remote> {
	return async () => {
		const { hosts } = await page();
		if (hosts === undefined) {
			return { kind: 'failed', reason: 'this page holds no Tracker or Code host' };
		}
		return { kind: 'hosts', ...hosts };
	};
}

// A Feature as its detail panel shows it.
export interface FeatureDetail {
	readonly feature: Feature;
	// open and closed, in Build order; a lone issue's one Ticket is itself
	readonly tickets: readonly Ticket[];
	// the Ticket contract check of its open Tickets, the one `nightjar doctor` runs
	readonly checks: TicketChecks;
	// what each open Ticket that waits on another Feature waits on, as the Blocking Features reader (src/blocking-features.ts) found it; empty when the page can read no Code host, as the check's wording then names only the blocker
	readonly blocking: readonly BlockedTicket[];
}

// What the Blocking Features reader needs of the page: the Tracker, whole as the page opens it, and the Code host.
export interface BlockingReach {
	readonly tracker: Pick<Tracker, 'featureOf' | 'standing'>;
	readonly codeHost: Pick<CodeHost, 'openPull' | 'mergedPulls' | 'branchPrefixes'>;
}

// One read of a Feature and its Tickets, put in Build order as src/plan.ts orders them, and checked against the Ticket contract.
// `workflows` are the names of the Workflows factory.json defines. With `reach`, a Ticket that waits on another Feature names that Blocking Feature, its pull request and where it stands, in the Ticket's line and in the check's fault; without, only the blocker, as before.
export async function readFeature(
	tracker: FeatureReader,
	id: ItemId,
	workflows: readonly string[],
	reach?: BlockingReach
): Promise<FeatureDetail> {
	const [feature, tickets] = await Promise.all([tracker.feature(id), tracker.tickets(id)]);
	const blocking =
		reach === undefined ? [] : await blockingFeatures(tickets, reach.tracker, reach.codeHost);
	const checks = checkTickets(
		feature,
		tickets,
		workflows,
		(i) => tracker.reference(i).text,
		blocking
	);
	return { feature, tickets: buildOrder(tickets), checks, blocking };
}

// A page's Tracker with the Workflows factory.json names, which the Ticket contract check holds a Feature's Workflow line against.
export interface DetailTracker extends PageTracker<FeatureReader> {
	readonly workflows: readonly string[];
}

// Reads one Feature for its detail panel, when the panel opens, through the Tracker `page` gives, the one the lists read.
export function detailFrom(
	page: () => Promise<DetailTracker>
): (id: ItemId) => Promise<FeatureDetail> {
	return async (id) => {
		const { tracker, workflows, hosts } = await page();
		return readFeature(tracker, id, workflows, hosts);
	};
}

// The Tracker factory.json names, built as a run builds it, and the person a run would build for.
export async function openPageTracker(
	root: string,
	env: Env,
	seams: Seams
): Promise<PageTracker<ReadingTracker & FeatureReader> & DetailTracker> {
	const config = loadConfig(root);
	// the page's poll lists the open pull requests once
	const adapters = await makeAdapters(config, root, env, { listShareMs: LIST_SHARE_MS, ...seams });
	const { tracker, codeHost, sweeper, repoName, sibling, writer: maker } = adapters;
	// with a Nightjar App and no assignee, a ConfigError the page says, as the run and doctor refuse: the App's bot is no person to show Features for
	const person = await personOf(adapters, env);
	const shared = shareOpenPulls(codeHost);
	// the Home repo's open list is the one the Board reads, shared; its release state is its own
	const own: SweepCodeHost = {
		...shared,
		...(codeHost.releaseState === undefined
			? {}
			: { releaseState: codeHost.releaseState.bind(codeHost) })
	};
	// each repo's Code host, made once and shared by the Sweep grids and the Fleet's pull requests; none where the Code host names no Home repo to match a repo against
	const codeHostOf = repoName === null ? undefined : sweepCodeHosts(repoName, own, sibling);
	const reach = reachOf(adapters);
	return {
		tracker,
		// the Home repo's alone reads the picks, as it alone has its factory.json's trusted list read (`sweepCodeHosts`)
		codeHost: {
			...shared,
			...(codeHost.questions === undefined ? {} : { questions: codeHost.questions.bind(codeHost) })
		},
		hosts: { tracker, codeHost },
		writer: tracker,
		maker,
		person,
		workflows: Object.keys(config.workflows ?? {}),
		...(reach === null ? {} : { reach }),
		...(codeHostOf === undefined ? {} : { codeHostOf }),
		// a Sweep is read only where the Tracker reads Sweeps and the Code host names the Home repo, so a repo can be matched against it
		...(typeof sweeper === 'string' || repoName === null || codeHostOf === undefined
			? {}
			: {
					sweeps: {
						tracker: sweeper,
						home: repoName,
						codeHostOf
					}
				})
	};
}

// The Code host of each repo a Sweep's Features or the Fleet's rows name: the Home repo's own, or another repo of its project through `sibling`, its open list shared as the Home repo's is; none for a repo outside the project or where the Code host reaches no other repo. Each is made once.
function sweepCodeHosts(
	home: string,
	own: SweepCodeHost,
	sibling: ((repo: string) => { readonly codeHost: () => CodeHost }) | undefined
): (repo: string) => SweepCodeHost | undefined {
	const made = new Map<string, SweepCodeHost | undefined>();
	return (repo) => {
		if (sameRepo(repo, home)) return own;
		const full = sibling === undefined ? null : inProject(repo, home);
		if (full === null || sibling === undefined) return undefined;
		const key = full.toLowerCase();
		if (!made.has(key)) {
			// its open list and release state only, which no trusted check bears on, so its factory.json is not read
			const codeHost = sibling(full.split('/').at(-1) ?? full).codeHost();
			made.set(key, {
				...shareOpenPulls(codeHost),
				...(codeHost.releaseState === undefined
					? {}
					: { releaseState: codeHost.releaseState.bind(codeHost) })
			});
		}
		return made.get(key);
	};
}

export interface WatchOptions {
	// reads the lists; `candidates` are the Features a run took here and left unended, from `strayed`; `ended` the Features whose latest Build here Failed, was Handed back or was Stopped, from `endedHere`; `shortlist` the issues of the newest Shortlist
	readonly read: (
		candidates: readonly ItemId[],
		ended: readonly ItemId[],
		shortlist?: ShortlistAsk
	) => Promise<Upcoming>;
	// the Features a run took on this machine and left unended, asked at each read; none when left out
	readonly strayed?: () => readonly ItemId[];
	// the Features whose latest Build here Failed, was Handed back or was Stopped, asked at each read so the Tracker says which are closed; none when left out
	readonly endedHere?: () => readonly ItemId[];
	// the issues the newest Shortlist names, asked at each read; undefined where there is no Shortlist
	readonly shortlist?: () => ShortlistAsk | undefined;
	// told after each read, whether it went well or not
	readonly changed: () => void;
	// calls `tick` every `ms` and gives back how to stop; setInterval unless a spec passes its own
	readonly every?: (ms: number, tick: () => void) => () => void;
	readonly now?: () => Date;
}

export interface TrackerWatch {
	// what the page knows of the Tracker now
	readonly lists: () => TrackerLists;
	// the read in flight, done at once when there is none
	readonly reading: () => Promise<void>;
	// reads again now rather than at the next minute (after a read in flight), so the page shows a Signal the person has just put on
	readonly refresh: () => void;
	readonly stop: () => void;
}

const everyMs = (ms: number, tick: () => void) => {
	const timer = setInterval(tick, ms);
	return () => clearInterval(timer);
};

// Reads the lists at once and every TRACKER_EVERY_MS, one read at a time; a failed read keeps the last lists and says why.
export function watchTracker(o: WatchOptions): TrackerWatch {
	const now = o.now ?? (() => new Date());
	let lists: TrackerLists = { last: null, fault: null };
	let inFlight: Promise<void> | null = null;
	let stopped = false;
	const tick = () => {
		if (inFlight !== null || stopped) return;
		inFlight = Promise.resolve()
			.then(() => o.read(o.strayed?.() ?? [], o.endedHere?.() ?? [], o.shortlist?.()))
			.then(
				(last) => {
					lists = { last, fault: null };
				},
				(fault: unknown) => {
					lists = { last: lists.last, fault: { at: now().toISOString(), why: why(fault) } };
				}
			)
			.then(() => {
				inFlight = null;
				if (!stopped) o.changed();
			});
	};
	tick();
	const stopTicks = (o.every ?? everyMs)(TRACKER_EVERY_MS, tick);
	return {
		lists: () => lists,
		reading: () => inFlight ?? Promise.resolve(),
		refresh: () => {
			if (inFlight === null) tick();
			else void inFlight.then(tick);
		},
		stop: () => {
			stopped = true;
			stopTicks();
		}
	};
}
