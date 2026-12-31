// A Stranded Feature (GLOSSARY.md, docs/adr/0024): its latest Build on this machine was taken and never let go, no live process holds it, and the Tracker shows it as no run left it. One pure judgment over the local Logbook's latest Build (the fold of src/builds.ts, the Builds the Fleet shows), the process check and the Tracker's view, which a run that takes work and the page both read.
import { latestBuildOf, stopEntry } from './builds.js';
import type { LogbookEntry } from './logbook.js';
import type { Spent } from './ledger.js';
import type { Signal } from './signals.js';
import { STOPPED_BY_A_PERSON } from './standing.js';
import { noChangeClause, type NoteState } from './status-note.js';

// A Feature's latest Build on this machine, when its run never let the Feature go.
export interface UnendedBuild {
	// when the run put working on the Feature, as an ISO date; the Build's own start where no entry says
	readonly startedAt: string;
	// its entries, from its opening to the end of the Logbook, oldest first
	readonly entries: readonly LogbookEntry[];
	// the process that put working on, as the entry names it; null in an entry logged before it was kept
	readonly pid: number | null;
	// the branch the Build names, null when no build of the Feature began here
	readonly branch: string | null;
	// the run took the Feature for a Conflict fix of a draft that was handed back, so a run that died left that hand-back standing (docs/adr/1601)
	readonly whileHandedBack: boolean;
}

// What `strandedOf` reads of the latest Build: its `pid` is the one its working Signal names, else the one the status file named when its run began; `pushed` is whether the branch's head is on the remote.
export interface LastBuild extends UnendedBuild {
	readonly pushed: boolean;
}

// What the Tracker shows of the Feature: its Signals, and the state its Status note's headline says, null with no note or one whose headline cannot be read.
export interface TrackerView {
	readonly signals: readonly Signal[];
	readonly note: NoteState | null;
}

// A Stranded Feature: when the Build that took it started, the last thing it recorded, and whether its branch's head is on the remote.
export interface Stranded {
	readonly startedAt: string;
	readonly reason: string;
	readonly pushed: boolean;
}

// The Feature's own working Signal on: a Ticket's is logged with its id.
const tookIt = (e: LogbookEntry) =>
	e.kind === 'signal' && e.signal === 'working' && e.on && e.ticket === undefined;

// What lets the Feature go: working taken off it, a write owed as it did (the run's next tick makes it, not a repair), or a later run taking it in. A Build's outcome (the fold's end) is no part of it: a Stop or a Pause the run recorded and then died before it took working off left the Feature held (ADR 0024).
const letsGo = (e: LogbookEntry) =>
	(e.kind === 'signal' && e.signal === 'working' && !e.on && e.ticket === undefined) ||
	e.kind === 'owed' ||
	e.kind === 'stranded';

// The Feature's latest Build, by the fold the Fleet reads, when its run never let the Feature go; null when it did, when no Build began here, or when no run put working on a build. A fix round writes its entry only once it has put working on, so a Build of one is held by what follows its entry; its working Signal is before it. `lines` are the Feature's ledger lines where the caller has them, which only the fold's reading of a fix round's start uses.
export function unendedBuildOf(
	entries: readonly LogbookEntry[],
	lines: readonly Spent[] = []
): UnendedBuild | null {
	const latest = latestBuildOf(entries, lines);
	if (latest === null) return null;
	const { build, run } = latest;
	const holding = run.findLast((e) => tookIt(e) || letsGo(e));
	const fix = build.kind === 'pullCheckFix' || build.kind === 'conflictFix';
	if (holding === undefined ? !fix : letsGo(holding)) return null;
	// the run's own working Signal, which for a fix round is before the Build's entries
	const took = entries.findLast(tookIt);
	const startedAt = took?.at ?? build.startedAt ?? run[0]?.at;
	if (startedAt === undefined) return null;
	return {
		startedAt,
		entries: run,
		pid: took?.kind === 'signal' ? (took.pid ?? null) : null,
		branch: build.branch,
		whileHandedBack: took?.whileHandedBack === true
	};
}

