// The Measures tab of `nightjar ui`: how the factory worked over a window of 7, 30 or 90 days, beside the window before it, or since a change to its setup, beside as long before it. Where the spend leaked (Lost or reworked), where the money went, how the Builds flowed to merged pull requests, and how the Sessions ended. A pure function of the ledger, the Logbooks, the Builds and what the Code host said of the pull requests; it reads and sends nothing.
import type { Build } from './builds.js';
import {
	conflictedFiles,
	conflictWork,
	type ConflictedFile,
	type ConflictWork
} from './conflict-work.js';
import { setupChanges, type SetupChange } from './measures-changes.js';
import {
	median,
	openedPulls,
	outcomeKind,
	type Autonomy,
	type Logbooks,
	type OpenedPull,
	type OutcomeCount,
	type OutcomeKind,
	type PullStates
} from './measures.js';
import { hasTrailer } from './publish.js';
import { staysDenied, type StaysDenied } from './settings.js';
import type { Entry } from './spend.js';
import type { ItemId } from './tracker.js';

export const WINDOW_DAYS = [7, 30, 90] as const;
export type WindowDays = (typeof WINDOW_DAYS)[number];
export const DEFAULT_WINDOW: WindowDays = 30;

const DAY_MS = 86_400_000;

// The headline numbers of one period.
export interface Headline {
	// the draft pull requests opened in the period, as the Logbooks record them
	readonly pulls: number;
	// of them, those the Code host says merged; null when it cannot say which merged
	readonly merged: number | null;
	// of them, those the Code host has not been asked about yet
	readonly unread: number;
	readonly autonomy: Autonomy;
	// the median of what a pull request cost; null with none to measure
	readonly costPerPullUsd: number | null;
	// everything the period's Sessions cost, failed work included, over the pull requests that merged; null with none merged, or when the Code host cannot say
	readonly costPerMergedUsd: number | null;
	// the median from the start of a draft's Build to the draft; null with none to measure
	readonly timeToPullMs: number | null;
	// the median from a draft to its merge, the time it waited on the person's review; null with none merged that says when, or when the Code host cannot say
	readonly timeToMergeMs: number | null;
	// the merges that time rests on
	readonly mergeTimed: number;
	// what every Session of the period cost
	readonly spentUsd: number;
	readonly sessions: number;
	// what Lost or reworked's rows of dollars add up to; a ledger line falls in one row at most, so none is counted twice
	readonly lostUsd: number;
	// that share of `spentUsd`; null with nothing spent
	readonly lostShare: number | null;
	// of `lostUsd`, what a change to the repo or its settings could save: all of it but what no such change prevents (see NotYours)
	readonly yoursUsd: number;
}

// The kinds of Lost or reworked: spend on Builds that did not land, work done again on Builds that did, and the frictions that cost no Session of their own.
export type LostKind =
	| 'unlanded'
	| 'fixRounds'
	| 'reviewRounds'
	| 'feedback'
	| 'pullChecks'
	| 'conflicts'
	| 'retried'
	| 'refused'
	| 'flaky'
	| 'setup'
	| 'paused';

// The kinds whose rows count dollars; the others count times.
export const DOLLAR_KINDS: readonly LostKind[] = [
	'unlanded',
	'fixRounds',
	'reviewRounds',
	'feedback',
	'pullChecks',
	'conflicts',
	'retried'
];

// Lost spend no change to the repo prevents: Builds that were stopped (by a person, a Pause, a person's push or the run's end), and Builds that failed on a Passing fault, with the Sessions tried again after one.
export type NotYours = 'stopped' | 'passing';

// One thing behind a row: a Build, a Feature's rounds, a refused call, a flaky test, a setup command, a pause.
export interface LostItem {
	// what it is, in one line: the Build's reason, the refused call, the test's name
	readonly text: string;
	// the Feature it is on, null when it is on none or on many (an `unlanded` reason lists its Builds' Features in `builds`)
	readonly feature: ItemId | null;
	// the Feature's title, where a Build of it or the page names it
	readonly title: string | null;
	// the latest Session it was in, for a link to it
	readonly session: string | null;
	// how the Build ended, on an `unlanded` row
	readonly state?: 'failed' | 'handedBack' | 'stopped';
	// what it cost; null on a row that counts times
	readonly usd: number | null;
	readonly times: number;
	// on an `unlanded` row, whose items are its reasons: each Build that ended for this reason, the costliest first
	readonly builds?: readonly LostBuild[];
	// on a `refused` row, why the call stays refused whatever allowedCommands lists; absent for one it could allow
	readonly denied?: StaysDenied;
}

// One Build under a reason of the `unlanded` row.
export interface LostBuild {
	readonly feature: ItemId;
	readonly title: string | null;
	readonly session: string | null;
	readonly usd: number;
}

