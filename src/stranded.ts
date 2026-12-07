// A Stranded Feature (GLOSSARY.md, docs/adr/0024): the last run on this machine that took it started and never ended, no live process holds it, and the Tracker shows it as no run left it. One pure judgment over the local Logbook, the process check and the Tracker's view, which a run that takes work and the page both read.
import type { LogbookEntry } from './logbook.js';
import type { Signal } from './signals.js';
import { STOPPED_BY_A_PERSON } from './standing.js';
import type { NoteState } from './status-note.js';

// The last run a Feature's local Logbook records: from the working Signal it put on the Feature to the one it took off, if it did.
export interface LoggedRun {
	// when it put working on the Feature, as an ISO date
	readonly startedAt: string;
	// when it let the Feature go, null when it never did
	readonly endedAt: string | null;
	// its entries, from its build's start on, oldest first
	readonly entries: readonly LogbookEntry[];
	// the process that put working on, as the entry names it; null in an entry logged before it was kept
	readonly pid: number | null;
	// the branch the Feature's last build named, null when no build of it began here
	readonly branch: string | null;
}

// What `strandedOf` reads of the last run: its `pid` is the one its start names, else the one the status file named when this run began; `pushed` is whether the branch's head is on the remote.
export interface LastRun extends LoggedRun {
	readonly pushed: boolean;
}

// What the Tracker shows of the Feature: its Signals, and the state its Status note's headline says, null with no note or one whose headline cannot be read.
export interface TrackerView {
	readonly signals: readonly Signal[];
	readonly note: NoteState | null;
}

// A Stranded Feature: when the run that took it started, the last thing that run recorded, and whether its branch's head is on the remote.
export interface Stranded {
	readonly startedAt: string;
	readonly reason: string;
	readonly pushed: boolean;
}

// The Feature's own working Signal: a Ticket's is logged with its id.
const tookIt = (e: LogbookEntry) =>
	e.kind === 'signal' && e.signal === 'working' && e.on && e.ticket === undefined;

// What ends a run: working taken off the Feature, a write owed as it let the Feature go (the run's next tick makes it, not a repair), or a later run taking it in.
const endsIt = (e: LogbookEntry) =>
	(e.kind === 'signal' && e.signal === 'working' && !e.on && e.ticket === undefined) ||
	e.kind === 'owed' ||
	e.kind === 'stranded';

// The last run a Feature's Logbook records, or null when no run on this machine put working on it.
export function lastRunOf(entries: readonly LogbookEntry[]): LoggedRun | null {
	const start = entries.findLastIndex(tookIt);
	const took = entries[start];
	if (took?.kind !== 'signal') return null;
	// the run's own entries begin after the run before it ended, so its buildStarted, logged before working, is among them
	const from = entries.slice(0, start).findLastIndex(endsIt) + 1;
	const after = entries.slice(start + 1).findIndex(endsIt);
	const end = after < 0 ? null : (entries[start + 1 + after] ?? null);
	const branch = entries.findLast((e) => e.kind === 'buildStarted');
	return {
		startedAt: took.at,
		endedAt: end?.at ?? null,
		entries: entries.slice(from, end === null ? undefined : start + 2 + after),
		pid: took.pid ?? null,
		branch: branch?.kind === 'buildStarted' ? branch.branch : null
	};
}

// The Signals a run hands a Feature to a person with: a Feature that carries one was let go.
const HANDED_BACK: readonly Signal[] = ['needsInfo', 'human'];

// Whether the Feature is Stranded, and what its repair says; null when it is not. It is when its last local run started and never ended, the process that ran it is not alive, and the Tracker shows it with working, or with no Signal and a Building or Paused note or none. A Feature with no local start, a live run, a Signal that hands it back, the Go without working, or a note a run's end wrote, is not.
export function strandedOf(o: {
	readonly lastRun: LastRun | null;
	readonly alive: (pid: number) => boolean;
	readonly tracker: TrackerView;
}): Stranded | null {
	const { lastRun, alive, tracker } = o;
	if (lastRun === null || lastRun.endedAt !== null) return null;
	if (lastRun.pid !== null && alive(lastRun.pid)) return null;
	if (tracker.signals.some((s) => HANDED_BACK.includes(s))) return null;
	const working = tracker.signals.includes('working');
	// the Go with working on is a Pause, which puts the Go back before it takes working off, whose run died between the two: no run builds a Feature that shows working, so it would wait for ever
	if (tracker.signals.includes('go') && !working) return null;
	const building =
		tracker.note === null || tracker.note === 'building' || tracker.note === 'paused';
	if (!working && !building) return null;
	return {
		startedAt: lastRun.startedAt,
		reason: reasonOf(lastRun.entries),
		pushed: lastRun.pushed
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
			return e.why === STOPPED_BY_A_PERSON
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
			return `the Feedback round answered ${count(e.answered.length, 'reply', 'replies')}`;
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
