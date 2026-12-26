// The Measures tab's Retros section: for each Retro whose Feature's pull request merged, five counted numbers of the Builds started in the 30 days before the merge and of those started after it. A pure function of the Retros' records, the Logbooks, the ledger and what the Code host said of the pull requests; it reads and sends nothing.
import type { LogbookEntry } from './logbook.js';
import { MEASURE_DAYS, type Logbooks, type PullStates } from './measures.js';
import type { RetroRecord } from './prompt.js';
import { hasTrailer } from './publish.js';
import { isFailure } from './retro.js';
import { mergeOf } from './retro-help.js';
import { reviewIssuesIn } from './retro-logbook.js';
import type { Entry } from './spend.js';
import type { ItemId } from './tracker.js';

// A side with fewer Builds than this shows its counts, never a share or a rate: one Build more or less would swing them further than the Retro did.
export const FEWEST_BUILDS = 5;

const DAY_MS = 86_400_000;

// What the Builds started on one side of a merge did.
export interface RetroSide {
	// ISO: after `from`, up to and with `to`
	readonly from: string;
	readonly to: string;
	readonly builds: number;
	// their Sessions, and of them those that failed or handed their work back
	readonly sessions: number;
	readonly failed: number;
	// the Tickets they started, and their Fix and Quick rounds
	readonly tickets: number;
	readonly fixRounds: number;
	// the issues their Reviews raised, each once per Build, by axis; `noAxis` are those of a Review from before it had axes
	readonly spec: number;
	readonly standards: number;
	readonly noAxis: number;
	readonly reviewRounds: number;
	// their pull requests the Code host says merged, and the commits on them with no `Factory-` trailer
	readonly merged: number;
	readonly personCommits: number;
}

// A Retro whose Feature's pull request merged after the Retro ran.
export interface MergedRetro {
	readonly retro: string;
	readonly feature: ItemId;
	// the Feature's title as the page knows it, null when it knows none
	readonly title: string | null;
	readonly url: string;
	// ISO
	readonly mergedAt: string;
	readonly before: RetroSide;
	readonly after: RetroSide;
	// the after side has had fewer than MEASURE_DAYS
	readonly soFar: boolean;
}

// A Retro that proposed a Feature no Feature is linked to: made without its file, or not made yet.
export interface UnlinkedRetro {
	readonly retro: string;
	// when it ran, ISO
	readonly at: string;
	// its Feature file, from the repo's root
	readonly plan: string | null;
}

export interface RetroMeasures {
	// the newest merge first; null when the Code host cannot say which pull requests merged
	readonly merged: readonly MergedRetro[] | null;
	// the newest first
	readonly unlinked: readonly UnlinkedRetro[];
}

const timeOf = (at: string): number | null => {
	const t = Date.parse(at);
	return Number.isNaN(t) ? null : t;
};

// One Build as a Logbook records it: from its `buildStarted` to the next one.
interface LoggedBuild {
	readonly feature: ItemId;
	readonly start: number;
	readonly end: number;
	readonly entries: readonly LogbookEntry[];
}

function loggedBuilds(books: Logbooks): LoggedBuild[] {
	const found: LoggedBuild[] = [];
	for (const [feature, book] of books) {
		const starts = book.flatMap((e, i) => {
			const t = timeOf(e.at);
			return e.kind === 'buildStarted' && t !== null ? [{ i, t }] : [];
		});
		starts.forEach(({ i, t }, n) => {
			const next = starts[n + 1];
			found.push({
				feature,
				start: t,
				end: next?.t ?? Infinity,
				entries: book.slice(i, next?.i ?? book.length)
			});
		});
	}
	return found;
}

// The ledger's lines by Feature, each with its time: parsed once, as every side of every Retro asks for them
type Timed = ReadonlyMap<ItemId, readonly { readonly e: Entry; readonly t: number }[]>;

function timed(entries: readonly Entry[]): Timed {
	const found = new Map<ItemId, { e: Entry; t: number }[]>();
	for (const e of entries) {
		const t = timeOf(e.at);
		if (t === null) continue;
		const lines = found.get(e.feature);
		if (lines === undefined) found.set(e.feature, [{ e, t }]);
		else lines.push({ e, t });
	}
	return found;
}

