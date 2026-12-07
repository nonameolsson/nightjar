// The Builds of one repo (GLOSSARY.md): the pieces of a run's work on a Feature, one row each on the Fleet. `foldBuilds` is the pure fold (ADR 0030) that turns one Feature's Logbook entries, ledger lines and live work into its Builds; `readBuilds` reads what .factory/ already keeps (each Feature's Logbook, the ledger of Sessions, and status.json's Slots and Queue) and never writes it.
import { statSync } from 'node:fs';
import { join } from 'node:path';
import { logsPath } from './coding-agent.js';
import { liveUsd } from './live-cost.js';
import { everyLogbook } from './logbook-reader.js';
import type { LogbookEntry } from './logbook.js';
import { decisionText } from './logbook-text.js';
import { ledgerPath, spends, type Spent } from './ledger.js';
import { DEFAULT_SIGNAL_NAMES, type SignalNames } from './signals.js';
import { STOPPED_BY_A_PERSON } from './standing.js';
import type { FactoryView } from './status-reader.js';
import { featureStart, type Building } from './status.js';
import type { ItemId } from './tracker.js';
import { buildViews, running, titlesOf } from './view-text.js';

// A build from the Go (or a Feature's first draft), a Pull-check fix, a Conflict fix, or a Feedback round: what a request for changes on the draft starts.
export type BuildKind = 'build' | 'pullCheckFix' | 'conflictFix' | 'feedbackRound';

// Where a Build is: waiting for a Slot, in one, or how it ended. Handed back means it ended with needs info or needs a person; Draft opened, that it ended with a draft pull request pushed or updated. Whether the draft merged is the Feature's Standing, never the Build's.
export type BuildState =
	'queued' | 'building' | 'handedBack' | 'draftOpened' | 'failed' | 'stopped';

export interface Build {
	readonly feature: ItemId;
	// the Feature's title where a file says it; null when none does
	readonly title: string | null;
	readonly kind: BuildKind;
	readonly state: BuildState;
	// which Build of the Feature in this repo, counted from 1 in the order they began; a Queued Build is the next
	readonly nth: number;
	// null while Queued
	readonly startedAt: string | null;
	// the milliseconds it ran; null while Queued or Building (count from `startedAt`) and where no file says
	readonly durationMs: number | null;
	// what its Sessions cost
	readonly costUsd: number;
	// the branch its Feature's branch is cut from, where the Logbook names it
	readonly base: string | null;
	// the Feature's branch, where the Logbook names it
	readonly branch: string | null;
	// the latest Tool call of the running Session, else the latest Logbook entry; only while Building
	readonly lastStep: string | null;
	// why it Failed or was Handed back or Stopped, in one line
	readonly reason: string | null;
	// the draft pull request its Feature has by then
	readonly pullUrl: string | null;
	// only while Building: the latest sign of life, which is the latest of a Logbook entry of the Feature, a write to the running Session's Transcript, and the start of the step the Slot is in; null otherwise, and where no file gives a time
	readonly lastActivityAt: string | null;
	// only while Building: what the running work has cost so far, its ended Sessions from the ledger and the Session in flight estimated from its Transcript's token usage (src/live-cost.ts); null otherwise
	readonly sessionUsd: number | null;
	// only while Building: the most the running work may cost, its tries and rounds together, where `BuildsOptions.capOf` gives it; null otherwise
	readonly capUsd: number | null;
}

export interface BuildsOptions {
	// the Features waiting for a Slot, in the order the Queue holds them; the Queue status.json keeps by default
	readonly queue?: readonly { readonly id: ItemId; readonly title?: string }[];
	readonly signals?: SignalNames;
	// what a Session of this step of a Slot may cost; null where the step starts none or its cap is not known. Left out, no Build has a `capUsd`.
	readonly capOf?: (step: Building['step']) => number | null;
}

const oneLine = (text: string) => text.replace(/\s+/g, ' ').trim();

type Ended = 'handedBack' | 'draftOpened' | 'failed' | 'stopped';

