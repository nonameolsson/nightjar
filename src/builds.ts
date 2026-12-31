// The Builds of one repo (GLOSSARY.md): the pieces of a run's work on a Feature, one row each on the Fleet. `foldBuilds` is the pure fold (ADR 0030) that turns one Feature's Logbook entries, ledger lines and live work into its Builds, each ended by the one rule GLOSSARY.md gives under Build; `readBuilds` reads what .factory/ already keeps (each Feature's Logbook, the ledger of Sessions, and status.json's Slots and Queue) and never writes it.
import { statSync } from 'node:fs';
import { join } from 'node:path';
import { logsPath } from './coding-agent.js';
import type { ConflictFixEnd } from './conflict-work.js';
import { forgetLogsExcept, liveUsd } from './live-cost.js';
import { handedReviewOf } from './handed-review.js';
import { everyLogbook, type LogbookEntry } from './logbook.js';
import { decisionText } from './logbook-text.js';
import { ledgerPath, spends, type Spent } from './ledger.js';
import { saysBranchMoved } from './next-step.js';
import { sessionEndOf } from './spend.js';
import { DEFAULT_SIGNAL_NAMES, type SignalNames } from './signals.js';
import { STOPPED_BY, STOPPED_BY_A_PERSON } from './standing.js';
import { stepStandings, stepsEndedIn } from './step-standing.js';
import type { FactoryView } from './status-reader.js';
import { stepsOf } from './cause.js';
import type { Cause, CheckWait, HandBackStep, HandedReview } from './status-shape.js';
import { featureStart, type Building } from './status.js';
import type { ItemId } from './tracker.js';
import { buildViews, running, titlesOf } from './view-text.js';

// A build from the Go (or a Feature's first draft), a Pull-check fix, a Conflict fix, or a Feedback round: what a request for changes on the draft starts.
export type BuildKind = 'build' | 'pullCheckFix' | 'conflictFix' | 'feedbackRound';

// Where a Build is: waiting for a Slot, in one, or how it ended (GLOSSARY.md: Build). Handed back means it ended with needs info or needs a person, or a person pushed to its branch first; Draft opened, that it ended with a draft pull request pushed or updated; Stopped, that a person stopped it, or merged its pull request or closed its Feature while it ran; Paused, that a Pause ended it. Whether the draft merged is the Feature's Standing, never the Build's.
export type BuildState =
	'queued' | 'building' | 'handedBack' | 'draftOpened' | 'failed' | 'stopped' | 'paused';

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
	// of `costUsd`, what Conflict fix Sessions cost, and how the Conflict fix that ran in it ended: what `conflictWork` reads
	readonly conflictUsd?: number;
	readonly conflictFix?: ConflictFixEnd;
	// set on a Conflict fix that left its Feature's hand-back as it was (`FoldedBuild.besideHandBack`)
	readonly besideHandBack?: true;
	// the branch its Feature's branch is cut from, where the Logbook names it
	readonly base: string | null;
	// the Feature's branch, where the Logbook names it
	readonly branch: string | null;
	// the latest Tool call of the running Session, else the latest Logbook entry; only while Building
	readonly lastStep: string | null;
	// why it Failed, was Handed back, Stopped or Paused, in one line
	readonly reason: string | null;
	// set on a Failed Build whose fault its Logbook marks as one that goes away by itself (GLOSSARY.md: Passing fault), which no change to the repo prevents
	readonly passingFault?: true;
	// set on a Build handed back for its Review whose hand-back recorded what the Review left: its Open issues, the Review rounds it used, the draft's head commit and what its Review cost; absent in a Logbook from before it did
	readonly handed?: HandedReview;
	// why it was handed to a person (GLOSSARY.md: Cause), where the entry that ended it recorded one; `stranded` for a Build whose run ended without an outcome
	readonly cause?: Cause;
	// set wherever `cause` is: every move its hand-back asks of a person, in order, the first of Cause `cause` (`FoldedBuild.handBackSteps`)
	readonly handBackSteps?: readonly HandBackStep[];
	// the draft pull request its Feature has by then
	readonly pullUrl: string | null;
	// set on a Failed or Handed back Build whose entries name a Session, one no entry ended included: the Session it ended in and the kind of work it was (`FoldedBuild.endSession`), whose Transcript says where it went wrong (`readEndedIn`, src/logbook-reader.ts); the Fleet reads that on drawing, not here
	readonly endSession?: FoldedBuild['endSession'];
	// only while Building: the latest sign of life, which is the latest of a Logbook entry of the Feature, a write to the running Session's Transcript, the start of the step the Slot is in, and the end of its last wait to run a command; null otherwise, and where no file gives a time
	readonly lastActivityAt: string | null;
	// only while Building and waiting to run a command: what it waits for, which keeps it from being Stuck
	readonly wait?: CheckWait;
	// only while Building: what the running work has cost so far, its ended Sessions from the ledger and the Session in flight estimated from its Transcript's token usage (src/live-cost.ts); null otherwise
	readonly sessionUsd: number | null;
	// only while Building, and only once it costs anything: what the Session in flight has cost so far, estimated from its Transcript, which `costUsd` does not hold until its ledger line is written
	readonly inFlightUsd?: number;
	// only while Building: the most the running work may cost, its tries and rounds together, where `BuildsOptions.capOf` gives it; null otherwise
	readonly capUsd: number | null;
	// only while Building with a Workflow: its Steps in the order a build runs them, each with how it stands
	readonly steps?: readonly StepStanding[];
}

