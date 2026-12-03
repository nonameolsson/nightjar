// `nightjar ui`'s own read of the Tracker (docs/adr/0009): the Queue, Waiting on you and the Shelf, read-only, so all are known while Nightjar is off; and one Feature for its detail panel.
import { makeAdapters, type Seams } from './adapters.js';
import { featureOfBody } from './build.js';
import type { CodeHost, OpenPull } from './code-host.js';
import { loadConfig } from './config.js';
import { checkTickets, type TicketChecks } from './feature-faults.js';
import type { Env } from './git.js';
import { loadPersonConfig } from './person-config.js';
import { buildOrder, NEEDS_A_PERSON, NEEDS_INFO } from './plan.js';
import { inProject, repoOf, sameRepo } from './repo-line.js';
import { why } from './say.js';
import { waitingOfNote } from './status-note.js';
import type { FeaturePull, HandBack, Queued, TicketCounts, WaitingItem } from './status-shape.js';
import {
	SHELF_MAX,
	statusNoteOf,
	type Feature,
	type ItemId,
	type Shelf,
	type SweepMaker,
	type Ticket,
	type Tracker,
	type WaitingFeature
} from './tracker.js';
import { BRANCH_PREFIX, TICKET_TRAILER, trailersOf } from './worktree.js';

// how often the page reads the Tracker again; a change under .factory/ never reads it
export const TRACKER_EVERY_MS = 60_000;

// The Tracker as the page holds it: reads only, so the page can give no Signal, assign no one and write no comment (docs/adr/0003).
// `comments` and `me` are read to find a Waiting on you Feature's Status note; a Tracker without either leaves the note unread.
type Lists = Pick<Tracker, 'assignedFeatures' | 'waitingOn' | 'ticketCounts' | 'shelf'>;
export type ReadingTracker = Lists & Partial<Pick<Tracker, 'comments' | 'me'>>;

// The reads the Feature detail panel makes of one Feature, when it opens.
export type FeatureReader = Pick<Tracker, 'feature' | 'tickets' | 'reference'>;

// The one write the page makes of the Tracker (docs/adr/0017): a Signal put on or taken off a Feature, in the name of the person signed in, when they press Retry or Hand back on the Fleet. It assigns no one, comments nothing and moves no Tracker state (docs/adr/0002).
export type SignalWriter = Pick<Tracker, 'addSignal' | 'removeSignal'>;

// The Code host as the page holds it, read-only: Nightjar's open pull requests, read to count the Tickets their branches built and to stand a Feature in Pull request; which of them are drafts, and how their Pull checks stand; and whether a pull request merged, for Merged and the Measures.
export type PullReader = Pick<CodeHost, 'openPulls' | 'pullState' | 'nightjarDrafts'>;

// The Code host of a repo a Sweep's Feature builds in, read-only: what the Sweep grid shows of its pull request (docs/adr/0019).
export type SweepCodeHost = Pick<
	CodeHost,
	'openPulls' | 'pullState' | 'nightjarDrafts' | 'releaseState'
>;

// What the Fleet's Sweep grids read, through the Tracker and a Code host for each repo (docs/adr/0019).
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
	// what the Fleet's Sweep grids read; left out, the page has no grid
	readonly sweeps?: SweepAccess;
	// the Code host of another repo the person's run builds in, by its name, for its Features' Pull request and Merged Standings on the Fleet; left out, or undefined for a repo, the page knows those pull requests only from the repo's Logbook
	readonly codeHostOf?: (repo: string) => PullReader | undefined;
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

// A Feature that waits on the person, in the words the run writes to status.json.
const waitingItem = (f: WaitingFeature): WaitingItem => ({
	kind: 'feature',
	id: f.id,
	title: f.title,
	why: f.signal === 'needsInfo' ? NEEDS_INFO : NEEDS_A_PERSON
});

