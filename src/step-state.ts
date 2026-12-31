// Where each Hand-back step stands (GLOSSARY.md), by what the page knows a person did since the hand-back, and which of them hold Give the Go (docs/adr/0066). The cards, the drawer, the Feature page's To settle tab and its status all ask here, so none of them counts a step another calls done. It draws nothing.
import { createHash } from 'node:crypto';
import type { HandBackStep } from './cause.js';
import type { OpenIssue, ReviewRounds, SteppedTripwire } from './status-shape.js';
import { personsOf, stepFiles, stepName } from './step-words.js';
import type { TripwireCall } from './tripwires.js';

// A person's call on a Tripwire's file, as the Feature page shows it: keep or undo, who made it and when
export interface CallMade {
	readonly call: TripwireCall;
	readonly by: string;
	readonly at: string;
}

// What the page knows a person has done on a hand-back's steps. `picked` and `called` are null where the page cannot learn it, or cannot take it, so it holds no Go that nothing on it could free.
export interface Settled {
	// the questions a person has answered, by `answerKey`: sent from the page, or a pick read back from the Code host
	readonly picked?: ReadonlySet<string> | null;
	// the files a person has pressed Keep this change or Undo it on
	readonly called?: ReadonlySet<string> | null;
	// those calls, the latest of each file
	readonly calls?: ReadonlyMap<string, CallMade>;
}

// `done`, a Review step whose every person's issue has a pick, sent from the page or read back from the Code host, or a Tripwire step whose every file the person kept; `asked`, a Tripwire step whose every file has the person's call and one of them is to undo, which the next build does before anything else; else `todo`, as the page cannot tell any other step done until the next build.
export type StepState = 'todo' | 'asked' | 'done';

export function stepStands(
	step: HandBackStep,
	open: readonly OpenIssue[],
	{ picked, calls }: Settled
): StepState {
	if (step.cause === 'tripwire') {
		const made = stepFiles(step).map((f) => calls?.get(f)?.call);
		if (made.length === 0 || made.includes(undefined)) return 'todo';
		return made.every((c) => c === 'keep') ? 'done' : 'asked';
	}
	if (step.cause !== 'review') return 'todo';
	const person = personsOf(step, open);
	return person.length > 0 && person.every((i) => isPicked(i, picked)) ? 'done' : 'todo';
}

// A Tripwire by its file and the content a person is asked about: a file whose content changed since is asked about anew
export const tripKey = (t: SteppedTripwire): string => `${t.file}\n${String(t.content)}`;

// What starts the key of an answer to an issue the Code host names no question for
export const WORDS_KEY = 'issue:';

// What a person's answer to an issue is kept under: the question the Code host names it by, else, for an issue answered in words, one made of what it says and where. Unlike a question's id that one does not name its Review, so a reply from before the last hand-back is left out as it is read (`sentReplies`).
export const answerKey = (issue: OpenIssue): string =>
	issue.question ??
	`${WORDS_KEY}${createHash('sha256')
		.update(JSON.stringify([issue.text, issue.path ?? '', issue.line ?? 0]))
		.digest('hex')
		.slice(0, 16)}`;

// Whether a person's issue has its answer: a pick on its question, or words the page posted on one with no Choices
export const isPicked = (issue: OpenIssue, picked: Settled['picked']) =>
	picked?.has(answerKey(issue)) === true;

// Whether a step holds Give the Go until it is settled (docs/adr/0066): the person's Open issues of a Review that have Choices, until each has a pick, and a Tripwire until each of its files has Keep or Undo. A Review's issue with no question to pick on is seen settled only where the page posted the answer, and a Ticket's question is answered on the Tracker, where the page can't see it done, so neither holds anything, as on the Tracker (`settledSteps`, src/step-ticks.ts). Any other step only a build can settle, so it does not hold it either.
function holdsTheGo(
	step: HandBackStep,
	open: readonly OpenIssue[],
	{ picked = new Set(), called = new Set() }: Settled = {}
): boolean {
	if (step.cause === 'review')
		return (
			picked !== null &&
			personsOf(step, open).some((i) => i.question !== undefined && !picked.has(i.question))
		);
	if (step.cause === 'tripwire')
		return called !== null && stepFiles(step).some((file) => !called.has(file));
	return false;
}

// The steps of one hand-back that hold Give the Go. A lone Tripwire holds nothing: a Go is one of the ways to lift it (docs/adr/0050), and with no step beside it the person who gives it has seen its file.
export const stepsHolding = (
	steps: readonly HandBackStep[],
	open: readonly OpenIssue[],
	settled?: Settled
): HandBackStep[] =>
	steps.filter(
		(s) => !(steps.length < 2 && s.cause === 'tripwire') && holdsTheGo(s, open, settled)
	);

// Why Give the Go waits, in the words a held Go says beside it ("Pick a Choice first"), by the first step that holds it. Null where none does.
export function goWaitsFor(
	steps: readonly HandBackStep[],
	open: readonly OpenIssue[],
	settled?: Settled
): string | null {
	const [first] = stepsHolding(steps, open, settled);
	return first === undefined ? null : `${stepName(first, open).replace(/`/g, '')} first`;
}

export const hasChoices = (issue: OpenIssue) =>
	issue.choices !== undefined && issue.choices.length > 0;

// The pull request has had every automatic Feedback round it may (`limits.feedbackRounds`), so picks start no round and only a Go acts on them
export const atFeedbackLimit = (feedback?: ReviewRounds) =>
	feedback !== undefined && feedback.used >= feedback.limit;

// Whether the picks alone move the Feature on: a `--watch` run is on, the Go is not, and every person's issue has Choices, so each reply can pick one and a Feedback round starts by itself once each has its pick (GLOSSARY.md, Feedback round). An issue with no Choices has no pick to make, so its reply waits for a Go.
export const picksAreEnough = (
	person: readonly OpenIssue[],
	run: { readonly watching?: boolean | undefined; readonly on?: boolean | undefined },
	feedback?: ReviewRounds
) =>
	run.watching === true &&
	run.on !== true &&
	person.length > 0 &&
	person.every(hasChoices) &&
	!atFeedbackLimit(feedback);