export type StepStanding = ReturnType<typeof stepStandings>[number];

export interface BuildsOptions {
	// the Features waiting for a Slot, in the order the Queue holds them; the Queue status.json keeps by default
	readonly queue?: readonly { readonly id: ItemId; readonly title?: string }[];
	readonly signals?: SignalNames;
	// what a Session of this step of a Slot may cost; null where the step starts none or its cap is not known. Left out, no Build has a `capUsd`.
	readonly capOf?: (step: Building['step']) => number | null;
}

const oneLine = (text: string) => text.replace(/\s+/g, ' ').trim();

// How a Build that ended ended, when, and why in one line.
interface End {
	readonly state: Exclude<BuildState, 'queued' | 'building'>;
	readonly at: string;
	readonly reason: string | null;
	// set on a failure whose fault the Logbook marks as passing
	readonly passing?: true;
	// set on a hand-back that recorded what the Review left
	readonly handed?: HandedReview;
	// the Logbook entry that gave the end; absent for a Stop and for an end no entry gave
	readonly entry?: LogbookEntry;
	// the Cause the entry that ended it recorded, where it recorded one
	readonly cause?: Cause;
	// the Hand-back steps a `handed` entry recorded, where it recorded them
	readonly steps?: readonly HandBackStep[];
}

type FixKind = 'pullCheckFix' | 'conflictFix';
type FixEntry = Extract<LogbookEntry, { kind: 'pullFix' | 'conflictFix' }>;
type FaultEntry = Extract<LogbookEntry, { kind: 'fault' }>;

// A piece of work as the Logbook shows it, before its Sessions are counted.
interface Piece {
	readonly kind: BuildKind;
	// ms; when it began
	readonly start: number;
	// the entry that opened it: a `buildStarted`, a fix round's own entry, or the fault of a fix round that wrote none; null for the Slot's work the Logbook has not recorded yet
	readonly opener: LogbookEntry | null;
	// a build's or Feedback round's entries from its opening to the next piece's; a fix round's entries from its Session's start to its own entry, and the fault its push ended on or the hand-back for the Tripwires it left
	readonly entries: LogbookEntry[];
	// how long a fix round's Session ran, where the ledger says
	readonly durationMs?: number;
	readonly base: string | null;
	readonly branch: string | null;
	pullUrl: string | null;
}

// The words of a fix's fault before a fault kept its `where`; read only for such entries
const FIX_FAULT = /^in (?:a )?(Pull-check fix|Conflict fix)\b/;

// The fix a fault happened in: from its `where`, or, in an entry logged before it had one, from its sentence. Null for a fault in a build or a Feedback round.
function fixOfFault(e: FaultEntry): FixKind | null {
	if (e.where !== undefined) {
		if (e.where.kind === 'pullFix') return 'pullCheckFix';
		return e.where.kind === 'conflictFix' ? 'conflictFix' : null;
	}
	const named = FIX_FAULT.exec(e.place)?.[1];
	if (named === undefined) return null;
	return named === 'Conflict fix' ? 'conflictFix' : 'pullCheckFix';
}

// Whether a Conflict fix's fault came after its round was counted. One before it, as when the worktree would not open, stopped a pass that ran no fix. An entry from before a fault had its `where` says the round in its sentence.
const faultedInRound = (e: FaultEntry): boolean =>
	e.where === undefined
		? /^in Conflict fix \d/.test(e.place)
		: e.where.kind === 'conflictFix' && e.where.round !== null;

// What a piece says of the Conflict fix that ran in it, for `conflictWork`; undefined where none ran, and for a fault that followed the fix's own entry (the pull request's body could not be written after the push, say), as the piece before is that fix.
function conflictFixIn(piece: Piece, before: Piece | undefined): ConflictFixEnd | undefined {
	const e = piece.opener;
	if (e?.kind === 'conflictFix') return { gaveUp: e.end === 'gaveUp', conflicting: e.conflicting };
	if (piece.kind !== 'conflictFix' || e?.kind !== 'fault' || !faultedInRound(e)) return undefined;
	const told = before?.opener;
	if (told?.kind === 'conflictFix' && told.session !== undefined && told.session === e.session)
		return undefined;
	return { gaveUp: false, conflicting: [] };
}

