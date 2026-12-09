// The Measures of `nightjar ui`: how well the factory works over the last 30 days. A pure function of the ledger, the Logbooks and what the Code host said of the pull requests; it reads and sends nothing.
import type { PullState } from './code-host.js';
import { foldEvery, type FoldedBuild } from './builds.js';
import { spentFrom } from './ledger.js';
import type { LogbookEntry } from './logbook.js';
import { hasTrailer } from './publish.js';
import { sessionEndOf, type Entry, type SessionEnd } from './spend.js';
import type { ItemId } from './tracker.js';

export const MEASURE_DAYS = 30;
const DAY_MS = 86_400_000;

// What the Code host said of each pull request, by its url; a pull request with no entry has not been read yet. Null when the Code host has no `pullState`.
export type PullStates = ReadonlyMap<string, PullState> | null;

// Autonomy: `share` is the fraction of the `merged` pull requests whose commits were all Nightjar's, `autonomous` of them. `none merged` is none of the pull requests read being merged; `not read` is none known merged while some are not read yet; `unavailable` is a Code host that cannot say which pull requests merged.
export type Autonomy =
	| {
			readonly kind: 'share';
			readonly share: number;
			readonly merged: number;
			readonly autonomous: number;
	  }
	| { readonly kind: 'none merged' }
	| { readonly kind: 'not read' }
	| { readonly kind: 'unavailable' };

// How a Session ended, in a few kinds: a ledger outcome carries free text (`failed: ${why}`, `paused: ${why}`, `round 3`), so counting it as written would make each failure its own row. `done` is any other end: built, a verdict, a round that fixed, a proposal.
export type OutcomeKind = 'done' | 'failed' | 'paused' | 'stopped' | 'questions' | 'gave up';

// The ledger line's `end` as the panel says it; a line with none is read by `sessionEndOf`.
const KIND_OF_END: Readonly<Record<SessionEnd, OutcomeKind>> = {
	done: 'done',
	failed: 'failed',
	paused: 'paused',
	stopped: 'stopped',
	questions: 'questions',
	gaveUp: 'gave up'
};

export const outcomeKind = (e: Parameters<typeof sessionEndOf>[0]): OutcomeKind =>
	KIND_OF_END[sessionEndOf(e)];

export interface OutcomeCount {
	readonly outcome: OutcomeKind;
	readonly count: number;
}

export interface Measures {
	readonly days: number;
	// the pull requests Nightjar opened in the window, as the Logbooks record them
	readonly pulls: number;
	// Nightjar's merged pull requests whose commits are all Nightjar's, as a share
	readonly autonomy: Autonomy;
	// the median from the claim to the draft pull request; null with none to measure
	readonly timeToPullMs: number | null;
	// the median of what a pull request cost; null with none to measure
	readonly costPerPullUsd: number | null;
	// the Sessions recorded in the window, by how they ended, the most first
	readonly sessions: readonly OutcomeCount[];
}

export function median(values: readonly number[]): number | null {
	if (values.length === 0) return null;
	const sorted = [...values].sort((a, b) => a - b);
	const mid = Math.floor(sorted.length / 2);
	const upper = sorted[mid];
	const lower = sorted[mid - 1];
	if (upper === undefined) return null;
	return sorted.length % 2 === 1 || lower === undefined ? upper : (lower + upper) / 2;
}

// A pull request Nightjar opened, as its Feature's Logbook tells it. A Feature built again on the same branch updates the same pull request, so each url is one.
export interface OpenedPull {
	readonly url: string;
	// when its first draft opened
	readonly at: number;
	// when the `build` Build that opened it began; null when another kind of Build opened it, or no Build of the Logbook holds it
	readonly startedAt: number | null;
	// the dollars its Builds spent, from the ledger; null when no Build of the Logbook holds the draft, so there is no cost to measure
	readonly costUsd: number | null;
}

// Every Logbook, by its Feature: what `everyLogbook` reads.
export type Logbooks = ReadonlyMap<ItemId, readonly LogbookEntry[]>;

const timeOf = (at: string): number | null => {
	const t = Date.parse(at);
	return Number.isNaN(t) ? null : t;
};

const opensDraft = (b: FoldedBuild): boolean => b.entries.some((e) => e.kind === 'pullOpened');