// One read of the lists. Ticket counts are a nicety: a fault there leaves each count unknown, never the lists unread.
export async function readUpcoming(page: PageTracker, now: () => Date): Promise<Upcoming> {
	const { tracker, person } = page;
	const [features, waitingOn, shelf, pulls] = await Promise.all([
		tracker.assignedFeatures(person),
		tracker.waitingOn?.(person),
		tracker.shelf?.(person, SHELF_MAX),
		pullsOf(page.codeHost)
	]);
	const found = (waitingOn ?? []).map(waitingItem);
	const notes = await notesOf(tracker, found);
	const waiting = found.map((w): WaitingItem => {
		const note = notes.get(w.id);
		return note === undefined ? w : { ...w, note };
	});
	const queue = features.map((f): Queued => {
		const named = repoOf(f.body);
		return {
			id: f.id,
			title: f.title,
			...(named !== null && 'repo' in named ? { repo: named.repo } : {})
		};
	});
	const counts = await countsOf(tracker, [...queue, ...waiting]);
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
		at: now().toISOString()
	};
}

// What each waiting Feature's Status note says (docs/adr/0012): a read of its comments, so the card is right after a restart or on another machine. Like the counts, a nicety: a Feature with no note in the Waiting on you state, or whose comments cannot be read, is left out.
async function notesOf(
	tracker: ReadingTracker,
	items: readonly WaitingItem[]
): Promise<Map<ItemId, HandBack>> {
	const notes = new Map<ItemId, HandBack>();
	const { comments, me } = tracker;
	if (comments === undefined || me === undefined || items.length === 0) return notes;
	let who: string;
	try {
		who = await me.call(tracker);
	} catch {
		return notes;
	}
	await Promise.all(
		items.map(async (item) => {
			try {
				const note = statusNoteOf(await comments.call(tracker, item.id), who);
				const waiting = note === undefined ? null : waitingOfNote(note.body, note.at);
				if (note !== undefined && waiting !== null) {
					notes.set(item.id, {
						feature: item.id,
						ticket: null,
						why: waiting.why,
						...(waiting.next.length === 0 ? {} : { next: waiting.next }),
						at: note.at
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
		pulls = await list(BRANCH_PREFIX);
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

// Reads the lists through `page`, which gives the Tracker; wrap it in `openOnce` so the lists and the detail panel share one.
export function listsFrom(
	page: () => Promise<PageTracker>,
	now: () => Date = () => new Date()
): () => Promise<Upcoming> {
	return async () => readUpcoming(await page(), now);
}

// A Feature as its detail panel shows it.
export interface FeatureDetail {
	readonly feature: Feature;
	// open and closed, in Build order; a lone issue's one Ticket is itself
	readonly tickets: readonly Ticket[];
	// the Ticket contract check of its open Tickets, the one `nightjar doctor` runs
	readonly checks: TicketChecks;
}

// One read of a Feature and its Tickets, put in Build order as src/plan.ts orders them, and checked against the Ticket contract.
// `workflows` are the names of the Workflows factory.json defines.
export async function readFeature(
	tracker: FeatureReader,
	id: ItemId,
	workflows: readonly string[]
): Promise<FeatureDetail> {
	const [feature, tickets] = await Promise.all([tracker.feature(id), tracker.tickets(id)]);
	const checks = checkTickets(feature, tickets, workflows, (i) => tracker.reference(i).text);
	return { feature, tickets: buildOrder(tickets), checks };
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
		const { tracker, workflows } = await page();
		return readFeature(tracker, id, workflows);
	};
}

// The Tracker factory.json names, built as a run builds it, and the person a run would build for.
export async function openPageTracker(
	root: string,
	env: Env,
	seams: Seams
): Promise<PageTracker<ReadingTracker & FeatureReader> & DetailTracker> {
	const config = loadConfig(root);
	const adapters = await makeAdapters(config, root, env, seams);
	const { tracker, codeHost, sweeper, repoName, sibling } = adapters;
	const person = loadPersonConfig(env).assignee ?? (await tracker.me());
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
	return {
		tracker,
		codeHost: shared,
		writer: tracker,
		person,
		workflows: Object.keys(config.workflows ?? {}),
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
	sibling: ((repo: string) => { readonly codeHost: CodeHost }) | undefined
): (repo: string) => SweepCodeHost | undefined {
	const made = new Map<string, SweepCodeHost | undefined>();
	return (repo) => {
		if (sameRepo(repo, home)) return own;
		const full = sibling === undefined ? null : inProject(repo, home);
		if (full === null || sibling === undefined) return undefined;
		const key = full.toLowerCase();
		if (!made.has(key)) {
			const codeHost = sibling(full.split('/').at(-1) ?? full).codeHost;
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
	readonly read: () => Promise<Upcoming>;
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
			.then(() => o.read())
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