// Whether a piece is a Conflict fix that left its Feature's hand-back as it was. One that gave up wrote a hand-back that holds the earlier steps too, so it stands in that one's place.
const leftHandBack = ({ kind, opener, entries }: Piece): boolean =>
	kind === 'conflictFix' &&
	opener?.whileHandedBack === true &&
	!entries.some((e) => e.kind === 'handed');

const fixKindOf = (e: FixEntry): FixKind => (e.kind === 'pullFix' ? 'pullCheckFix' : 'conflictFix');

// The ledger step a fix's Sessions are logged under
const FIX_STEPS: Readonly<Record<FixKind, Spent['step']>> = {
	pullCheckFix: 'pullChecks',
	conflictFix: 'conflicts'
};

// The kind of Build a ledger line's step belongs to: a fix's own, else a build's or a Feedback round's.
const fitsStep = (kind: BuildKind, step: Spent['step']): boolean => {
	if (step === 'pullChecks') return kind === 'pullCheckFix';
	if (step === 'conflicts') return kind === 'conflictFix';
	return kind === 'build' || kind === 'feedbackRound';
};

// When a fix round's Session began: the ledger line of the round's Session that was recorded last before the round's entry, less how long it ran. A round that merged with no Session has none, and begins when it ends.
function fixSession(
	kind: FixKind,
	e: LogbookEntry,
	lines: readonly Spent[]
): { start: number; durationMs?: number } {
	const end = Date.parse(e.at);
	const line = lines.findLast(
		(s) => s.step === FIX_STEPS[kind] && s.session === e.session && s.at <= end + 2000
	);
	if (line === undefined || line.durationMs === undefined) return { start: end };
	return { start: line.at - line.durationMs, durationMs: line.durationMs };
}

// Whether a fix fault is the one a round's push ended on, which the round's own entry, just before it, already names as `faulted`: it is part of that round, not a round of its own.
function faultOfPush(last: Piece | undefined, kind: FixKind, e: FaultEntry): boolean {
	const fix = last?.opener;
	if (last?.kind !== kind || (fix?.kind !== 'pullFix' && fix?.kind !== 'conflictFix')) return false;
	if (fix.end !== 'faulted' || last.entries.at(-1) !== fix) return false;
	return fix.session === undefined || e.session === undefined || fix.session === e.session;
}

