// The words of a Hand-back step (GLOSSARY.md), which the page and the Status note both say: its name, why it asks, and what it points at (docs/adr/0066). It loads no module of the page at run time, so the build may say them.
import type { Cause, HandBackStep, OpenIssue } from './status-shape.js';
import { idMark } from './view-text.js';

// Each Cause's step, in a few words in the imperative, where what the step points at does not change them. A Record, so a Cause added without a name does not compile.
const STEP_NAMES: Readonly<Record<Cause, string>> = {
	question: 'Answer the question',
	outOfReach: 'Change the Feature, or build it yourself',
	contract: "Fix the Ticket's body",
	review: 'Settle the Review',
	check: 'Make the check pass',
	pullChecks: 'Fix the Pull checks',
	conflict: 'Resolve the conflict',
	changes: 'Answer the changes asked for',
	note: 'Read the note',
	machine: 'Fix the machine',
	passing: 'Wait for the service',
	stranded: 'See what the run left',
	tripwire: 'Keep or undo the guarded change',
	secretFound: 'Remove the secret',
	unknown: 'Read the reason'
};

// The Open issues a Review step asks a person to settle: those it names by their place in the hand-back's list, else every one.
export function stepIssues(step: HandBackStep, open: readonly OpenIssue[]): OpenIssue[] {
	if (step.issues === undefined) return [...open];
	return step.issues.flatMap((i) => {
		const issue = open[i];
		return issue === undefined ? [] : [issue];
	});
}

// The Open issues of a Review step that are the person's to settle.
export const personsOf = (step: HandBackStep, open: readonly OpenIssue[]): OpenIssue[] =>
	stepIssues(step, open).filter((i) => i.fix === 'person');

// Whether a step is a Review's whose every Open issue a Session can fix: it asks the person nothing.
export const isSessions = (step: HandBackStep, open: readonly OpenIssue[]): boolean =>
	step.cause === 'review' &&
	stepIssues(step, open).length > 0 &&
	personsOf(step, open).length === 0;

// Each file a Tripwire step points at, once, in the order it names them.
export const stepFiles = (step: HandBackStep): string[] => [
	...new Set((step.tripwires ?? []).map((t) => t.file))
];

// One step's name, a file it points at as a `code span`: "Pick a Choice" for a Review that left a person Choices, "Keep or undo `package.json`" for a Tripwire, else its Cause's own words.
export function stepName(step: HandBackStep, open: readonly OpenIssue[] = []): string {
	if (step.cause === 'review') {
		const person = personsOf(step, open);
		if (person.some((i) => (i.choices?.length ?? 0) > 0)) return 'Pick a Choice';
		if (person.length > 0) return 'Settle your Open issues';
	}
	if (step.cause === 'tripwire') {
		const files = stepFiles(step).map((f) => `\`${f}\``);
		if (files.length === 1) return `Keep or undo ${files[0] ?? ''}`;
		if (files.length === 2) return `Keep or undo ${files[0] ?? ''} and ${files[1] ?? ''}`;
		if (files.length > 2) return `Keep or undo ${String(files.length)} guarded files`;
	}
	if (step.blocking !== undefined && step.blocking.length > 0)
		return `See to ${featuresNamed(step.blocking)} first`;
	return STEP_NAMES[step.cause];
}

// Blocking Features by their ids: "Feature #471", "Features #471 and acme/api#12". A step's name counts more than two.
function featuresNamed(ids: readonly string[]): string {
	const [one = '', two] = ids.map(idMark);
	if (ids.length > 2) return `${String(ids.length)} other Features`;
	return two === undefined ? `Feature ${one}` : `Features ${one} and ${two}`;
}

// Why each Cause asks its step, in one sentence, where what the step points at does not change it. A Record, so a Cause added without one does not compile.
const STEP_WHYS: Readonly<Record<Cause, string>> = {
	question: 'Nightjar has a question only you can answer.',
	outOfReach: 'Nightjar cannot build the Feature as it stands.',
	contract: 'A Ticket does not meet the Ticket contract.',
	review: 'The Review still asks for changes.',
	check: "The repo's check is red on the branch.",
	pullChecks: 'The Pull checks are red on the pull request.',
	conflict: 'The branch conflicts with its base.',
	changes: 'A reviewer asked for changes.',
	note: 'The build wrote a note for you to read.',
	machine: 'Something failed on the machine that ran Nightjar.',
	passing: 'A passing fault stopped the build.',
	stranded: 'The last run ended without an outcome.',
	tripwire: 'The branch changes a guarded file that no Ticket named.',
	secretFound: 'The push holds a secret.',
	unknown: 'The reason was not recorded.'
};

// Why one step asks, in one sentence that names what it points at.
export function stepWhy(step: HandBackStep, open: readonly OpenIssue[] = []): string {
	if (step.cause === 'review') {
		const n = personsOf(step, open).length;
		if (n > 0)
			return `The Review left ${n === 1 ? '1 issue' : `${String(n)} issues`} that only you can settle.`;
	}
	if (step.cause === 'tripwire') {
		const files = stepFiles(step).length;
		if (files > 1) return `The branch changes ${String(files)} guarded files that no Ticket named.`;
	}
	if (step.ticket !== undefined) {
		const ticket = idMark(step.ticket);
		if (step.cause === 'check') return `The repo's check is red after ${ticket}.`;
		if (step.cause === 'machine') return `The repo's check could not run after ${ticket}.`;
	}
	if (step.blocking !== undefined && step.blocking.length > 0)
		return `Tickets here wait until ${step.blocking.length === 1 ? 'another Feature merges' : 'other Features merge'}.`;
	if (step.cause === 'note' && step.workflow !== undefined)
		return `The Workflow \`${step.workflow}\` wrote a note for you to read.`;
	return STEP_WHYS[step.cause];
}