// A piece of work as the Logbook shows it, before its Sessions are counted.
interface Piece {
	readonly kind: BuildKind;
	// ms; when it began
	start: number;
	// the entries from its opening to the next piece's for a build or a Feedback round, whose end is a decision of its own; a fix round's one entry
	readonly entries: LogbookEntry[];
	// a fix round's end, which its one Logbook entry says
	ended?: { state: Ended; at: string; reason: string | null };
	// how long its Session ran, where the ledger says
	durationMs?: number;
	base: string | null;
	branch: string | null;
	pullUrl: string | null;
}

const FIX_FAULT = /^in (?:a )?(Pull-check fix|Conflict fix)\b/;

// Whether a Logbook decision is where a Build begins (a build or a Feedback round) or, for a fix round, is the one that records it. The Logbook page numbers its decisions that open a Build as `nth` does, so a row of the Fleet opens at its Build.
export const opensBuild = (e: LogbookEntry): boolean =>
	e.kind === 'buildStarted' ||
	e.kind === 'pullFix' ||
	e.kind === 'conflictFix' ||
	(e.kind === 'fault' && FIX_FAULT.test(e.place));

// The state a fix round's `end` leaves: a push is a Draft opened (the draft is as the round left it); giving up hands the Feature to a person; a push that faulted is a failure; anything else stopped it short of a push.
function fixEnd(
	e: Extract<LogbookEntry, { kind: 'pullFix' | 'conflictFix' }>
): NonNullable<Piece['ended']> {
	const why = e.why === undefined || e.why === '' ? null : oneLine(e.why);
	switch (e.end) {
		case 'pushed':
			return { state: 'draftOpened', at: e.at, reason: null };
		case 'gaveUp':
			return { state: 'handedBack', at: e.at, reason: why };
		case 'faulted':
			return { state: 'failed', at: e.at, reason: why };
		case 'paused':
			return { state: 'stopped', at: e.at, reason: why === null ? 'paused' : `paused: ${why}` };
		case 'diverged':
			return { state: 'stopped', at: e.at, reason: 'a person pushed first' };
		case 'stopped':
			return { state: 'stopped', at: e.at, reason: STOPPED_BY_A_PERSON };
	}
}

// When a fix round's Session began: the ledger line of the round's Session that was recorded last before the round's entry, less how long it ran. A round that merged with no Session has none, and begins when it ends.
function fixSession(
	e: Extract<LogbookEntry, { kind: 'pullFix' | 'conflictFix' }>,
	spent: readonly Spent[]
): { start: number; durationMs?: number } {
	const end = Date.parse(e.at);
	const step = e.kind === 'pullFix' ? 'pullChecks' : 'conflicts';
	const line = spent.findLast(
		(s) => s.step === step && s.session === e.session && s.at <= end + 2000
	);
	if (line === undefined || line.durationMs === undefined) return { start: end };
	return { start: line.at - line.durationMs, durationMs: line.durationMs };
}

// A Feature's pieces of work, in the order its Logbook shows them.
function piecesOf(entries: readonly LogbookEntry[], spent: readonly Spent[]): Piece[] {
	const pieces: Piece[] = [];
	// the build or Feedback round that collects decisions until the next piece begins
	let open: Piece | null = null;
	let base: string | null = null;
	let branch: string | null = null;
	let pullUrl: string | null = null;
	const added = (kind: BuildKind, start: number): Piece => {
		const piece: Piece = { kind, start, entries: [], base, branch, pullUrl };
		pieces.push(piece);
		return piece;
	};
	for (const e of entries) {
		if (e.kind === 'buildStarted') {
			base = e.base ?? base;
			branch = e.branch;
			open = added(e.by === 'go' ? 'build' : 'feedbackRound', Date.parse(e.at));
			open.entries.push(e);
		} else if (e.kind === 'pullFix' || e.kind === 'conflictFix') {
			const piece = added(e.kind === 'pullFix' ? 'pullCheckFix' : 'conflictFix', 0);
			const began = fixSession(e, spent);
			piece.start = began.start;
			if (began.durationMs !== undefined) piece.durationMs = began.durationMs;
			piece.ended = fixEnd(e);
			piece.entries.push(e);
			open = null;
		} else if (e.kind === 'fault' && FIX_FAULT.test(e.place)) {
			// a fix round that faulted in its Session writes no entry of its own
			const fix = FIX_FAULT.exec(e.place)?.[1] === 'Conflict fix' ? 'conflictFix' : 'pullCheckFix';
			const piece = added(fix, Date.parse(e.at));
			piece.ended = { state: 'failed', at: e.at, reason: oneLine(e.why) };
			piece.entries.push(e);
			open = null;
		} else if (open !== null) {
			if (e.kind === 'pullOpened') {
				pullUrl = e.url;
				open.pullUrl = e.url;
			}
			open.entries.push(e);
		}
	}
	return pieces;
}

