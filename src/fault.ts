// A fault that stops a build (docs/adr/0012): where in the build it happened, whether giving the Go again is likely to help, and what the Status note and the comment that asks a person say of it. Its stack trace goes only to the Logbook, never to the Tracker.
import type { Cause } from './cause.js';
import type { NextStep } from './next-step.js';
import { PassingFault } from './passing-fault.js';
import { why } from './say.js';
import { PASSING_LINE } from './session.js';
import type { NoteTicket, WaitingComment } from './status-note.js';
import type { ItemId } from './tracker.js';
import { GitFailure } from './worktree.js';

// Where in the build a fault happened.
export type FaultPlace =
	| { readonly kind: 'setup' }
	| { readonly kind: 'preflight' }
	| { readonly kind: 'ticket'; readonly ticket: ItemId }
	// a Step of the Feature's Workflow, after `ticket` or, with null, after all Tickets
	| { readonly kind: 'step'; readonly workflow: string | null; readonly ticket: ItemId | null }
	| { readonly kind: 'review' }
	| { readonly kind: 'reviewRound'; readonly round: number }
	| { readonly kind: 'feedback' }
	// after the last Session: the push of the branch and the draft pull request
	| { readonly kind: 'pull' }
	// null before the round is counted
	| { readonly kind: 'pullFix'; readonly round: number | null }
	// null before the round is counted
	| { readonly kind: 'conflictFix'; readonly round: number | null };

// The places that are a revisit pass's fix, by what a person reads them as: no Go starts these passes, so another of the fix follows a fault in one.
const REVISIT_FIXES: Partial<Record<FaultPlace['kind'], string>> = {
	pullFix: 'Pull-check fix',
	conflictFix: 'Conflict fix'
};

// The revisit pass's fix a place is, such as "Pull-check fix", or null for a place in a build.
export const revisitFix = (kind: FaultPlace['kind'] | undefined): string | null =>
	kind === undefined ? null : (REVISIT_FIXES[kind] ?? null);

// Where a fault happened, as the words after "Nightjar stopped on a fault".
export function placeText(place: FaultPlace): string {
	switch (place.kind) {
		case 'setup':
			return 'while setting up the Feature';
		case 'preflight':
			return 'in the Preflight';
		case 'ticket':
			return `while building Ticket #${place.ticket}`;
		case 'step': {
			const of = place.workflow === null ? '' : ` of the Workflow ${place.workflow}`;
			const after = place.ticket === null ? 'after all Tickets' : `after Ticket #${place.ticket}`;
			return `in a Step${of}, ${after}`;
		}
		case 'review':
			return 'in the Review';
		case 'reviewRound':
			return `in Review round ${String(place.round)}`;
		case 'feedback':
			return 'in a Feedback round';
		case 'pull':
			return 'while pushing the branch and opening the draft pull request';
		case 'pullFix':
		case 'conflictFix': {
			const fix = revisitFix(place.kind) ?? '';
			return place.round === null ? `in a ${fix}` : `in ${fix} ${String(place.round)}`;
		}
	}
}

// What the run had to show when the fault stopped it: what its Status note lists.
export interface FaultRun {
	readonly place: FaultPlace;
	readonly tickets: readonly NoteTicket[];
	// the Session the run was last in; null before its first
	readonly session: string | null;
	// the Feature's pull request, once the run knows it
	readonly pull: string | null;
	// the head of the Feature's branch, left out where it holds no commit of its own
	readonly commit?: string;
}

// A fault that escaped a build, with where it happened. Its message is the fault's own, so whatever says the fault says the same as before.
export class BuildFault extends Error {
	readonly place: FaultPlace;
	readonly tickets: readonly NoteTicket[];
	readonly session: string | null;
	readonly pull: string | null;
	readonly commit: string | undefined;

	constructor(
		readonly fault: unknown,
		run: FaultRun
	) {
		super(why(fault), { cause: fault });
		this.name = 'BuildFault';
		this.place = run.place;
		this.tickets = run.tickets;
		this.session = run.session;
		this.pull = run.pull;
		this.commit = run.commit;
	}
}

// The setup command Nightjar ran again in a worktree, outside the sandbox, because the check was red, and it failed: the machine's fault, whatever the command printed. The message is the reason on its first line and the end of what the command printed after it; `repair` names the command and the worktree it failed in, which the Next step tells the person to run it in.
export class SetupFailure extends Error {
	constructor(
		message: string,
		readonly repair?: { readonly command: string; readonly folder: string }
	) {
		super(message);
		this.name = 'SetupFailure';
	}
}