export interface LostRow {
	readonly kind: LostKind;
	// what it cost in the window; null on a row that counts times
	readonly usd: number | null;
	// how many: Builds, Sessions, calls, tests or pauses
	readonly count: number;
	// the same in the window before; null when there is no earlier data
	readonly before: { readonly usd: number | null; readonly count: number } | null;
	// the costliest or most frequent first
	readonly items: readonly LostItem[];
	// of `usd`, what no change to the repo prevents, by why; null on a row that counts times
	readonly notYours: Readonly<Record<NotYours, number>> | null;
}

// What of a row's dollars a change to the repo could save; null on a row that counts times.
export const yoursOf = (row: Pick<LostRow, 'usd' | 'notYours'>): number | null =>
	row.usd === null ? null : row.usd - (row.notYours?.stopped ?? 0) - (row.notYours?.passing ?? 0);

export interface StepSpend {
	readonly step: Entry['step'];
	readonly usd: number;
	readonly sessions: number;
	// of `usd`, what Sessions inside a Build that failed, was handed back or was stopped cost, which Lost or reworked counts with that Build and not by its kind
	readonly unlandedUsd: number;
}

export interface ModelSpend {
	readonly model: string;
	readonly usd: number;
	// the share of its input tokens read from the cache; null with no input recorded
	readonly cacheShare: number | null;
}

export interface DaySpend {
	// the local day, YYYY-MM-DD
	readonly day: string;
	readonly usd: number;
}

export interface Money {
	// by the kind of work, the costliest first
	readonly bySteps: readonly StepSpend[];
	// by model, the costliest first, from the Sessions that recorded their models
	readonly byModel: readonly ModelSpend[];
	// the Sessions that named their models, and all of them, so the page can say what the split is read from
	readonly modelled: number;
	readonly sessions: number;
	// the share of every input token read from the cache; null with none recorded
	readonly cacheShare: number | null;
	// one entry a local day, oldest first, the window's days in full
	readonly daily: readonly DaySpend[];
	// the Daily limit the run holds the day to, from status.json; null when it is not known
	readonly dailyUsd: number | null;
}

// How the Builds from the Go flowed: began, opened their draft, merged, or ended short.
export interface Flow {
	readonly began: number;
	readonly drafted: number;
	// of the drafted, those the Code host says merged; null when it cannot say
	readonly merged: number | null;
	readonly handedBack: number;
	readonly failed: number;
	readonly stopped: number;
	readonly building: number;
}

export interface SessionsSummary {
	readonly outcomes: readonly OutcomeCount[];
	readonly total: number;
	// the median a Session ran, from those that recorded how long they ran; null with none
	readonly medianMs: number | null;
	readonly timed: number;
}

// The figures the page compares with the window before.
export type Figure =
	'merged' | 'autonomy' | 'costPerPull' | 'costPerMerged' | 'timeToPull' | 'timeToMerge' | 'lost';

// Fewest merges, or drafts, a figure must rest on in this window and in the one before for its change to be drawn. Below three, one merge more or less swings a cost or a share further than anything the factory did differently: one merge makes the window's whole spend the cost per merged pull request, and Autonomy 0% or 100%.
export const FEWEST_TO_COMPARE = 3;

// Whether a figure's change against the window before says anything.
export type Comparison =
	| { readonly kind: 'compare' }
	// fewer than FEWEST_TO_COMPARE merges or drafts in one of the two periods
	| {
			readonly kind: 'few';
			readonly period: 'now' | 'before';
			readonly of: 'merges' | 'drafts';
			readonly n: number;
	  }
	// more of a period's drafts not read from the Code host yet than merged, so its merges are mostly unknown
	| { readonly kind: 'unread'; readonly period: 'now' | 'before'; readonly unread: number }
	// nothing spent in the window before, so every dollar now would read as more
	| { readonly kind: 'unspent' };

const COMPARE: Comparison = { kind: 'compare' };