// How a build or a Feedback round ended, from its decisions: a fault is a failure; a Session or round a person stopped is stopped; else the last of a draft pull request, a hand-over to a person and a pause. Null when none of them is there yet.
function endOf(piece: Piece): NonNullable<Piece['ended']> | null {
	const fault = piece.entries.findLast((e) => e.kind === 'fault');
	if (fault?.kind === 'fault') return { state: 'failed', at: fault.at, reason: oneLine(fault.why) };
	const stopped = piece.entries.findLast(
		(e) =>
			e.kind === 'stopped' ||
			(e.kind === 'thrownAway' && e.why === STOPPED_BY_A_PERSON) ||
			(e.kind === 'feedbackRound' && e.end === 'stopped')
	);
	if (stopped !== undefined)
		return { state: 'stopped', at: stopped.at, reason: STOPPED_BY_A_PERSON };
	const last = piece.entries.findLast(
		(e) => e.kind === 'pullOpened' || e.kind === 'handed' || e.kind === 'paused'
	);
	if (last === undefined) return null;
	switch (last.kind) {
		case 'pullOpened':
			return { state: 'draftOpened', at: last.at, reason: null };
		case 'handed':
			return { state: 'handedBack', at: last.at, reason: oneLine(last.why) };
		case 'paused':
			return { state: 'stopped', at: last.at, reason: `paused: ${oneLine(last.why)}` };
		default:
			return null;
	}
}

// What the Fleet shows of a Build in flight: the running Session's latest Tool call, else the Feature's latest Logbook entry.
function lastStepOf(
	lastCall: string | null | undefined,
	entries: readonly LogbookEntry[],
	signals: SignalNames
): string | null {
	if (lastCall !== null && lastCall !== undefined && oneLine(lastCall) !== '')
		return oneLine(lastCall);
	const entry = entries.at(-1);
	return entry === undefined ? null : oneLine(decisionText(entry, signals).line);
}

// When a Build in a Slot last showed life: the latest of its Feature's Logbook entries, the write time of the running Session's Transcript, and the start of the step. A file that is not there gives no time; null when none does.
function lastActivity(
	root: string,
	slot: Building,
	entries: readonly LogbookEntry[]
): string | null {
	const times = [Date.parse(slot.startedAt), ...entries.map((e) => Date.parse(e.at))];
	if (slot.session !== null) {
		try {
			times.push(statSync(join(logsPath(root), `${slot.session}.jsonl`)).mtimeMs);
		} catch {
			// no Transcript written yet
		}
	}
	const known = times.filter((t) => !Number.isNaN(t));
	return known.length === 0 ? null : new Date(Math.max(...known)).toISOString();
}

// What the running work has cost so far: a Ticket's own ended Sessions since the Feature began (its cap holds across its tries, Quick and fix rounds, each a step of its own), else the ended Sessions since the step began, and the running Session's spend as its Transcript estimates it (src/live-cost.ts), which the ledger learns only when it ends. The running Session's own ledger line is left out, so a Session that just ended is not counted twice.
function workUsd(root: string, slot: Building, own: readonly Spent[]): number {
	const since = Date.parse(slot.ticket === null ? slot.startedAt : featureStart(slot));
	const ended = own
		.filter((s) => s.at >= since && (slot.ticket === null || s.ticket === slot.ticket))
		.filter((s) => s.session !== slot.session)
		.reduce((sum, s) => sum + s.costUsd, 0);
	const running =
		slot.session === null ? 0 : liveUsd(join(logsPath(root), `${slot.session}.jsonl`));
	return ended + running;
}