const EVER = { from: -Infinity, to: Infinity };

function sideOf(
	builds: readonly LoggedBuild[],
	entries: Timed,
	states: NonNullable<PullStates>,
	from: number,
	to: number
): RetroSide {
	const mine = builds.filter((b) => b.start > from && b.start <= to);
	let sessions = 0;
	let failed = 0;
	let fixRounds = 0;
	let reviewRounds = 0;
	let tickets = 0;
	let spec = 0;
	let standards = 0;
	let noAxis = 0;
	const urls = new Set<string>();
	for (const b of mine) {
		for (const { e, t } of entries.get(b.feature) ?? []) {
			if (t <= b.start || t > b.end) continue;
			sessions += 1;
			if (isFailure(e)) failed += 1;
			if (e.step === 'fix' || e.step === 'quick') fixRounds += 1;
			if (e.step === 'reviewRound') reviewRounds += 1;
		}
		// a Ticket started again in the same Build is still one Ticket
		const started = b.entries.filter((e) => e.kind === 'ticketStarted');
		tickets += new Set(started.map((e, i) => e.ticket ?? `#${String(i)}`)).size;
		for (const issue of reviewIssuesIn(new Map([[b.feature, b.entries]]), EVER)) {
			if (issue.axis === 'spec') spec += 1;
			else if (issue.axis === 'standards') standards += 1;
			else noAxis += 1;
		}
		for (const e of b.entries) if (e.kind === 'pullOpened') urls.add(e.url);
	}
	let merged = 0;
	let personCommits = 0;
	for (const url of urls) {
		const state = states.get(url);
		if (state?.merged !== true) continue;
		merged += 1;
		personCommits += state.commits.filter((c) => !hasTrailer(c.message)).length;
	}
	return {
		from: new Date(from).toISOString(),
		to: new Date(to).toISOString(),
		builds: mine.length,
		sessions,
		failed,
		tickets,
		fixRounds,
		spec,
		standards,
		noAxis,
		reviewRounds,
		merged,
		personCommits
	};
}

// Each Retro whose Feature's pull request merged after it ran (its record, the Feature id in it, that Feature's `pullOpened` urls, the first to merge), its Builds the 30 days before the merge and after it; and each Retro that proposed a Feature none is linked to.
export function retroMeasures(o: {
	readonly records: readonly { readonly name: string; readonly record: RetroRecord }[];
	readonly logbooks: Logbooks;
	readonly entries: readonly Entry[];
	readonly pullStates: PullStates;
	readonly now: Date;
	// each Feature's title as the page knows it
	readonly titles?: ReadonlyMap<ItemId, string>;
}): RetroMeasures {
	const { records, logbooks, pullStates: states, now } = o;
	const unlinked = records
		.filter(({ record }) => record.outcome === 'proposed' && record.feature === undefined)
		.map(({ name, record }) => ({ retro: name, at: record.at, plan: record.plan ?? null }))
		.sort((a, b) => (timeOf(b.at) ?? 0) - (timeOf(a.at) ?? 0));
	if (states === null) return { merged: null, unlinked };
	const span = MEASURE_DAYS * DAY_MS;
	const until = now.getTime();
	const builds = loggedBuilds(logbooks);
	const entries = timed(o.entries);
	const merged: MergedRetro[] = [];
	for (const { name, record } of records) {
		const ran = timeOf(record.at);
		if (ran === null || record.feature === undefined) continue;
		const merge = mergeOf(logbooks.get(record.feature) ?? [], states, ran, until);
		const at = merge === null ? null : timeOf(merge.mergedAt);
		if (merge === null || at === null) continue;
		merged.push({
			retro: name,
			feature: record.feature,
			title: o.titles?.get(record.feature) ?? null,
			url: merge.url,
			mergedAt: merge.mergedAt,
			before: sideOf(builds, entries, states, at - span, at),
			after: sideOf(builds, entries, states, at, Math.min(at + span, until)),
			soFar: until < at + span
		});
	}
	merged.sort((a, b) => (timeOf(b.mergedAt) ?? 0) - (timeOf(a.mergedAt) ?? 0));
	return { merged, unlinked };
}
