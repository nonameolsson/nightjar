// Which drafts a Conflict fix counts, by the Feature's Signals and, where it was handed back (docs/adr/1601), by its Logbook on this machine: what the hand-back asks, or why the draft is left alone. Pure.
import { stopEntry } from './builds.js';
import { causeWords, rankSteps, stepsOf, type Cause } from './cause.js';
import { handedReviewOf } from './handed-review.js';
import type { LogbookEntry } from './logbook.js';
import { featureSignals, type Signal } from './signals.js';
import type { HandBackStep, HandedReview, SteppedTripwire } from './status-shape.js';

// The Causes a Conflict fix runs beside: each waits on the person, and none says the branch cannot take a commit whose check is green. A waiting Ticket is a `question`. A Cause added later is left alone until it is listed here.
const FIXABLE: readonly Cause[] = ['review', 'question', 'tripwire', 'pullChecks'];

// The hand-back a Conflict fix leaves as it was: the Signal it shows, every step it asks, and what its Review left.
export interface HandedBack {
	readonly signal: 'needsInfo' | 'human';
	readonly steps: readonly HandBackStep[];
	readonly review: HandedReview;
}

export type HandedDraft =
	| { readonly kind: 'fixable'; readonly back: Omit<HandedBack, 'signal'> }
	| { readonly kind: 'leftAlone'; readonly why: string };

const leftAlone = (why: string): HandedDraft => ({ kind: 'leftAlone', why });

const handedFor = (steps: readonly HandBackStep[]) =>
	`it was handed back for ${[...new Set(steps.map((s) => causeWords(s.cause).label))].join(' and ')}`;

const NO_RECORD = "no hand-back on record in this machine's Logbook says why it waits";

// The hand-back a Feature's latest Build ended in, the Conflict fixes made while it was handed back left out but for the steps they added, or why there is none to fix beside.
export function handedDraftOf(entries: readonly LogbookEntry[]): HandedDraft {
	let read = leftAlone(NO_RECORD);
	// a build that still ran when a person took the Feature over may hand it back after, and it is theirs all the same
	let taken = false;
	for (const e of entries) {
		if (e.kind === 'takenOver') taken = true;
		else if (e.kind === 'buildStarted') taken = false;
		if (e.kind === 'handed' && e.ticket === undefined) {
			const steps = stepsOf(e);
			read = steps.every((s) => FIXABLE.includes(s.cause))
				? { kind: 'fixable', back: { steps, review: handedReviewOf(e) } }
				: leftAlone(handedFor(steps));
		} else if (e.whileHandedBack === true) continue;
		else if (stopEntry(e)) read = leftAlone('a person stopped it');
		else if (e.kind === 'fault') read = leftAlone(handedFor([{ cause: e.cause ?? 'unknown' }]));
		else if (e.kind === 'stranded') read = leftAlone(handedFor([{ cause: 'stranded' }]));
		else if (e.kind === 'buildStarted' || e.kind === 'pullFix' || e.kind === 'conflictFix')
			read = leftAlone(NO_RECORD);
	}
	return taken ? leftAlone('a person took it over') : read;
}

// The Signal a Feature was handed back with, when that is all it carries (a stray ready, and working where `held`, count as nothing); null when it carries none, or the Go or working too. Needs a person comes first where a person put on both.
export function handedSignal(signals: readonly Signal[]): HandedBack['signal'] | null {
	const on = featureSignals(signals);
	if (on.some((s) => s !== 'needsInfo' && s !== 'human')) return null;
	if (on.includes('human')) return 'human';
	return on.includes('needsInfo') ? 'needsInfo' : null;
}

// Where a Feature with an open pull request stands for a Conflict fix: in line, as one that waits on nobody; handed back, on terms a fix may run beside or not; or out, with the Go, working or another Signal on it.
export type DraftPlace =
	| { readonly kind: 'inLine' }
	| { readonly kind: 'handedBack'; readonly back: HandedBack }
	| { readonly kind: 'leftAlone'; readonly why: string }
	| { readonly kind: 'out' };

// The one rule for which drafts a Conflict fix counts, by the Feature's Signals and its Logbook on this machine, which is read only for a Feature that was handed back: the pass (src/queue.ts) and `nightjar ui` both go by it. Whether the Feature is open and the person's is the caller's to know.
export function draftPlace(
	signals: readonly Signal[],
	logbook: () => readonly LogbookEntry[]
): DraftPlace {
	if (featureSignals(signals).length === 0) return { kind: 'inLine' };
	const signal = handedSignal(signals);
	if (signal === null) return { kind: 'out' };
	const handed = handedDraftOf(logbook());
	return handed.kind === 'leftAlone'
		? handed
		: { kind: 'handedBack', back: { signal, ...handed.back } };
}

// The steps of a hand-back with those a Conflict fix added, in the order of every hand-back's steps. A Tripwire step takes in the added files, and an added file replaces the one of its name, as its content is the newer.
export function withSteps(
	earlier: readonly HandBackStep[],
	added: readonly HandBackStep[]
): readonly HandBackStep[] {
	const tripped = new Map<string, SteppedTripwire>();
	for (const t of [...earlier, ...added].flatMap((s) => s.tripwires ?? [])) tripped.set(t.file, t);
	const causes = new Set(earlier.map((s) => s.cause));
	return rankSteps([...earlier, ...added.filter((s) => !causes.has(s.cause))]).map((step) =>
		step.cause === 'tripwire' ? { ...step, tripwires: [...tripped.values()] } : step
	);
}