const kindOfStep = (step: string): BuildKind => {
	if (step === 'pullChecks') return 'pullCheckFix';
	if (step === 'conflicts') return 'conflictFix';
	return step === 'feedback' ? 'feedbackRound' : 'build';
};

// The Queued Builds of a repo whose own files are not read (its folder is gone, it cannot be read, or it was never fetched): the Features the Tracker holds for it, each the next Build, of which nothing else is known.
export function queuedOnly(queue: NonNullable<BuildsOptions['queue']>): Build[] {
	return queue.map((q) => ({
		feature: q.id,
		title: q.title ?? null,
		kind: 'build',
		state: 'queued',
		nth: 1,
		startedAt: null,
		durationMs: null,
		costUsd: 0,
		base: null,
		branch: null,
		lastStep: null,
		reason: null,
		pullUrl: null,
		lastActivityAt: null,
		sessionUsd: null,
		capUsd: null
	}));
}

// What the fold takes of one Feature: its Logbook entries and its ledger lines, in the order they were written, and the work a live process holds it for, where one does.
export interface FeatureRecord {
	readonly entries: readonly LogbookEntry[];
	readonly lines: readonly Spent[];
	// the kind of work a live process holds the Feature for and when that work began (the Slot's, from status.json); null when no live process holds it
	readonly alive: { readonly kind: BuildKind; readonly startedAt: string } | null;
}

// One Build of a Feature as the fold gives it: what `/run`'s Build carries of how it ran and ended, and the Logbook entries and ledger lines that are its own. Which Feature, its title, its `nth` and what only a Slot's files say are the caller's to add.
export interface FoldedBuild {
	readonly kind: BuildKind;
	// never `queued`: the Queue is the caller's
	readonly state: Exclude<BuildState, 'queued'>;
	// null where no entry gives a time
	readonly startedAt: string | null;
	// the milliseconds it ran; null while Building and where no file says
	readonly durationMs: number | null;
	readonly costUsd: number;
	readonly reason: string | null;
	readonly base: string | null;
	readonly branch: string | null;
	readonly pullUrl: string | null;
	// the Logbook entries it holds: a build's or Feedback round's from its `buildStarted` up to the next Build's opening, a fix round's one entry; none for the Slot's work the Logbook has not recorded yet
	readonly entries: readonly LogbookEntry[];
	// the ledger lines of its Sessions: those from its start up to the next Build's
	readonly lines: readonly Spent[];
}

// The fold (ADR 0030): one Feature's Builds, in the order they began, from its Logbook entries, its ledger lines and whether a live process holds it. It reads no file. The last Build is Building while a live process holds the Feature.
export function foldBuilds(feature: FeatureRecord): FoldedBuild[] {
	const { entries, lines: own, alive } = feature;
	const pieces = piecesOf(entries, own);
	// The live work is the last piece when that is a build or a Feedback round, which the Logbook opens when it begins. A Pull-check fix or a Conflict fix writes its entry only when it ends, so one in a Slot is not among the pieces yet; nor is a build of a Logbook that did not record its start.
	const last = pieces.at(-1);
	const kind = alive?.kind ?? null;
	const inLast =
		(kind === 'build' || kind === 'feedbackRound') &&
		(last?.kind === 'build' || last?.kind === 'feedbackRound') &&
		last.ended === undefined;
	if (alive !== null && !inLast) {
		pieces.push({
			kind: alive.kind,
			start: Date.parse(alive.startedAt),
			entries: [],
			base: last?.base ?? null,
			branch: last?.branch ?? null,
			pullUrl: last?.pullUrl ?? null
		});
	}
	return pieces.map((piece, i) => {
		const next = pieces[i + 1]?.start;
		const until = next === undefined || next < piece.start ? Number.POSITIVE_INFINITY : next;
		const lines = own.filter((s) => s.at >= piece.start && s.at < until);
		const ended = piece.ended ?? endOf(piece);
		const live = alive !== null && i === pieces.length - 1;
		let state: FoldedBuild['state'];
		let reason: string | null = null;
		let durationMs: number | null;
		if (live) {
			// no duration while it runs: a client counts from `startedAt`, and a view that changed with the clock would never settle
			state = 'building';
			durationMs = null;
		} else {
			const person = lines.some((s) => s.outcome.includes(STOPPED_BY_A_PERSON));
			if (ended !== null) {
				state = ended.state;
				reason = ended.reason;
			} else if (person) {
				state = 'stopped';
				reason = STOPPED_BY_A_PERSON;
			} else {
				// the run stopped before the Build ended
				state = 'stopped';
				reason = 'the run ended before it did';
			}
			const lastLine = lines.at(-1)?.at;
			const endAt =
				ended === null ? (lastLine ?? piece.start) : Math.max(Date.parse(ended.at), lastLine ?? 0);
			durationMs =
				piece.durationMs ?? (Number.isNaN(piece.start) ? null : Math.max(0, endAt - piece.start));
		}
		return {
			kind: piece.kind,
			state,
			startedAt: Number.isNaN(piece.start) ? null : new Date(piece.start).toISOString(),
			durationMs,
			costUsd: lines.reduce((sum, s) => sum + s.costUsd, 0),
			reason,
			base: piece.base,
			branch: piece.branch,
			pullUrl: piece.pullUrl,
			entries: piece.entries,
			lines
		};
	});
}