// Whether the fault looks like one that goes away by itself, such as the network or an overloaded service, so giving the Go again is likely to help; an Adapter's PassingFault is one whatever it says, and a failed setup rerun is never one, as the machine's repair is the person's.
export const passingFault = (fault: unknown): boolean => {
	const inner = fault instanceof BuildFault ? fault.fault : fault;
	if (inner instanceof SetupFailure) return false;
	return inner instanceof PassingFault || PASSING_LINE.test(why(fault));
};

// The Cause of a fault that stopped a build: a passing fault when it looks like one; a machine problem when it happened while the Feature was set up, is a setup rerun that failed, or is a git command that failed, such as a commit its signing agent refused; else unknown, as Nightjar cannot tell whose it is. `place` is where the build was, null when the fault escaped from outside any build.
export function faultCause(fault: unknown, place: FaultPlace | null): Cause {
	if (passingFault(fault)) return 'passing';
	const inner = fault instanceof BuildFault ? fault.fault : fault;
	if (place?.kind === 'setup' || inner instanceof GitFailure || inner instanceof SetupFailure) {
		return 'machine';
	}
	return 'unknown';
}

// The fault's own stack trace, for the Logbook alone.
export const stackOf = (fault: unknown): string | undefined => {
	const inner = fault instanceof BuildFault ? fault.fault : fault;
	return inner instanceof Error ? inner.stack : undefined;
};

// A line of a stack trace: "    at f (file.js:1:2)", "at file.js:1:2", "at <anonymous>".
const FRAME = /^\s*at\s+(?:.*:\d+(?::\d+)?\)?|.*\((?:native|<anonymous>)\)|<anonymous>)\s*$/;

// Text with every line of a stack trace taken out, so none reaches the Tracker.
export function withoutStack(text: string): string {
	const lines = text.split('\n').filter((line) => !FRAME.test(line));
	return lines.join('\n');
}

// The most of the fault's first line the headline holds.
const HEADLINE_CHARS = 200;

const short = (line: string) =>
	line.length <= HEADLINE_CHARS ? line : `${line.slice(0, HEADLINE_CHARS - 1).trimEnd()}…`;

// The fault's first line, without its stack trace or a closing full stop, cut to what a headline holds.
export const faultLine = (fault: unknown): string => {
	const [first = ''] = withoutStack(why(fault)).trim().split('\n');
	return short(first.trim().replace(/\.$/, ''));
};

// What the comment that asks a person, and the Status note, say of a fault: the place and the fault's first line in the headline, then whether giving the Go again is likely to help. The rest of what the fault said is quoted only when no pull request is there to point to.
export function faultAsk(o: {
	readonly fault: unknown;
	// null when the fault escaped from outside any build, so its place is not known
	readonly place: FaultPlace | null;
	readonly pull: string | null;
	readonly next: NextStep;
	// the tries the run made, each stopped on a passing fault, when they ran out (docs/adr/0038)
	readonly ranOut?: number;
}): Omit<WaitingComment, 'logbook'> {
	const reason = faultLine(o.fault);
	const where = o.place === null ? '' : ` ${placeText(o.place)}`;
	const fix = revisitFix(o.place?.kind);
	const again = fix === null ? 'giving the Go again' : `another ${fix}`;
	const cause =
		o.ranOut !== undefined
			? `This looks like a passing fault, such as the network or a service being down, but the tries ran out: Nightjar tried this Feature ${String(o.ranOut)} times in a row, and each stopped on one. Once the network or the service is back, ${again} is likely to work.`
			: passingFault(o.fault)
				? `This looks like a passing fault, such as the network or a service being down for a moment, so ${again} is likely to work.`
				: `This fault will probably happen again, so fix what it names before ${again}.`;
	const more = withoutStack(why(o.fault)).trim().split('\n').slice(1);
	const rest = more.join('\n').trim();
	// a failed setup rerun's output is the machine's, which no pull request holds
	const own = (o.fault instanceof BuildFault ? o.fault.fault : o.fault) instanceof SetupFailure;
	return {
		sentence: `Nightjar stopped on a fault${where}${reason === '' ? '' : `: ${reason}`}.`,
		cause,
		...(rest === '' ? {} : { output: rest, ...(own ? { quoteOutput: true } : {}) }),
		...(o.pull === null ? {} : { pull: { url: o.pull } }),
		next: o.next
	};
}