// Which of the window's figures can be compared with the window before. A figure resting on merges (Autonomy, the cost per merged pull request, the time to a merge) needs FEWEST_TO_COMPARE merges in both, and more merged than not read; one resting on drafts (the cost per pull request, the time to one) needs as many drafts; the merged count rests on the drafts it is out of, and on as many read as not. Lost or reworked's dollars over a whole window are no sample: they are compared unless the window before spent nothing.
export function comparisons(now: Headline, before: Headline | null): Record<Figure, Comparison> {
	if (before === null)
		return {
			merged: COMPARE,
			autonomy: COMPARE,
			costPerPull: COMPARE,
			costPerMerged: COMPARE,
			timeToPull: COMPARE,
			timeToMerge: COMPARE,
			lost: COMPARE
		};
	const few = (of: 'merges' | 'drafts', n: number, then: number): Comparison =>
		n < FEWEST_TO_COMPARE
			? { kind: 'few', period: 'now', of, n }
			: then < FEWEST_TO_COMPARE
				? { kind: 'few', period: 'before', of, n: then }
				: COMPARE;
	const unreadIn = (h: Headline) => h.merged !== null && h.unread > h.merged;
	const unread: Comparison = unreadIn(now)
		? { kind: 'unread', period: 'now', unread: now.unread }
		: unreadIn(before)
			? { kind: 'unread', period: 'before', unread: before.unread }
			: COMPARE;
	const first = (...found: Comparison[]) => found.find((c) => c.kind !== 'compare') ?? COMPARE;
	const drafts = few('drafts', now.pulls, before.pulls);
	const merges =
		now.merged === null || before.merged === null
			? COMPARE
			: few('merges', now.merged, before.merged);
	return {
		merged: first(drafts, unread),
		autonomy: first(merges, unread),
		costPerPull: drafts,
		costPerMerged: first(merges, unread),
		timeToPull: drafts,
		timeToMerge: first(
			now.merged === null || before.merged === null
				? COMPARE
				: few('merges', now.mergeTimed, before.mergeTimed),
			unread
		),
		lost: before.spentUsd === 0 ? { kind: 'unspent' } : COMPARE
	};
}

// A pull request a Conflict fix ran on in a period, with its whole Conflict work, fixes from before the period too, so it reads as its drawer does.
export interface ConflictPull {
	readonly feature: ItemId;
	readonly title: string | null;
	// null where the Logbook names none
	readonly url: string | null;
	readonly work: ConflictWork;
}

// A period beside an earlier one.
export interface Compared {
	// the period's pull requests with Conflict work, the costliest first
	readonly conflictPulls: readonly ConflictPull[];
	// the files the merges of the period's Conflict fixes stopped on, the most conflicted first
	readonly conflictFiles: readonly ConflictedFile[];
	readonly now: Headline;
	// the period before; null when the ledger reaches no further back than this one
	readonly before: Headline | null;
	// for each figure, whether its change against the period before is drawn
	readonly compare: Readonly<Record<Figure, Comparison>>;
	// the rows that have something in this period, dollar rows first, then the costliest or most frequent
	readonly lost: readonly LostRow[];
	// whether the repo has a quick command: factory.json names a quickCheck, or a Quick round ran in the period, which only one makes
	readonly quickCheck: boolean;
	// the kinds that had something in the period before and nothing in this one, in the same order
	readonly quiet: readonly LostRow[];
	// the one or two rows to change first: the rows with the most dollars a change to the repo could save, else the most frequent row
	readonly changeFirst: readonly LostKind[];
}

// The most changes the page lists, the newest ones.
export const CHANGES_LISTED = 20;

// The Builds that began after a change to the setup beside those that began before it, over two equal spans.
export interface ChangeMeasures extends Compared {
	readonly change: SetupChange;
	// each of the two spans: from the change to now, or to the earliest record when that is nearer
	readonly spanMs: number;
	// how long ago the change was, by which a window lists it
	readonly ageMs: number;
}

export interface WindowMeasures extends Compared {
	readonly days: WindowDays;
	readonly money: Money;
	readonly flow: Flow;
	readonly sessions: SessionsSummary;
}

export interface WindowInput {
	readonly entries: readonly Entry[];
	readonly logbooks: Logbooks;
	// the repo's Builds, as `readBuilds` reads them
	readonly builds: readonly Build[];
	readonly pullStates: PullStates;
	readonly now: Date;
	readonly days: WindowDays;
	// the Daily limit, where status.json says
	readonly dailyUsd?: number | null;
	// each Feature's title as the page knows it (the Tracker, the pull requests), for an item whose Builds recorded none
	readonly titles?: ReadonlyMap<ItemId, string>;
	// whether factory.json names a quickCheck
	readonly quickCheck?: boolean;
}

interface Period {
	readonly from: number;
	readonly until: number;
}

const within = (t: number, p: Period) => t > p.from && t <= p.until;
const timeOf = (at: string) => {
	const t = Date.parse(at);
	return Number.isNaN(t) ? null : t;
};