// The Signals a run hands a Feature to a person with: a Feature that carries one was let go.
const HANDED_BACK: readonly Signal[] = ['needsInfo', 'human'];

// Whether the Feature is Stranded, and what its repair says; null when it is not. It is when its latest local Build was taken and never let go, the process that ran it is not alive, and the Tracker shows it with working (the Go beside it counts: a Pause that died between putting the Go back and taking working off), or with no Signal and a Building or Paused note or none. A Feature with no such Build, a live run, one whose run died in a Conflict fix made while it was handed back, a Signal that hands it back, the Go without working, or a note a run's end wrote, is not.
export function strandedOf(o: {
	readonly lastBuild: LastBuild | null;
	readonly alive: (pid: number) => boolean;
	readonly tracker: TrackerView;
}): Stranded | null {
	const { lastBuild, alive, tracker } = o;
	if (lastBuild === null || lastBuild.whileHandedBack) return null;
	if (lastBuild.pid !== null && alive(lastBuild.pid)) return null;
	if (tracker.signals.some((s) => HANDED_BACK.includes(s))) return null;
	const working = tracker.signals.includes('working');
	// the Go with working on is a Pause, which puts the Go back before it takes working off, whose run died between the two: no run builds a Feature that shows working, so it would wait for ever
	if (tracker.signals.includes('go') && !working) return null;
	const building =
		tracker.note === null || tracker.note === 'building' || tracker.note === 'paused';
	if (!working && !building) return null;
	return {
		startedAt: lastBuild.startedAt,
		reason: reasonOf(lastBuild.entries),
		pushed: lastBuild.pushed
	};
}

const count = (n: number, one: string, many: string) => `${String(n)} ${n === 1 ? one : many}`;
const because = (text: string | undefined) =>
	text === undefined || text === '' ? '' : `: ${text}`;
const onTicket = (e: LogbookEntry) =>
	e.ticket === undefined ? '' : ` while building Ticket #${e.ticket}`;

const FIX_END = {
	pushed: 'pushed its fix',
	gaveUp: 'gave up',
	paused: 'paused',
	stopped: 'was stopped',
	diverged: 'set its fix aside',
	faulted: 'could not push'
} as const;

const VERDICT = {
	done: 'was done',
	unmet: 'ran every round with its condition unmet',
	undone: 'was not done'
} as const;

// A Pull-check fix round or Conflict fix, as the reason says how it ended.
function fixReason(name: string, e: Extract<LogbookEntry, { kind: 'pullFix' | 'conflictFix' }>) {
	const fix = `${name} ${String(e.round)}`;
	if (e.end === 'stopped') return `${STOPPED_BY_A_PERSON} during ${fix}`;
	return `${fix} ${FIX_END[e.end]}${because(e.why)}`;
}