// The Builds of the repo at `root`: those that ended or are in a Slot (each Feature's Logbook, its ledger lines and its Slot, through `foldBuilds`), then those Queued (the Features waiting for a Slot). A Feature's Builds are numbered in the order they began. The order of the rows is the page's to choose.
export function readBuilds(root: string, view: FactoryView, o: BuildsOptions): Build[] {
	const signals = o.signals ?? DEFAULT_SIGNAL_NAMES;
	const books = everyLogbook(root);
	const spent = spends(ledgerPath(root));
	const titles = titlesOf(view);
	const slots = new Map((running(view) ? buildViews(view) : []).map((b) => [b.build.feature, b]));
	const found: Build[] = [];
	const features = new Set<ItemId>([...books.keys(), ...slots.keys()]);
	for (const feature of features) {
		const entries = books.get(feature) ?? [];
		const own = spent.filter((s) => s.feature === feature);
		const slot = slots.get(feature);
		const alive =
			slot === undefined
				? null
				: { kind: kindOfStep(slot.build.step), startedAt: featureStart(slot.build) };
		const folded = foldBuilds({ entries, lines: own, alive });
		folded.forEach((b, i) => {
			const live = slot !== undefined && i === folded.length - 1;
			found.push({
				feature,
				title: titles.get(feature) ?? null,
				kind: b.kind,
				state: b.state,
				nth: i + 1,
				startedAt: b.startedAt,
				durationMs: b.durationMs,
				costUsd: b.costUsd,
				base: b.base,
				branch: b.branch,
				lastStep: live ? lastStepOf(slot.lastCall, entries, signals) : null,
				reason: b.reason,
				pullUrl: b.pullUrl,
				lastActivityAt: live ? lastActivity(root, slot.build, entries) : null,
				sessionUsd: live ? workUsd(root, slot.build, own) : null,
				capUsd: live ? (o.capOf?.(slot.build.step) ?? null) : null
			});
		});
	}
	const counted = (feature: ItemId) => found.filter((b) => b.feature === feature).length;
	const queued = (o.queue ?? view.status?.queue ?? []).filter((q) => !slots.has(q.id));
	for (const q of queued) {
		const last = found.findLast((b) => b.feature === q.id);
		found.push({
			feature: q.id,
			title: q.title ?? titles.get(q.id) ?? null,
			kind: 'build',
			state: 'queued',
			nth: counted(q.id) + 1,
			startedAt: null,
			durationMs: null,
			costUsd: 0,
			base: last?.base ?? null,
			branch: last?.branch ?? null,
			lastStep: null,
			reason: null,
			pullUrl: last?.pullUrl ?? null,
			lastActivityAt: null,
			sessionUsd: null,
			capUsd: null
		});
	}
	return found;
}