// A day of the local calendar, as YYYY-MM-DD.
export function dayKey(t: number): string {
	const d = new Date(t);
	const pad = (n: number) => String(n).padStart(2, '0');
	return `${String(d.getFullYear())}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

// The time that places a record in a period. A window places each at its own time; a change places it at the start of its Build, so a Build counts wholly before or wholly after.
interface Placing {
	readonly record: (feature: ItemId, t: number) => number;
	readonly pull: (pull: OpenedPull) => number;
}

const BY_OWN_TIME: Placing = { record: (_, t) => t, pull: (pull) => pull.at };

function headline(
	entries: readonly Entry[],
	opened: readonly OpenedPull[],
	states: PullStates,
	p: Period,
	placing: Placing
): Headline {
	const pulls = opened.filter((o) => within(placing.pull(o), p));
	const lines = entries.filter((e) => {
		const t = timeOf(e.at);
		return t !== null && within(placing.record(e.feature, t), p);
	});
	const spentUsd = lines.reduce((sum, e) => sum + e.costUsd, 0);
	let merged: number | null = null;
	let autonomous = 0;
	let unread = 0;
	const toMerge: number[] = [];
	if (states !== null) {
		merged = 0;
		for (const pull of pulls) {
			const state = states.get(pull.url);
			if (state === undefined) {
				unread += 1;
				continue;
			}
			if (!state.merged) continue;
			merged += 1;
			const mergedAt = state.mergedAt === undefined ? null : timeOf(state.mergedAt);
			if (mergedAt !== null) toMerge.push(Math.max(0, mergedAt - pull.at));
			if (state.commits.length > 0 && state.commits.every((c) => hasTrailer(c.message)))
				autonomous += 1;
		}
	}
	let autonomy: Autonomy;
	if (merged === null) autonomy = { kind: 'unavailable' };
	else if (merged === 0) autonomy = unread > 0 ? { kind: 'not read' } : { kind: 'none merged' };
	else autonomy = { kind: 'share', share: autonomous / merged, merged, autonomous };
	const times = pulls.flatMap((o) =>
		o.startedAt === null ? [] : [Math.max(0, o.at - o.startedAt)]
	);
	return {
		pulls: pulls.length,
		merged,
		unread,
		autonomy,
		costPerPullUsd: median(pulls.flatMap((o) => (o.costUsd === null ? [] : [o.costUsd]))),
		costPerMergedUsd: merged === null || merged === 0 ? null : spentUsd / merged,
		timeToPullMs: median(times),
		timeToMergeMs: median(toMerge),
		mergeTimed: toMerge.length,
		spentUsd,
		sessions: lines.length,
		lostUsd: 0,
		lostShare: null,
		yoursUsd: 0
	};
}

// A period's headline with what it lost or reworked, from that period's tallies.
function withLost(h: Headline, tallies: ReadonlyMap<LostKind, Tally>): Headline {
	let lostUsd = 0;
	let notYours = 0;
	for (const [kind, t] of tallies) {
		if (!DOLLAR_KINDS.includes(kind)) continue;
		lostUsd += t.usd;
		notYours += t.notYours.stopped + t.notYours.passing;
	}
	return {
		...h,
		lostUsd,
		lostShare: h.spentUsd === 0 ? null : lostUsd / h.spentUsd,
		yoursUsd: Math.max(0, lostUsd - notYours)
	};
}

// The rows to change first: the two with the most dollars a change to the repo could save, else the one that happened most of those that cost nothing it could save. A row spent wholly on Builds that were stopped or met a Passing fault is never one: nothing in the repo prevents it.
export function changeFirst(lost: readonly LostRow[]): LostKind[] {
	const yours = (r: LostRow) => yoursOf(r) ?? 0;
	const costly = lost.filter((r) => yours(r) > 1e-9).sort((a, b) => yours(b) - yours(a));
	if (costly.length > 0) return costly.slice(0, 2).map((r) => r.kind);
	return lost
		.filter((r) => r.usd === null || r.usd <= 0)
		.slice(0, 1)
		.map((r) => r.kind);
}

const REWORK: Partial<Record<Entry['step'], LostKind>> = {
	fix: 'fixRounds',
	quick: 'fixRounds',
	reviewRound: 'reviewRounds',
	feedback: 'feedback',
	pullChecks: 'pullChecks',
	conflicts: 'conflicts'
};

// Whether a kind of work is rework, with a row of its own in Lost or reworked when its Build landed.
export const isRework = (step: Entry['step']) => REWORK[step] !== undefined;

// A Build's state when it ended without landing, else null.
const lostState = (state: Build['state']) =>
	state === 'failed' || state === 'handedBack' || state === 'stopped' ? state : null;

// The Build each Session belongs to: its Feature's latest Build that began at or before it, as `readBuilds` splits the ledger between them.
const buildOf = (builds: ReadonlyMap<ItemId, readonly Build[]>, e: Entry): Build | null =>
	buildAt(builds, e.feature, Date.parse(e.at));

function buildAt(
	builds: ReadonlyMap<ItemId, readonly Build[]>,
	feature: ItemId,
	t: number
): Build | null {
	const own = builds.get(feature);
	if (own === undefined) return null;
	let found: Build | null = null;
	for (const b of own) {
		const start = b.startedAt === null ? Number.NaN : Date.parse(b.startedAt);
		if (!Number.isNaN(start) && start <= t) found = b;
	}
	return found;
}

const oneLine = (text: string) => text.replace(/\s+/g, ' ').trim();
const clip = (text: string, max = 140) =>
	text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;

// A tally of items by key, kept in the order of the costliest, then the most frequent, then the latest.
class Tally {
	private readonly items = new Map<
		string,
		{ item: Omit<LostItem, 'usd' | 'times'>; usd: number; times: number; last: number }
	>();
	usd = 0;
	count = 0;
	// of `usd`, what no change to the repo prevents
	readonly notYours: Record<NotYours, number> = { stopped: 0, passing: 0 };
	constructor(private readonly dollars: boolean) {}
	add(
		key: string,
		item: Omit<LostItem, 'usd' | 'times'>,
		usd: number,
		at: number,
		count = 1,
		notYours: NotYours | null = null
	) {
		this.usd += usd;
		this.count += count;
		if (notYours !== null) this.notYours[notYours] += usd;
		const known = this.items.get(key);
		if (known === undefined) this.items.set(key, { item, usd, times: count, last: at });
		else {
			known.usd += usd;
			known.times += count;
			if (at >= known.last) {
				known.last = at;
				known.item = { ...known.item, session: item.session ?? known.item.session };
			}
		}
	}
	list(): LostItem[] {
		return [...this.items.values()]
			.sort((a, b) => b.usd - a.usd || b.times - a.times || b.last - a.last)
			.map((v) => ({ ...v.item, usd: this.dollars ? v.usd : null, times: v.times }));
	}
}

// Lost or reworked in one period.
function lostIn(
	entries: readonly Entry[],
	books: Logbooks,
	builds: ReadonlyMap<ItemId, readonly Build[]>,
	p: Period,
	nameOf: (feature: ItemId, recorded: string | null) => string | null,
	placing: Placing
): Map<LostKind, Tally> {
	const tallies = new Map<LostKind, Tally>();
	const tally = (kind: LostKind) => {
		let t = tallies.get(kind);
		if (t === undefined) {
			t = new Tally(DOLLAR_KINDS.includes(kind));
			tallies.set(kind, t);
		}
		return t;
	};
	const unlanded = new Set<string>();
	for (const e of entries) {
		const t = timeOf(e.at);
		if (t === null || !within(placing.record(e.feature, t), p)) continue;
		for (const call of e.refused ?? []) {
			const denied = staysDenied(oneLine(call));
			tally('refused').add(
				call,
				{
					text: clip(oneLine(call)),
					feature: e.feature === '' ? null : e.feature,
					title: e.feature === '' ? null : nameOf(e.feature, null),
					session: e.session,
					...(denied === null ? {} : { denied })
				},
				0,
				t
			);
		}
		const build = e.feature === '' ? null : buildOf(builds, e);
		const lost = build === null ? null : lostState(build.state);
		if (build !== null && lost !== null) {
			const key = `${build.feature}\n${String(build.nth)}`;
			// count the Build once, by its Sessions in the window
			tally('unlanded').add(
				key,
				{
					text: clip(oneLine(build.reason ?? '')),
					feature: build.feature,
					title: nameOf(build.feature, build.title),
					session: e.session,
					state: lost
				},
				e.costUsd,
				t,
				unlanded.has(key) ? 0 : 1,
				build.state === 'stopped'
					? 'stopped'
					: build.state === 'failed' && build.passingFault === true
						? 'passing'
						: null
			);
			unlanded.add(key);
			continue;
		}
		const rework = REWORK[e.step];
		if (rework !== undefined) {
			tally(rework).add(
				e.feature,
				{
					text: '',
					feature: e.feature === '' ? null : e.feature,
					title: e.feature === '' ? null : nameOf(e.feature, build?.title ?? null),
					session: e.session
				},
				e.costUsd,
				t
			);
			continue;
		}
		if (outcomeKind(e) === 'failed') {
			tally('retried').add(
				e.failure ?? 'other',
				{ text: e.failure ?? 'other', feature: null, title: null, session: e.session },
				e.costUsd,
				t,
				1,
				e.failure === 'passing' ? 'passing' : null
			);
		}
	}
	for (const [feature, book] of books) {
		for (const entry of book) {
			const t = timeOf(entry.at);
			if (t === null || !within(placing.record(feature, t), p)) continue;
			const place = { feature, title: nameOf(feature, null), session: entry.session ?? null };
			if (entry.kind === 'flaky') {
				for (const test of entry.tests)
					tally('flaky').add(test, { ...place, text: clip(oneLine(test)) }, 0, t);
			} else if (entry.kind === 'setup' && !entry.ok) {
				tally('setup').add(entry.command, { ...place, text: clip(oneLine(entry.command)) }, 0, t);
			} else if (entry.kind === 'paused') {
				const why = clip(oneLine(entry.why), 90);
				tally('paused').add(why, { ...place, feature: null, title: null, text: why }, 0, t);
			}
		}
	}
	return tallies;
}

// The `unlanded` row's items, one a Build, grouped by how and why the Build ended: each reason once, the costliest first, with its Builds under it, so a cause that repeats reads as one line.
export function byReason(items: readonly LostItem[]): LostItem[] {
	const groups = new Map<string, { item: LostItem; builds: LostBuild[] }>();
	for (const i of items) {
		const key = `${i.state ?? 'failed'}\n${i.text}`;
		const build: LostBuild[] =
			i.feature === null
				? []
				: [{ feature: i.feature, title: i.title, session: i.session, usd: i.usd ?? 0 }];
		const known = groups.get(key);
		if (known === undefined) {
			groups.set(key, {
				item: { ...i, feature: null, title: null, usd: i.usd ?? 0, times: 1 },
				builds: build
			});
			continue;
		}
		known.item = {
			...known.item,
			usd: (known.item.usd ?? 0) + (i.usd ?? 0),
			times: known.item.times + 1
		};
		known.builds.push(...build);
	}
	return [...groups.values()]
		.map(({ item, builds }) => ({ ...item, builds: builds.sort((a, b) => b.usd - a.usd) }))
		.sort((a, b) => (b.usd ?? 0) - (a.usd ?? 0) || b.times - a.times);
}

function money(
	entries: readonly Entry[],
	builds: ReadonlyMap<ItemId, readonly Build[]>,
	p: Period,
	days: WindowDays,
	now: Date,
	dailyUsd: number | null
): Money {
	const steps = new Map<Entry['step'], { usd: number; sessions: number; unlandedUsd: number }>();
	const models = new Map<string, { usd: number; read: number; input: number }>();
	const daily = new Map<string, number>();
	let modelled = 0;
	let sessions = 0;
	let read = 0;
	let input = 0;
	for (const e of entries) {
		const t = timeOf(e.at);
		if (t === null || !within(t, p)) continue;
		sessions += 1;
		const s = steps.get(e.step) ?? { usd: 0, sessions: 0, unlandedUsd: 0 };
		s.usd += e.costUsd;
		s.sessions += 1;
		const build = e.feature === '' ? null : buildOf(builds, e);
		if (build !== null && lostState(build.state) !== null) s.unlandedUsd += e.costUsd;
		steps.set(e.step, s);
		const day = dayKey(t);
		daily.set(day, (daily.get(day) ?? 0) + e.costUsd);
		if (e.models === undefined || e.models.length === 0) continue;
		modelled += 1;
		for (const m of e.models) {
			const known = models.get(m.model) ?? { usd: 0, read: 0, input: 0 };
			const all = m.inputTokens + m.cacheReadTokens + m.cacheWriteTokens;
			known.usd += m.costUsd;
			known.read += m.cacheReadTokens;
			known.input += all;
			models.set(m.model, known);
			read += m.cacheReadTokens;
			input += all;
		}
	}
	// every local day of the window, today last, so a quiet day shows as one
	const today = new Date(now);
	today.setHours(12, 0, 0, 0);
	const calendar: DaySpend[] = [];
	for (let i = days - 1; i >= 0; i -= 1) {
		const d = new Date(today);
		d.setDate(today.getDate() - i);
		const key = dayKey(d.getTime());
		calendar.push({ day: key, usd: daily.get(key) ?? 0 });
	}
	return {
		bySteps: [...steps]
			.map(([step, v]) => ({
				step,
				usd: v.usd,
				sessions: v.sessions,
				unlandedUsd: v.unlandedUsd
			}))
			.sort((a, b) => b.usd - a.usd || b.sessions - a.sessions),
		byModel: [...models]
			.map(([model, v]) => ({
				model,
				usd: v.usd,
				cacheShare: v.input === 0 ? null : v.read / v.input
			}))
			.sort((a, b) => b.usd - a.usd),
		modelled,
		sessions,
		cacheShare: input === 0 ? null : read / input,
		daily: calendar,
		dailyUsd
	};
}

function flow(builds: readonly Build[], states: PullStates, p: Period): Flow {
	const began = builds.filter((b) => {
		if (b.kind !== 'build' || b.startedAt === null) return false;
		const t = timeOf(b.startedAt);
		return t !== null && within(t, p);
	});
	const count = (state: Build['state']) => began.filter((b) => b.state === state).length;
	const drafted = began.filter((b) => b.state === 'draftOpened');
	let merged: number | null = null;
	if (states !== null) {
		merged = 0;
		const seen = new Set<string>();
		for (const b of drafted) {
			if (b.pullUrl === null || seen.has(b.pullUrl)) continue;
			seen.add(b.pullUrl);
			const state = states.get(b.pullUrl);
			if (state?.merged !== true) continue;
			merged += 1;
		}
	}
	return {
		began: began.length,
		drafted: drafted.length,
		merged,
		handedBack: count('handedBack'),
		failed: count('failed'),
		stopped: count('stopped'),
		building: count('building')
	};
}

function sessionsOf(entries: readonly Entry[], p: Period): SessionsSummary {
	const counts = new Map<OutcomeKind, number>();
	const times: number[] = [];
	let total = 0;
	for (const e of entries) {
		const t = timeOf(e.at);
		if (t === null || !within(t, p)) continue;
		total += 1;
		const kind = outcomeKind(e);
		counts.set(kind, (counts.get(kind) ?? 0) + 1);
		if (e.durationMs !== undefined) times.push(e.durationMs);
	}
	return {
		outcomes: [...counts]
			.map(([outcome, count]) => ({ outcome, count }))
			.sort((a, b) => b.count - a.count || a.outcome.localeCompare(b.outcome)),
		total,
		medianMs: median(times),
		timed: times.length
	};
}

// The earliest time any file records: a ledger line or a Logbook entry.
function earliest(entries: readonly Entry[], books: Logbooks): number | null {
	let first: number | null = null;
	const see = (at: string) => {
		const t = timeOf(at);
		if (t !== null && (first === null || t < first)) first = t;
	};
	for (const e of entries) see(e.at);
	for (const book of books.values()) for (const e of book) see(e.at);
	return first;
}

// The Builds of each Feature, in the order they began.
function byFeature(builds: readonly Build[]): Map<ItemId, Build[]> {
	const map = new Map<ItemId, Build[]>();
	for (const b of builds) map.set(b.feature, [...(map.get(b.feature) ?? []), b]);
	for (const own of map.values()) own.sort((a, b) => a.nth - b.nth);
	return map;
}

// What every period of one page is read from.
interface Reading extends Omit<WindowInput, 'days' | 'dailyUsd'> {
	readonly opened: readonly OpenedPull[];
	readonly grouped: ReadonlyMap<ItemId, readonly Build[]>;
}

const reading = (o: Omit<WindowInput, 'days'>): Reading => ({
	...o,
	opened: openedPulls(o.entries, o.logbooks),
	grouped: byFeature(o.builds)
});

// The pull requests a Conflict fix ran on in a period, and the files those fixes were in, by the one fold of Conflict work.
function conflictsIn(
	builds: ReadonlyMap<ItemId, readonly Build[]>,
	p: Period,
	nameOf: (feature: ItemId, recorded: string | null) => string | null,
	placing: Placing
): Pick<Compared, 'conflictPulls' | 'conflictFiles'> {
	const pulls: ConflictPull[] = [];
	const inPeriod: ConflictWork[] = [];
	for (const [feature, own] of builds) {
		for (const url of new Set(own.map((b) => b.pullUrl))) {
			const pull = own.filter((b) => b.pullUrl === url);
			const ran = conflictWork(
				pull.filter((b) => {
					const t = b.startedAt === null ? null : timeOf(b.startedAt);
					return t !== null && within(placing.record(feature, t), p);
				})
			);
			const work = conflictWork(pull);
			if (ran === null || work === null) continue;
			inPeriod.push(ran);
			pulls.push({ feature, title: nameOf(feature, null), url, work });
		}
	}
	return {
		conflictPulls: pulls.sort(
			(a, b) => b.work.costUsd - a.work.costUsd || b.work.fixes - a.work.fixes
		),
		conflictFiles: conflictedFiles(inPeriod)
	};
}

// A period beside the one before it; `earlier` is null when the records reach no further back than `current`.
function compared(o: Reading, current: Period, earlier: Period | null, placing: Placing): Compared {
	const { entries, logbooks, pullStates, opened, grouped } = o;
	// an item's Feature by the title its Build recorded, else one any of its Builds recorded, else the one the page knows
	const nameOf = (feature: ItemId, recorded: string | null) =>
		(recorded !== null && recorded !== '' ? recorded : null) ??
		grouped.get(feature)?.find((b) => b.title !== null && b.title !== '')?.title ??
		o.titles?.get(feature) ??
		null;
	const lostNow = lostIn(entries, logbooks, grouped, current, nameOf, placing);
	const lostBefore =
		earlier === null ? null : lostIn(entries, logbooks, grouped, earlier, nameOf, placing);
	const conflicts = conflictsIn(grouped, current, nameOf, placing);
	// Conflict fixes that all gave up spent their dollars in Builds that did not land, and their row still lists what they came to
	const conflicted = conflicts.conflictPulls.length > 0;
	const kinds = new Set<LostKind>([
		...lostNow.keys(),
		...(lostBefore?.keys() ?? []),
		...(conflicted ? (['conflicts'] as const) : [])
	]);
	const lost: LostRow[] = [...kinds].map((kind) => {
		const t = lostNow.get(kind);
		const b = lostBefore?.get(kind);
		const dollars = DOLLAR_KINDS.includes(kind);
		return {
			kind,
			usd: dollars ? (t?.usd ?? 0) : null,
			count: t?.count ?? 0,
			before:
				lostBefore === null ? null : { usd: dollars ? (b?.usd ?? 0) : null, count: b?.count ?? 0 },
			items: kind === 'unlanded' ? byReason(t?.list() ?? []) : (t?.list() ?? []),
			notYours: dollars ? { ...(t?.notYours ?? { stopped: 0, passing: 0 }) } : null
		};
	});
	lost.sort((a, b) => {
		if ((a.usd === null) !== (b.usd === null)) return a.usd === null ? 1 : -1;
		return (b.usd ?? 0) - (a.usd ?? 0) || b.count - a.count || a.kind.localeCompare(b.kind);
	});
	// a kind with nothing now, kept for what it had before, goes to its own list
	const listed = (r: LostRow) => r.count > 0 || (r.kind === 'conflicts' && conflicted);
	const shown = lost.filter(listed);
	const head = withLost(headline(entries, opened, pullStates, current, placing), lostNow);
	const prior =
		earlier === null || lostBefore === null
			? null
			: withLost(headline(entries, opened, pullStates, earlier, placing), lostBefore);
	const quickRound = entries.some((e) => {
		const t = timeOf(e.at);
		return e.step === 'quick' && t !== null && within(placing.record(e.feature, t), current);
	});
	return {
		now: head,
		before: prior,
		compare: comparisons(head, prior),
		lost: shown,
		...conflicts,
		quickCheck: o.quickCheck === true || quickRound,
		quiet: lost.filter((r) => !listed(r)),
		changeFirst: changeFirst(shown.filter((r) => r.count > 0))
	};
}

// How the factory worked in the `days` up to `now`, and in the `days` before them.
export function windowMeasures(o: WindowInput): WindowMeasures {
	const { entries, logbooks, builds, pullStates, now, days } = o;
	const until = now.getTime();
	const span = days * DAY_MS;
	const current: Period = { from: until - span, until };
	const earlier: Period = { from: until - 2 * span, until: until - span };
	const read = reading(o);
	const first = earliest(entries, logbooks);
	const reaches = first !== null && first <= earlier.until;
	return {
		days,
		...compared(read, current, reaches ? earlier : null, BY_OWN_TIME),
		money: money(entries, read.grouped, current, days, now, o.dailyUsd ?? null),
		flow: flow(builds, pullStates, current),
		sessions: sessionsOf(entries, current)
	};
}

// Every change to the setup within the longest window, the newest first and CHANGES_LISTED at most, each with the Builds that began after it beside those before it.
export function changeMeasures(o: Omit<WindowInput, 'days' | 'dailyUsd'>): ChangeMeasures[] {
	const until = o.now.getTime();
	const oldest = until - Math.max(...WINDOW_DAYS) * DAY_MS;
	const read = reading(o);
	const first = earliest(o.entries, o.logbooks);
	if (first === null) return [];
	const startOfBuild = (feature: ItemId, t: number) => {
		const started = buildAt(read.grouped, feature, t)?.startedAt;
		return started == null ? null : timeOf(started);
	};
	const placing: Placing = {
		record: (feature, t) => startOfBuild(feature, t) ?? t,
		pull: (pull) => pull.startedAt ?? pull.at
	};
	const changes = setupChanges(o.entries, (e, started) =>
		Math.min(started, startOfBuild(e.feature, Date.parse(e.at)) ?? started)
	);
	return changes
		.filter((change) => change.at > oldest && change.at <= until)
		.slice(0, CHANGES_LISTED)
		.map((change) => {
			// what began at the change itself is after it
			const from = change.at - 1;
			const spanMs = Math.max(0, Math.min(until - from, from - first + 1));
			return {
				change,
				spanMs,
				ageMs: until - change.at,
				...compared(
					read,
					{ from, until: from + spanMs },
					{ from: from - spanMs, until: from },
					placing
				)
			};
		});
}