// What one entry says of where the run was, or null for one that says nothing of it, such as a Signal.
function entryReason(e: LogbookEntry, feedback: boolean): string | null {
	const during = feedback ? ' during the Feedback round' : '';
	switch (e.kind) {
		case 'fault':
			return `a fault ${e.place}${because(e.why)}`;
		case 'thrownAway':
			return stopEntry(e)
				? `${STOPPED_BY_A_PERSON}${onTicket(e)}${during}`
				: `its work${onTicket(e)} was thrown away${because(e.why)}`;
		case 'feedbackRound':
			return feedbackReason(e);
		case 'pullFix':
			return fixReason('Pull-check fix', e);
		case 'conflictFix':
			return fixReason('Conflict fix', e);
		case 'paused':
			return `it paused${because(e.why)}`;
		case 'handed':
			return `it handed ${e.ticket === undefined ? 'the Feature' : `Ticket #${e.ticket}`} to a person${because(e.why)}`;
		case 'ticketStarted':
			return e.ticket === undefined
				? 'it was building a Ticket'
				: `it was building Ticket #${e.ticket}`;
		case 'ticketBuilt':
			return e.ticket === undefined ? 'it built a Ticket' : `it built Ticket #${e.ticket}`;
		case 'take':
			return `it ended Take ${String(e.take)} of ${String(e.of)}${e.ticket === undefined ? '' : ` of Ticket #${e.ticket}`}`;
		case 'picked':
			return `it picked Take ${String(e.take)}${e.ticket === undefined ? '' : ` of Ticket #${e.ticket}`}`;
		case 'checkRed':
			return `the check was red${onTicket(e)}, fix round ${String(e.round)} of ${String(e.rounds)}`;
		case 'quickRed':
			return `the quick check \`${e.command}\` was red${onTicket(e)}, Quick round ${String(e.round)} of ${String(e.rounds)}`;
		case 'fixStopped':
			return `the check stayed red${onTicket(e)} after ${count(e.rounds, 'fix round', 'fix rounds')}`;
		case 'flaky':
			return `the check ran again over flaky tests${onTicket(e)}`;
		case 'baseRun':
			return `the check ran on the base commit${onTicket(e)}`;
		case 'proof':
			return e.round === undefined
				? `the Proof run ran a Ticket's tests on the base commit${onTicket(e)}`
				: `the Proof run ran a Review round's tests on the base commit${onTicket(e)}`;
		case 'stepVerdict':
			return `the Step ${e.step} of the Workflow ${e.workflow} ${VERDICT[e.verdict]}${because(e.why)}`;
		case 'preflight':
			return e.answer === null
				? 'the Preflight gave no answer'
				: `the Preflight answered ${e.answer}`;
		case 'review':
		case 'reviewSkipped':
			return 'it was in the Review';
		case 'reviewRound':
			return reviewRoundReason(e);
		case 'pullOpened':
			return `it ${e.created ? 'opened' : 'updated'} the draft pull request ${e.url}`;
		case 'setup':
			return e.ok
				? `it ran the setup command \`${e.command}\``
				: `the setup command \`${e.command}\` failed`;
		case 'baseMerge':
			return e.end === 'merged'
				? `it merged ${e.base} into the branch`
				: `it found merging ${e.base} would conflict`;
		case 'catchUp':
			return e.end === 'merged'
				? `it took in ${e.base}, which holds the branch's merged pull request`
				: e.end === 'conflicts'
					? `it found the branch's merged pull request in ${e.base} clashes with the branch`
					: `it found nothing to take in from ${e.base} for the branch's merged pull request`;
		case 'buildStarted':
			return e.by === 'feedback'
				? 'it had just started a Feedback round'
				: 'it had just started the build';
		default:
			return null;
	}
}

// How a Review round ended, as the reason says it.
function reviewRoundReason(e: Extract<LogbookEntry, { kind: 'reviewRound' }>): string {
	const round = `Review round ${String(e.round)}`;
	switch (e.end) {
		case 'stopped':
			return `${STOPPED_BY_A_PERSON} during ${round}`;
		case 'paused':
			return `${round} paused${because(e.why)}`;
		case 'thrownAway':
			return `${round} was thrown away${because(e.why)}`;
		case 'fixed':
			return `${round} fixed its issues`;
	}
}

// How a Feedback round ended, as the reason says it.
function feedbackReason(e: Extract<LogbookEntry, { kind: 'feedbackRound' }>): string {
	switch (e.end) {
		case 'stopped':
			return `${STOPPED_BY_A_PERSON} during the Feedback round`;
		case 'paused':
			return `the Feedback round paused${because(e.why)}`;
		case 'thrownAway':
			return `the Feedback round was thrown away${because(e.why)}`;
		case 'answered':
			return `the Feedback round answered ${count(e.answered.length, 'reply', 'replies')}${noChangeClause(e.answered.length, e.noChange?.length ?? 0)}`;
	}
}

// The last thing a run's entries say of where it was: a stop, a fault, a pause, or the step it was on.
export function reasonOf(entries: readonly LogbookEntry[]): string {
	const feedback = entries.some((e) => e.kind === 'buildStarted' && e.by === 'feedback');
	for (const e of [...entries].reverse()) {
		const said = entryReason(e, feedback);
		if (said !== null) return said;
	}
	return 'it recorded nothing after it took the Feature';
}
