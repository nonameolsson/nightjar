// A Cause (GLOSSARY.md): why a Feature was handed to a person, one of a fixed list the build records where it hands the Feature back, and never guesses from the reason's text afterwards. The page, the Status note and any other UI say a Cause in these words, through `causeWords`. It loads no other module, so @nonameolsson/nightjar/run exports it as it is.
import type { Cause } from './status-shape.js';

export type { Cause } from './status-shape.js';

// What a Cause says: its label, a few plain words a heading or a card's headline holds, and its move, one sentence that tells the person what to do.
export interface CauseWords {
	readonly label: string;
	readonly move: string;
}

// Each Cause's words, in the order a person reads them: their own moves first, then the machine's, then the one nothing recorded. A Record, so a Cause added to the type without words does not compile.
const WORDS: Readonly<Record<Cause, CauseWords>> = {
	question: {
		label: 'Question to answer',
		move: 'Answer the questions on the Tracker, then give the Go again.'
	},
	outOfReach: {
		label: 'Out of reach',
		move: 'Change the Feature or its Tickets so Nightjar can build them, or build it yourself.'
	},
	review: {
		label: 'Review not satisfied',
		move: 'Settle what the Review left open on the pull request, or merge it as it stands.'
	},
	check: {
		label: 'Check failed',
		move: "Make the repo's check pass on the branch, then give the Go again."
	},
	pullChecks: {
		label: 'Pull checks red',
		move: 'Fix the failing Pull checks on the pull request.'
	},
	conflict: {
		label: 'Merge conflict',
		move: 'Resolve the conflict on the branch, then give the Go again.'
	},
	changes: {
		label: 'Changes requested',
		move: 'Answer the request for changes on the pull request, or give the Go to have Nightjar try again.'
	},
	note: {
		label: 'Note to read',
		move: 'Read the note on the pull request; it holds findings, not code.'
	},
	machine: {
		label: 'Machine problem',
		move: 'Fix what failed on the machine that ran Nightjar (its setup, git, signing or the sandbox), then give the Go again.'
	},
	passing: {
		label: 'Passing fault',
		move: 'Give the Go again once the network or the service is back.'
	},
	stranded: {
		label: 'Stranded',
		move: 'See what the last run left, then give the Go again.'
	},
	unknown: {
		label: 'Cause unknown',
		move: 'Read the reason and the Next step, then do what they ask.'
	}
};

// Every Cause, in the order of `WORDS`: a person's own moves first, then the machine's, then the one nothing recorded.
export const CAUSES = [
	'question',
	'outOfReach',
	'review',
	'check',
	'pullChecks',
	'conflict',
	'changes',
	'note',
	'machine',
	'passing',
	'stranded',
	'unknown'
] as const satisfies readonly Cause[];

// A Cause added to the type and left out of CAUSES does not compile.
const _everyCauseListed: [Exclude<Cause, (typeof CAUSES)[number]>] extends [never] ? true : never =
	true;

// A Cause's label and move.
export const causeWords = (cause: Cause): CauseWords => WORDS[cause];

// Whether a value read from a file is a Cause this code knows.
export const isCause = (value: unknown): value is Cause => CAUSES.some((cause) => cause === value);

// The Cause a file recorded: unknown when it recorded none, as one written before Causes were, or one this code does not know, as a newer Nightjar's.
export const causeOf = (value: unknown): Cause => (isCause(value) ? value : 'unknown');