// The pull requests the Logbooks record, as the fold's Builds tell them (src/builds.ts). A draft's time to pull request runs from the start of the `build` Build that opened it. Its cost is that Build's, and the cost of the Builds after it (Feedback rounds, Pull-check fixes, Conflict fixes) up to the next `build` Build or the next Build that opens a draft. A Build that failed before the draft is a Build of its own, so its cost is left out.
export function openedPulls(entries: readonly Entry[], logbooks: Logbooks): OpenedPull[] {
	const every = foldEvery(logbooks, spentFrom(entries), new Map());
	const byUrl = new Map<string, OpenedPull>();
	for (const [feature, book] of logbooks) {
		const builds = every.get(feature) ?? [];
		// a Build's cost is counted once, however many drafts it opened
		const counted = new Set<FoldedBuild>();
		for (const e of book) {
			const at = timeOf(e.at);
			if (e.kind !== 'pullOpened' || at === null) continue;
			const opener = builds.find((b) => b.entries.includes(e));
			let costUsd: number | null = null;
			let startedAt: number | null = null;
			if (opener !== undefined) {
				const i = builds.indexOf(opener);
				startedAt =
					opener.kind === 'build' && opener.startedAt !== null ? timeOf(opener.startedAt) : null;
				const after = builds.slice(i + 1);
				const stop = after.findIndex((b) => b.kind === 'build' || opensDraft(b));
				const group = [opener, ...(stop < 0 ? after : after.slice(0, stop))];
				costUsd = 0;
				for (const b of group) {
					if (counted.has(b)) continue;
					counted.add(b);
					costUsd += b.costUsd;
				}
			}
			const known = byUrl.get(e.url);
			if (known === undefined) {
				byUrl.set(e.url, { url: e.url, at, startedAt, costUsd });
			} else if (costUsd !== null) {
				byUrl.set(e.url, { ...known, costUsd: (known.costUsd ?? 0) + costUsd });
			}
		}
	}
	return [...byUrl.values()];
}

// The pull requests opened in the last `days` of `now`, 30 unless said.
export function withinWindow(
	pulls: readonly OpenedPull[],
	now: Date,
	days: number = MEASURE_DAYS
): OpenedPull[] {
	const since = now.getTime() - days * DAY_MS;
	return pulls.filter((p) => p.at > since && p.at <= now.getTime());
}

function autonomyOf(pulls: readonly OpenedPull[], states: PullStates): Autonomy {
	if (states === null) return { kind: 'unavailable' };
	let merged = 0;
	let autonomous = 0;
	let unread = 0;
	for (const pull of pulls) {
		const state = states.get(pull.url);
		if (state === undefined) {
			unread += 1;
			continue;
		}
		if (!state.merged) continue;
		merged += 1;
		// a commit of a person's is one without a `Factory-` trailer, so a merged pull request with even one counts against; none listed proves nothing
		if (state.commits.length > 0 && state.commits.every((c) => hasTrailer(c.message))) {
			autonomous += 1;
		}
	}
	if (merged === 0) return unread > 0 ? { kind: 'not read' } : { kind: 'none merged' };
	return { kind: 'share', share: autonomous / merged, merged, autonomous };
}

// How well the factory worked in the 30 days up to `now`.
export function measures(o: {
	readonly entries: readonly Entry[];
	readonly logbooks: Logbooks;
	readonly pullStates: PullStates;
	readonly now: Date;
}): Measures {
	const { entries, logbooks, pullStates, now } = o;
	const pulls = withinWindow(openedPulls(entries, logbooks), now);
	const since = now.getTime() - MEASURE_DAYS * DAY_MS;
	const counts = new Map<OutcomeKind, number>();
	for (const e of entries) {
		const at = Date.parse(e.at);
		if (at > since && at <= now.getTime()) {
			const kind = outcomeKind(e);
			counts.set(kind, (counts.get(kind) ?? 0) + 1);
		}
	}
	const times: number[] = [];
	for (const p of pulls) {
		if (p.startedAt !== null) times.push(Math.max(0, p.at - p.startedAt));
	}
	return {
		days: MEASURE_DAYS,
		pulls: pulls.length,
		autonomy: autonomyOf(pulls, pullStates),
		timeToPullMs: median(times),
		costPerPullUsd: median(pulls.flatMap((p) => (p.costUsd === null ? [] : [p.costUsd]))),
		sessions: [...counts]
			.map(([outcome, count]) => ({ outcome, count }))
			.sort((a, b) => b.count - a.count || a.outcome.localeCompare(b.outcome))
	};
}