// A Feature's pieces of work, in the order its Logbook shows them. A build or a Feedback round opens at its `buildStarted` (its kind from `by`) and takes every entry up to the next piece's opening, a Feedback round's entry inside it too. A fix round is its own entry, or the fault of one that wrote none; the entries its round wrote before it (what it threw away, a Stop) come over from the piece before, and the hand-back for the Tripwires a round's push left is the round's too.
function piecesOf(entries: readonly LogbookEntry[], lines: readonly Spent[]): Piece[] {
	const pieces: Piece[] = [];
	// the build or Feedback round that collects entries until the next piece begins
	let open: Piece | null = null;
	let base: string | null = null;
	let branch: string | null = null;
	let pullUrl: string | null = null;
	const fixRound = (kind: FixKind, e: LogbookEntry) => {
		const began = fixSession(kind, e, lines);
		// what the round wrote from its Session's start on is its own, never the piece before's
		const moved: LogbookEntry[] = [];
		while (open !== null) {
			const tail = open.entries.at(-1);
			if (
				tail === undefined ||
				tail === open.opener ||
				tail.kind === 'pullOpened' ||
				Date.parse(tail.at) < began.start
			)
				break;
			moved.unshift(tail);
			open.entries.pop();
		}
		pieces.push({
			kind,
			start: began.start,
			opener: e,
			entries: [...moved, e],
			...(began.durationMs === undefined ? {} : { durationMs: began.durationMs }),
			base,
			branch,
			pullUrl
		});
		open = null;
	};
	for (const e of entries) {
		const faultFix = e.kind === 'fault' ? fixOfFault(e) : null;
		if (e.kind === 'buildStarted') {
			base = e.base ?? base;
			branch = e.branch;
			open = {
				kind: e.by === 'go' ? 'build' : 'feedbackRound',
				start: Date.parse(e.at),
				opener: e,
				entries: [e],
				base,
				branch,
				pullUrl
			};
			pieces.push(open);
		} else if (e.kind === 'pullFix' || e.kind === 'conflictFix') {
			fixRound(fixKindOf(e), e);
		} else if (e.kind === 'fault' && faultFix !== null) {
			const last = pieces.at(-1);
			if (open === null && last !== undefined && faultOfPush(last, faultFix, e))
				last.entries.push(e);
			// a fix round that faulted in its Session writes no entry of its own
			else fixRound(faultFix, e);
		} else if (
			open === null &&
			e.kind === 'handed' &&
			(e.cause === 'tripwire' || e.whileHandedBack === true)
		) {
			// a fix that pushed and then handed the Feature over for the Tripwires its push left: the hand-back is how the round ended, and its steps are what the page takes a Keep or Undo on. One made while the Feature was handed back keeps its hand-back however it ended, as that holds the earlier steps too (docs/adr/1601)
			const last = pieces.at(-1);
			const fix = last?.opener;
			if (
				(fix?.kind === 'pullFix' || fix?.kind === 'conflictFix') &&
				(fix.end === 'pushed' || e.whileHandedBack === true)
			)
				last?.entries.push(e);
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

// Whether a ledger line says a person stopped its Session.
const stoppedLine = (s: Spent): boolean => sessionEndOf(s) === 'stopped';

// Whether an entry is a person's Stop: a `stopped` entry, a fix round or Feedback round that ended `stopped`, or, in a Logbook written before every stop wrote a `stopped` entry, a thrown-away entry saying so.
export const stopEntry = (e: LogbookEntry): boolean =>
	e.kind === 'stopped' ||
	((e.kind === 'pullFix' || e.kind === 'conflictFix' || e.kind === 'feedbackRound') &&
		e.end === 'stopped') ||
	(e.kind === 'thrownAway' && e.why === STOPPED_BY_A_PERSON);

const whyOf = (why: string | undefined): string | null =>
	why === undefined || oneLine(why) === '' ? null : oneLine(why);

const PUSHED_FIRST = 'a person pushed first';

// Whether a Build was handed back for its pull request conflicting with its base: the Cause Merge conflict, or a Conflict fix that gave up, which records none. A branch a person pushed to first is not one, as Nightjar's work still waits on a side branch.
export const handedForConflict = (b: Pick<Build, 'kind' | 'state' | 'reason' | 'cause'>): boolean =>
	b.state === 'handedBack' &&
	(b.cause === 'conflict'
		? !saysBranchMoved(b.reason ?? '')
		: b.kind === 'conflictFix' && b.cause === undefined && b.reason !== PUSHED_FIRST);

// The end a fix round's own entry gives: a push is a Draft opened (the draft is as the round left it); giving up, or a person's push beating its own, hands the Feature to a person; a pause is Paused; a push that faulted is a failure. A Stop is the rule's own, before these.
function fixEnd(e: FixEntry): End | null {
	switch (e.end) {
		case 'pushed':
			return { state: 'draftOpened', at: e.at, reason: null, entry: e };
		case 'gaveUp':
			return { state: 'handedBack', at: e.at, reason: whyOf(e.why), entry: e };
		case 'diverged':
			return { state: 'handedBack', at: e.at, reason: PUSHED_FIRST, entry: e };
		case 'paused':
			return { state: 'paused', at: e.at, reason: whyOf(e.why), entry: e };
		case 'faulted':
			return { state: 'failed', at: e.at, reason: whyOf(e.why), entry: e };
		case 'stopped':
			return null;
	}
}

// The end one entry gives among those of which the last counts, or null for one that gives none. A thrown-away entry never does.
function lastingEnd(e: LogbookEntry): End | null {
	switch (e.kind) {
		case 'pullOpened':
			return { state: 'draftOpened', at: e.at, reason: null, entry: e };
		case 'handed': {
			const handed = handedReviewOf(e);
			return {
				state: 'handedBack',
				at: e.at,
				reason: oneLine(e.why),
				entry: e,
				...(Object.keys(handed).length === 0 ? {} : { handed }),
				...(e.cause === undefined ? {} : { cause: e.cause }),
				...(e.steps === undefined ? {} : { steps: e.steps })
			};
		}
		case 'paused':
			return { state: 'paused', at: e.at, reason: oneLine(e.why), entry: e };
		case 'feedbackRound':
			return e.end === 'paused'
				? { state: 'paused', at: e.at, reason: whyOf(e.why), entry: e }
				: null;
		case 'pullFix':
		case 'conflictFix':
			return fixEnd(e);
		default:
			return null;
	}
}

// How a Build ended, by the rule of GLOSSARY.md's Build: a fault makes it Failed; else a person's Stop, in its entries or its Sessions' ledger lines, makes it Stopped, unless a draft opened or a fix pushed after it; else the last of a draft opened or a fix pushed, a hand-back, a fix that gave up or that a person's push beat, a Pause or a fix or round that paused, and a fix that faulted. Null when none of them is there.
function endOf(entries: readonly LogbookEntry[], lines: readonly Spent[]): End | null {
	const fault = entries.findLast((e) => e.kind === 'fault');
	if (fault?.kind === 'fault')
		return {
			state: 'failed',
			at: fault.at,
			reason: oneLine(fault.why),
			entry: fault,
			...(fault.passing ? { passing: true as const } : {}),
			...(fault.cause === undefined ? {} : { cause: fault.cause })
		};
	const stopAt = Math.max(
		...entries.filter(stopEntry).map((e) => Date.parse(e.at)),
		...lines.filter(stoppedLine).map((s) => s.at)
	);
	const lasting = entries.findLast((e) => lastingEnd(e) !== null);
	const lastEnd = lasting === undefined ? null : lastingEnd(lasting);
	if (stopAt === Number.NEGATIVE_INFINITY) return lastEnd;
	// a Review stopped with Ctrl-C does not end the run, which still opens the draft (build.ts), so a draft after a Stop counts
	const drafted = entries.some(
		(e) => lastingEnd(e)?.state === 'draftOpened' && Date.parse(e.at) > stopAt
	);
	if (drafted) return lastEnd;
	// a merge or a close that ended the Build says so, whatever Session a person stopped before it
	const by = entries.findLast((e) => e.kind === 'stopped' && e.by !== undefined);
	const reason =
		by?.kind === 'stopped' && by.by !== undefined ? STOPPED_BY[by.by] : STOPPED_BY_A_PERSON;
	return { state: 'stopped', at: new Date(stopAt).toISOString(), reason };
}

// The piece each ledger line belongs to: the one of its kind whose entries name the line's Session, and only where none does, the one whose time it falls in, from its start up to the next piece's. -1 for a line that belongs to none.
function homesOf(pieces: readonly Piece[], lines: readonly Spent[]): number[] {
	const ranges = pieces.map((piece, i) => {
		const next = pieces[i + 1]?.start;
		const until = next === undefined || next < piece.start ? Number.POSITIVE_INFINITY : next;
		return { from: piece.start, until };
	});
	const within = (i: number, at: number) => {
		const r = ranges[i];
		return r !== undefined && at >= r.from && at < r.until;
	};
	return lines.map((s) => {
		const named = pieces.flatMap((p, i) =>
			fitsStep(p.kind, s.step) && p.entries.some((e) => e.session === s.session) ? [i] : []
		);
		// a Session a fix resumed is named by more than one piece: the one whose time it falls in, else the last to begin before it
		const pick =
			named.find((i) => within(i, s.at)) ??
			named.findLast((i) => (ranges[i]?.from ?? 0) <= s.at) ??
			named[0];
		return pick ?? pieces.findIndex((_, i) => within(i, s.at));
	});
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

// When a Build in a Slot last showed life: the latest of its Feature's Logbook entries, the write time of the running Session's Transcript, the start of the step, and the end of its last wait to run a command. A file that is not there gives no time; null when none does.
function lastActivity(
	root: string,
	slot: Building,
	entries: readonly LogbookEntry[]
): string | null {
	const times = [
		Date.parse(slot.startedAt),
		Date.parse(slot.waitedUntil ?? ''),
		...entries.map((e) => Date.parse(e.at))
	];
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

// What the running work has cost so far: a Ticket's own ended Sessions and rounds since the Feature began (its cap holds across its tries, Quick and fix rounds, each a step of its own), else those since the step began, and the run in flight as its Transcript estimates it (src/live-cost.ts), which the ledger learns only when it ends. The estimate counts only what follows the Transcript's last `result` line, so a run that just ended is not counted twice, nor are the earlier runs of a Session a round resumes.
function workUsd(root: string, slot: Building, own: readonly Spent[]): number {
	const since = Date.parse(slot.ticket === null ? slot.startedAt : featureStart(slot));
	const ended = own
		.filter((s) => s.at >= since && (slot.ticket === null || s.ticket === slot.ticket))
		.reduce((sum, s) => sum + s.costUsd, 0);
	return ended + inFlightUsd(root, slot);
}

// What the Session in flight has cost so far, as its Transcript estimates it, which no ledger line holds yet
const inFlightUsd = (root: string, slot: Building): number =>
	slot.session === null ? 0 : liveUsd(join(logsPath(root), `${slot.session}.jsonl`));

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
	// of `costUsd`, what its Sessions of Conflict fix work cost, their check's fix rounds too; absent where they cost nothing
	readonly conflictUsd?: number;
	// set on a Build in which a Conflict fix ran, one that faulted in its round too (`conflictFixIn`)
	readonly conflictFix?: ConflictFixEnd;
	// set on a Conflict fix that ended while its Feature was handed back and wrote no hand-back of its own (docs/adr/1601): the Feature still waits on the hand-back before it, so `standingBuild` passes over it
	readonly besideHandBack?: true;
	readonly reason: string | null;
	// set on a Failed Build whose fault the Logbook marks as passing (GLOSSARY.md: Passing fault)
	readonly passingFault?: true;
	// set on a Build handed back for its Review, whose hand-back recorded what the Review left; absent in a Logbook from before it did
	readonly handed?: HandedReview;
	// why it was handed to a person (GLOSSARY.md: Cause), as the entry that ended it recorded it: `stranded` for a Build whose run ended without an outcome; absent where nothing recorded one
	readonly cause?: Cause;
	// set wherever `cause` is: every move its hand-back asks of a person, in order (GLOSSARY.md: Hand-back step), the first of Cause `cause`; one step of `cause` where the entry recorded no steps
	readonly handBackSteps?: readonly HandBackStep[];
	readonly base: string | null;
	readonly branch: string | null;
	readonly pullUrl: string | null;
	// when it ended, the later of the entry that ended it and its last Session's ledger line (the last Session's line, or its start, for a Build no entry ended); null while Building and where no entry gives a time
	readonly endedAt: string | null;
	// true when it is Failed only because no entry ended it and no live process holds it: the run that took it was lost, which whether the Feature is Stranded (ADR 0024) says, by the Tracker, and not a fault the run recorded
	readonly unended: boolean;
	// the entry that opened it (its `buildStarted`, a fix round's own entry, or the fault of a fix round that wrote none); null for the Slot's work the Logbook has not recorded yet
	readonly opener: LogbookEntry | null;
	// the Logbook entries it holds: a build's or Feedback round's from its `buildStarted` up to the next Build's opening, a fix round's from its Session's start to its own entry; none for the Slot's work the Logbook has not recorded yet
	readonly entries: readonly LogbookEntry[];
	// the ledger lines of its Sessions: those whose Session its entries name, and, for a line no entry names, those from its start up to the next Build's
	readonly lines: readonly Spent[];
	// set on a Failed or Handed back Build whose entries name a Session: the Session it ended in, which is the last one its entries name up to the entry that ended it, or of them all for a Build no entry ended (`unended`, its run lost) (never a ledger line's guess), with the kind of work the ledger records that Session as; `step` is absent where the ledger has no line for it. `endEntry` is the Logbook entry that gave its end, set beside `endSession` only, so absent for an `unended` Build. Both absent for a Build whose entries name no Session.
	readonly endEntry?: LogbookEntry;
	readonly endSession?: { readonly id: string; readonly step?: Spent['step'] };
}

// The Session a Build ended in: the last that its entries name, up to the entry that ended it, or of them all where no entry ended it.
function endSessionOf(
	end: LogbookEntry | undefined,
	entries: readonly LogbookEntry[],
	lines: readonly Spent[]
): FoldedBuild['endSession'] {
	const at = end === undefined ? -1 : entries.indexOf(end);
	const id = (at < 0 ? entries : entries.slice(0, at + 1)).findLast(
		(e) => e.session !== undefined
	)?.session;
	if (id === undefined) return undefined;
	const step = lines.findLast((s) => s.session === id)?.step;
	return step === undefined ? { id } : { id, step };
}

// What a Build that ended with no end recorded, and no live process holding it, is Failed with.
export const ENDED_WITHOUT_AN_OUTCOME = 'the run that took it ended without an outcome';

// The fold (ADR 0030): one Feature's Builds, in the order they began, from its Logbook entries, its ledger lines and whether a live process holds it. It reads no file. The last Build is Building while a live process holds the Feature; a Build no entry ended and no process holds is Failed, until a `stranded` entry, a later run taking in the Feature, makes it Handed back.
export function foldBuilds(feature: FeatureRecord): FoldedBuild[] {
	const { entries, lines: own, alive } = feature;
	const pieces = piecesOf(entries, own);
	// The live work is the last piece when that is a build or a Feedback round, which the Logbook opens when it begins. A Pull-check fix or a Conflict fix writes its entry only when it ends, so one in a Slot is not among the pieces yet; nor is a build of a Logbook that did not record its start.
	const last = pieces.at(-1);
	const kind = alive?.kind ?? null;
	const inLast =
		(kind === 'build' || kind === 'feedbackRound') &&
		(last?.kind === 'build' || last?.kind === 'feedbackRound');
	if (alive !== null && !inLast) {
		pieces.push({
			kind: alive.kind,
			start: Date.parse(alive.startedAt),
			opener: null,
			entries: [],
			base: last?.base ?? null,
			branch: last?.branch ?? null,
			pullUrl: last?.pullUrl ?? null
		});
	}
	const homes = homesOf(pieces, own);
	return pieces.map((piece, i) => {
		const lines = own.filter((_, j) => homes[j] === i);
		const live = alive !== null && i === pieces.length - 1;
		let state: FoldedBuild['state'];
		let reason: string | null = null;
		let durationMs: number | null;
		let endedAt: string | null = null;
		let unended = false;
		let passing = false;
		let handed: HandedReview | undefined;
		let endEntry: LogbookEntry | undefined;
		let cause: Cause | undefined;
		let steps: readonly HandBackStep[] | undefined;
		if (live) {
			// no duration while it runs: a client counts from `startedAt`, and a view that changed with the clock would never settle
			state = 'building';
			durationMs = null;
		} else {
			const ended = endOf(piece.entries, lines);
			const stranded = piece.entries.findLast((e) => e.kind === 'stranded');
			if (ended !== null) {
				state = ended.state;
				reason = ended.reason;
				passing = ended.passing === true;
				handed = ended.handed;
				endEntry = ended.entry;
				cause = ended.cause;
				steps = ended.steps;
			} else if (stranded?.kind === 'stranded') {
				state = 'handedBack';
				reason = oneLine(stranded.why);
				endEntry = stranded;
				cause = 'stranded';
			} else {
				state = 'failed';
				reason = ENDED_WITHOUT_AN_OUTCOME;
				unended = true;
				cause = 'stranded';
			}
			const lastLine = lines.at(-1)?.at;
			const endAt =
				ended === null ? (lastLine ?? piece.start) : Math.max(Date.parse(ended.at), lastLine ?? 0);
			durationMs =
				piece.durationMs ?? (Number.isNaN(piece.start) ? null : Math.max(0, endAt - piece.start));
			endedAt = Number.isNaN(endAt) ? null : new Date(endAt).toISOString();
		}
		// a Build no entry ended still names the last Session its entries name, so its run's loss links where the work stopped
		const endSession =
			state === 'failed' || state === 'handedBack'
				? endSessionOf(endEntry, piece.entries, lines)
				: undefined;
		const conflictUsd = lines.reduce((sum, s) => sum + (s.step === 'conflicts' ? s.costUsd : 0), 0);
		const conflictFix = conflictFixIn(piece, pieces[i - 1]);
		return {
			kind: piece.kind,
			state,
			startedAt: Number.isNaN(piece.start) ? null : new Date(piece.start).toISOString(),
			durationMs,
			costUsd: lines.reduce((sum, s) => sum + s.costUsd, 0),
			...(conflictUsd > 0 ? { conflictUsd } : {}),
			...(conflictFix === undefined ? {} : { conflictFix }),
			...(!live && leftHandBack(piece) ? { besideHandBack: true as const } : {}),
			reason,
			...(passing ? { passingFault: true as const } : {}),
			...(handed === undefined ? {} : { handed }),
			...(cause === undefined ? {} : { cause, handBackSteps: stepsOf({ cause, steps }) }),
			base: piece.base,
			branch: piece.branch,
			pullUrl: piece.pullUrl,
			endedAt,
			unended,
			opener: piece.opener,
			entries: piece.entries,
			lines,
			...(endSession === undefined ? {} : { endSession }),
			...(endSession === undefined || endEntry === undefined ? {} : { endEntry })
		};
	});
}

// The work a Slot holds a Feature for, as the fold takes it.
export const aliveOf = (slot: Building): NonNullable<FeatureRecord['alive']> => ({
	kind: kindOfStep(slot.step),
	startedAt: featureStart(slot)
});

// How a Feature's latest Build stands, which is all a view keeps of the fold.
export type LatestBuild = Pick<
	FoldedBuild,
	| 'kind'
	| 'state'
	| 'startedAt'
	| 'endedAt'
	| 'reason'
	| 'pullUrl'
	| 'unended'
	| 'handed'
	| 'cause'
	| 'handBackSteps'
>;

// Every Feature's Builds by the fold, for the surfaces that read how Builds ended across the repo: `books` and `spent` are every Feature's Logbook entries and ledger lines; `holding` is the work a live process holds each Feature for. A Feature with no Build is left out.
export function foldEvery(
	books: ReadonlyMap<ItemId, readonly LogbookEntry[]>,
	spent: readonly Spent[],
	holding: ReadonlyMap<ItemId, NonNullable<FeatureRecord['alive']>>
): Map<ItemId, FoldedBuild[]> {
	const lines = new Map<ItemId, Spent[]>();
	for (const s of spent) lines.set(s.feature, [...(lines.get(s.feature) ?? []), s]);
	const every = new Map<ItemId, FoldedBuild[]>();
	for (const feature of new Set([...books.keys(), ...holding.keys()])) {
		const folded = foldBuilds({
			entries: books.get(feature) ?? [],
			lines: lines.get(feature) ?? [],
			alive: holding.get(feature) ?? null
		});
		if (folded.length > 0) every.set(feature, folded);
	}
	return every;
}

// The Build of `builds`, one Feature's in the order they began, that says how the Feature stands: the last, but for a Conflict fix that left the hand-back before it as it was (docs/adr/1601).
export const standingBuild = <B extends Pick<Build, 'besideHandBack'>>(
	builds: readonly B[]
): B | undefined => builds.findLast((b) => b.besideHandBack !== true) ?? builds.at(-1);

// Each Feature's latest Build (`standingBuild`), for the surfaces that say how a Feature's last Build ended: the Standing rule and the Logbook page's standing line, so they say what the Fleet says.
export function latestBuilds(
	every: ReadonlyMap<ItemId, readonly FoldedBuild[]>
): Map<ItemId, LatestBuild> {
	const latest = new Map<ItemId, LatestBuild>();
	for (const [feature, folded] of every) {
		const last = standingBuild(folded);
		if (last === undefined) continue;
		const { kind, state, startedAt, endedAt, reason, pullUrl, unended, handed, cause } = last;
		const { handBackSteps } = last;
		latest.set(feature, {
			kind,
			state,
			startedAt,
			endedAt,
			reason,
			pullUrl,
			unended,
			...(handed === undefined ? {} : { handed }),
			...(cause === undefined ? {} : { cause }),
			...(handBackSteps === undefined ? {} : { handBackSteps })
		});
	}
	return latest;
}

// A Feature's latest Build by the fold, and the Logbook entries from its opening to the end of the Logbook: its own, and what its run wrote after it, which for a fix round is its Signals and owed writes, as a fix round's entry is written before its run lets the Feature go and no Build holds what follows it. Null when the Logbook opens no Build. The one place that says which stretch of a Logbook "the latest Build" is, for the readers that look at a run's own writes: the Stranded repair and owed writes.
export function latestBuildOf(
	entries: readonly LogbookEntry[],
	lines: readonly Spent[] = []
): { readonly build: FoldedBuild; readonly run: readonly LogbookEntry[] } | null {
	const build = foldBuilds({ entries, lines, alive: null }).at(-1);
	if (build === undefined) return null;
	const from = build.opener === null ? -1 : entries.indexOf(build.opener);
	return { build, run: from < 0 ? build.entries : entries.slice(from) };
}

// The Logbook entries that open a Build, in order: a Build's `buildStarted`, a fix round's own entry, or the fault of a fix round that wrote none. The Logbook page numbers them as the Fleet numbers the Feature's Builds, so a row of the Fleet opens at its Build.
export const buildOpenings = (entries: readonly LogbookEntry[]): LogbookEntry[] =>
	foldBuilds({ entries, lines: [], alive: null }).flatMap((b) =>
		b.opener === null ? [] : [b.opener]
	);

// The Builds of the repo at `root`: those that ended or are in a Slot (each Feature's Logbook, its ledger lines and its Slot, through `foldBuilds`), then those Queued (the Features waiting for a Slot). A Feature's Builds are numbered in the order they began. The order of the rows is the page's to choose.
export function readBuilds(root: string, view: FactoryView, o: BuildsOptions): Build[] {
	const signals = o.signals ?? DEFAULT_SIGNAL_NAMES;
	const books = everyLogbook(root);
	const spent = spends(ledgerPath(root));
	const titles = titlesOf(view);
	const slots = new Map((running(view) ? buildViews(view) : []).map((b) => [b.build.feature, b]));
	// a log whose Session has left its Slot is no longer read, so its cached cost goes
	forgetLogsExcept(
		logsPath(root),
		new Set(
			[...slots.values()].flatMap((b) =>
				b.build.session === null ? [] : [join(logsPath(root), `${b.build.session}.jsonl`)]
			)
		)
	);
	const found: Build[] = [];
	const features = new Set<ItemId>([...books.keys(), ...slots.keys()]);
	for (const feature of features) {
		const entries = books.get(feature) ?? [];
		const own = spent.filter((s) => s.feature === feature);
		const slot = slots.get(feature);
		const alive = slot === undefined ? null : aliveOf(slot.build);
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
				...(b.conflictUsd === undefined ? {} : { conflictUsd: b.conflictUsd }),
				...(b.conflictFix === undefined ? {} : { conflictFix: b.conflictFix }),
				...(b.besideHandBack ? { besideHandBack: true as const } : {}),
				base: b.base,
				branch: b.branch,
				lastStep: live ? lastStepOf(slot.lastCall, entries, signals) : null,
				reason: b.reason,
				...(b.passingFault ? { passingFault: true as const } : {}),
				...(b.handed === undefined ? {} : { handed: b.handed }),
				...(b.cause === undefined ? {} : { cause: b.cause }),
				...(b.handBackSteps === undefined ? {} : { handBackSteps: b.handBackSteps }),
				pullUrl: b.pullUrl,
				...(b.endSession === undefined ? {} : { endSession: b.endSession }),
				lastActivityAt: live ? lastActivity(root, slot.build, entries) : null,
				...(live && slot.build.wait !== undefined ? { wait: slot.build.wait } : {}),
				sessionUsd: live ? workUsd(root, slot.build, own) : null,
				...(live && inFlightUsd(root, slot.build) > 0
					? { inFlightUsd: inFlightUsd(root, slot.build) }
					: {}),
				capUsd: live ? (o.capOf?.(slot.build.step) ?? null) : null,
				...(live && slot.build.workflow !== undefined
					? {
							steps: stepStandings(
								slot.build,
								slot.stepsEnded ?? stepsEndedIn(entries, slot.build.workflow.name)
							)
						}
					: {})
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
