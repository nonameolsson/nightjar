// The Measures tab of `nightjar ui`: how the factory worked over a window of 7, 30 or 90 days, beside the window before it. Where the spend leaked (Lost and reworked), where the money went, how the Builds flowed to merged pull requests, and how the Sessions ended. A pure function of the ledger, the Logbooks, the Builds and what the Code host said of the pull requests; it reads and sends nothing.
import type { Build } from './builds.js';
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
	// what every Session of the period cost
	readonly spentUsd: number;
	readonly sessions: number;
	// what Lost and reworked's rows of dollars add up to; a ledger line falls in one row at most, so none is counted twice
	readonly lostUsd: number;
	// that share of `spentUsd`; null with nothing spent
	readonly lostShare: number | null;
}

// The kinds of Lost and reworked: spend on Builds that did not land, work done again on Builds that did, and the frictions that cost no Session of their own.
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

// One thing behind a row: a Build, a Feature's rounds, a refused call, a flaky test, a setup command, a pause.
export interface LostItem {
	// what it is, in one line: the Build's reason, the refused call, the test's name
	readonly text: string;
	// the Feature it is on, null when it is on none or on many
	readonly feature: ItemId | null;
	// the Feature's title, where a Build says it
	readonly title: string | null;
	// the latest Session it was in, for a link to it
	readonly session: string | null;
	// how the Build ended, on an `unlanded` row
	readonly state?: 'failed' | 'handedBack' | 'stopped';
	// what it cost; null on a row that counts times
	readonly usd: number | null;
	readonly times: number;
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
}

export interface StepSpend {
	readonly step: Entry['step'];
	readonly usd: number;
	readonly sessions: number;
	// of `usd`, what Sessions inside a Build that failed, was handed back or was stopped cost, which Lost and reworked counts with that Build and not by its kind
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
	// the median from a draft to its merge; null with none merged that says when
	readonly timeToMergeMs: number | null;
	readonly mergeTimed: number;
}

export interface SessionsSummary {
	readonly outcomes: readonly OutcomeCount[];
	readonly total: number;
	// the median a Session ran, from those that recorded how long they ran; null with none
	readonly medianMs: number | null;
	readonly timed: number;
}

export interface WindowMeasures {
	readonly days: WindowDays;
	readonly now: Headline;
	// the window before; null when the ledger reaches no further back than this window
	readonly before: Headline | null;
	// the rows that have something in this window, dollar rows first, then the costliest or most frequent
	readonly lost: readonly LostRow[];
	// the kinds that had something in the window before and nothing in this one, in the same order
	readonly quiet: readonly LostRow[];
	// the one or two rows to change first: the costliest rows of dollars, else the most frequent row
	readonly changeFirst: readonly LostKind[];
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

function headline(
	entries: readonly Entry[],
	opened: readonly OpenedPull[],
	states: PullStates,
	p: Period
): Headline {
	const pulls = opened.filter((o) => within(o.at, p));
	const lines = entries.filter((e) => {
		const t = timeOf(e.at);
		return t !== null && within(t, p);
	});
	const spentUsd = lines.reduce((sum, e) => sum + e.costUsd, 0);
	let merged: number | null = null;
	let autonomous = 0;
	let unread = 0;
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
		costPerPullUsd: median(pulls.map((o) => o.costUsd)),
		costPerMergedUsd: merged === null || merged === 0 ? null : spentUsd / merged,
		timeToPullMs: median(times),
		spentUsd,
		sessions: lines.length,
		lostUsd: 0,
		lostShare: null
	};
}

// A period's headline with what it lost or reworked, from that period's tallies.
function withLost(h: Headline, tallies: ReadonlyMap<LostKind, Tally>): Headline {
	let lostUsd = 0;
	for (const [kind, t] of tallies) if (DOLLAR_KINDS.includes(kind)) lostUsd += t.usd;
	return { ...h, lostUsd, lostShare: h.spentUsd === 0 ? null : lostUsd / h.spentUsd };
}

// The rows to change first: the two costliest that cost dollars, else the one that happened most.
export function changeFirst(lost: readonly LostRow[]): LostKind[] {
	const costly = lost.filter((r) => r.usd !== null && r.usd > 0);
	return (costly.length > 0 ? costly.slice(0, 2) : lost.slice(0, 1)).map((r) => r.kind);
}

const REWORK: Partial<Record<Entry['step'], LostKind>> = {
	fix: 'fixRounds',
	quick: 'fixRounds',
	reviewRound: 'reviewRounds',
	feedback: 'feedback',
	pullChecks: 'pullChecks',
	conflicts: 'conflicts'
};

// Whether a kind of work is rework, with a row of its own in Lost and reworked when its Build landed.
export const isRework = (step: Entry['step']) => REWORK[step] !== undefined;

const LOST_STATES: ReadonlySet<Build['state']> = new Set(['failed', 'handedBack', 'stopped']);

// The Build each Session belongs to: its Feature's latest Build that began at or before it, as `readBuilds` splits the ledger between them.
function buildOf(builds: ReadonlyMap<ItemId, readonly Build[]>, e: Entry): Build | null {
	const own = builds.get(e.feature);
	const t = Date.parse(e.at);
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
	constructor(private readonly dollars: boolean) {}
	add(key: string, item: Omit<LostItem, 'usd' | 'times'>, usd: number, at: number, count = 1) {
		this.usd += usd;
		this.count += count;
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

// Lost and reworked in one period.
function lostIn(
	entries: readonly Entry[],
	books: Logbooks,
	builds: ReadonlyMap<ItemId, readonly Build[]>,
	p: Period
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
		if (t === null || !within(t, p)) continue;
		for (const call of e.refused ?? []) {
			tally('refused').add(
				call,
				{
					text: clip(oneLine(call)),
					feature: e.feature === '' ? null : e.feature,
					title: null,
					session: e.session
				},
				0,
				t
			);
		}
		const build = e.feature === '' ? null : buildOf(builds, e);
		if (build !== null && LOST_STATES.has(build.state)) {
			const key = `${build.feature}\n${String(build.nth)}`;
			// count the Build once, by its Sessions in the window
			tally('unlanded').add(
				key,
				{
					text: clip(oneLine(build.reason ?? '')),
					feature: build.feature,
					title: build.title,
					session: e.session,
					state: build.state as 'failed' | 'handedBack' | 'stopped'
				},
				e.costUsd,
				t,
				unlanded.has(key) ? 0 : 1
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
					title: build?.title ?? null,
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
				t
			);
		}
	}
	for (const [feature, book] of books) {
		for (const entry of book) {
			const t = timeOf(entry.at);
			if (t === null || !within(t, p)) continue;
			const place = { feature, title: null, session: entry.session ?? null } as const;
			if (entry.kind === 'flaky') {
				for (const test of entry.tests)
					tally('flaky').add(test, { ...place, text: clip(oneLine(test)) }, 0, t);
			} else if (entry.kind === 'setup' && !entry.ok) {
				tally('setup').add(entry.command, { ...place, text: clip(oneLine(entry.command)) }, 0, t);
			} else if (entry.kind === 'paused') {
				const why = clip(oneLine(entry.why), 90);
				tally('paused').add(why, { ...place, feature: null, text: why }, 0, t);
			}
		}
	}
	return tallies;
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
		if (build !== null && LOST_STATES.has(build.state)) s.unlandedUsd += e.costUsd;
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

function flow(
	builds: readonly Build[],
	opened: readonly OpenedPull[],
	states: PullStates,
	p: Period
): Flow {
	const began = builds.filter((b) => {
		if (b.kind !== 'build' || b.startedAt === null) return false;
		const t = timeOf(b.startedAt);
		return t !== null && within(t, p);
	});
	const count = (state: Build['state']) => began.filter((b) => b.state === state).length;
	const drafted = began.filter((b) => b.state === 'draftOpened');
	const byUrl = new Map(opened.map((o) => [o.url, o]));
	let merged: number | null = null;
	const toMerge: number[] = [];
	if (states !== null) {
		merged = 0;
		const seen = new Set<string>();
		for (const b of drafted) {
			if (b.pullUrl === null || seen.has(b.pullUrl)) continue;
			seen.add(b.pullUrl);
			const state = states.get(b.pullUrl);
			if (state?.merged !== true) continue;
			merged += 1;
			const mergedAt = state.mergedAt === undefined ? null : timeOf(state.mergedAt);
			const draftAt = byUrl.get(b.pullUrl)?.at;
			if (mergedAt !== null && draftAt !== undefined) toMerge.push(Math.max(0, mergedAt - draftAt));
		}
	}
	return {
		began: began.length,
		drafted: drafted.length,
		merged,
		handedBack: count('handedBack'),
		failed: count('failed'),
		stopped: count('stopped'),
		building: count('building'),
		timeToMergeMs: median(toMerge),
		mergeTimed: toMerge.length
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

// How the factory worked in the `days` up to `now`, and in the `days` before them.
export function windowMeasures(o: WindowInput): WindowMeasures {
	const { entries, logbooks, builds, pullStates, now, days } = o;
	const until = now.getTime();
	const span = days * DAY_MS;
	const current: Period = { from: until - span, until };
	const earlier: Period = { from: until - 2 * span, until: until - span };
	const opened = openedPulls(entries, logbooks);
	const first = earliest(entries, logbooks);
	const reaches = first !== null && first <= earlier.until;
	const grouped = byFeature(builds);
	const lostNow = lostIn(entries, logbooks, grouped, current);
	const lostBefore = reaches ? lostIn(entries, logbooks, grouped, earlier) : null;
	const kinds = new Set<LostKind>([...lostNow.keys(), ...(lostBefore?.keys() ?? [])]);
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
			items: t?.list() ?? []
		};
	});
	lost.sort((a, b) => {
		if ((a.usd === null) !== (b.usd === null)) return a.usd === null ? 1 : -1;
		return (b.usd ?? 0) - (a.usd ?? 0) || b.count - a.count || a.kind.localeCompare(b.kind);
	});
	// a kind with nothing now, kept for what it had before, goes to its own list
	const shown = lost.filter((r) => r.count > 0);
	return {
		days,
		now: withLost(headline(entries, opened, pullStates, current), lostNow),
		before:
			lostBefore === null
				? null
				: withLost(headline(entries, opened, pullStates, earlier), lostBefore),
		lost: shown,
		quiet: lost.filter((r) => r.count === 0),
		changeFirst: changeFirst(shown),
		money: money(entries, grouped, current, days, now, o.dailyUsd ?? null),
		flow: flow(builds, opened, pullStates, current),
		sessions: sessionsOf(entries, current)
	};
}
