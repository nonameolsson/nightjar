// A Cause (GLOSSARY.md): why a Feature was handed to a person, one of a fixed list the build records where it hands the Feature back, and never guesses from the reason's text afterwards. The page, the Status note and any other UI say a Cause in these words, through `causeWords`. It loads no other module, so @nonameolsson/nightjar/run exports it as it is.
import type { Cause, HandBackStep } from './status-shape.js';

export type { Cause, HandBackStep, SteppedTripwire } from './status-shape.js';

// Where a Cause's move is made, as a button or link a row gives: Answer on the Tracker, the Feature on the Tracker, its pull request, Give the Go, or the Feature's own drawer, which holds what the page knows of it.
export type CauseAct = 'answer' | 'tracker' | 'pull' | 'go' | 'feature';

// What a Cause says: its label, a few plain words a heading or a card's headline holds; its move, one sentence that tells the person what to do; and its acts, where that move is made, the first the main one.
export interface CauseWords {
	readonly label: string;
	readonly move: string;
	readonly acts: readonly CauseAct[];
}

// Each Cause's words, in the order a person reads them: their own moves first, then the machine's, then the one nothing recorded. A Record, so a Cause added to the type without words does not compile.
const WORDS: Readonly<Record<Cause, CauseWords>> = {
	question: {
		label: 'Question to answer',
		move: 'Answer the questions on the Tracker, then give the Go again.',
		acts: ['answer']
	},
	outOfReach: {
		label: 'Out of reach',
		move: 'Change the Feature or its Tickets so Nightjar can build them, or build it yourself.',
		acts: ['tracker']
	},
	contract: {
		label: 'Ticket to fix',
		move: 'Fix what the comment names, then give the Go again.',
		acts: ['tracker']
	},
	review: {
		label: 'Review not satisfied',
		move: 'Settle what the Review left open on the pull request, or merge it as it stands.',
		acts: ['pull']
	},
	check: {
		label: 'Check failed',
		move: "Make the repo's check pass on the branch, then give the Go again.",
		acts: ['go', 'pull']
	},
	pullChecks: {
		label: 'Pull checks red',
		move: 'Fix the failing Pull checks on the pull request.',
		acts: ['pull']
	},
	conflict: {
		label: 'Merge conflict',
		move: 'Resolve the conflict on the branch, then give the Go again.',
		acts: ['go', 'pull']
	},
	changes: {
		label: 'Changes requested',
		move: 'Answer the request for changes on the pull request, or give the Go to have Nightjar try again.',
		acts: ['pull', 'go']
	},
	note: {
		label: 'Note to read',
		move: 'Read the note on the pull request; it holds findings, not code.',
		acts: ['pull']
	},
	machine: {
		label: 'Machine problem',
		move: 'Fix what failed on the machine that ran Nightjar (its setup, git, signing or the sandbox), then give the Go again.',
		acts: ['go']
	},
	passing: {
		label: 'Passing fault',
		move: 'Give the Go again once the network or the service is back.',
		acts: ['go']
	},
	stranded: {
		label: 'Stranded',
		move: 'Give the Go again, and Nightjar goes on from where it stopped.',
		acts: ['feature', 'go']
	},
	tripwire: {
		label: 'Tripwire',
		move: 'Read the Tripwires on the pull request: undo a change you do not want, or name its file in the Feature, then give the Go again.',
		acts: ['pull', 'go']
	},
	secretFound: {
		label: 'Secret found',
		move: "Revoke the secret, remove it from the branch's history, then give the Go again.",
		acts: ['go', 'feature']
	},
	unknown: {
		label: 'Cause unknown',
		move: 'Read the reason and the Next step, then do what they ask.',
		acts: ['feature']
	}
};

// Every Cause, in the order of `WORDS`: a person's own moves first, then the machine's, then the one nothing recorded.
export const CAUSES = [
	'question',
	'outOfReach',
	'contract',
	'review',
	'check',
	'pullChecks',
	'conflict',
	'changes',
	'note',
	'machine',
	'passing',
	'stranded',
	'tripwire',
	'secretFound',
	'unknown'
] as const satisfies readonly Cause[];

// A Cause added to the type and left out of CAUSES does not compile.
const _everyCauseListed: [Exclude<Cause, (typeof CAUSES)[number]>] extends [never] ? true : never =
	true;

// A Cause's label and move.
export const causeWords = (cause: Cause): CauseWords => WORDS[cause];

// A Cause's move as the page says it, on a Your move row and in the side panel alike, so the two never differ: a Cause settled on the pull request says so only where the Feature has one (`pull`), and a move that ends without Give the Go says what happens instead.
export function causeMove(cause: Cause, pull: boolean): string {
	if (!pull) {
		if (cause === 'review') return 'Settle what the Review left open, then give the Go again.';
		if (cause === 'note') return 'Read the note it left.';
		if (cause === 'tripwire')
			return 'Read its Tripwires: undo a change you do not want, or name its file in the Feature, then give the Go again.';
	}
	if (cause === 'outOfReach')
		return 'Change the Feature or its Tickets so Nightjar can build them, then give the Go again, or build it yourself.';
	if (cause === 'review')
		return `${WORDS.review.move} Requesting changes there starts a new round, so it needs no Go.`;
	if (cause === 'pullChecks')
		return `${WORDS.pullChecks.move} A push there runs them again, so it needs no Go.`;
	return WORDS[cause].move;
}

// The Article of docs/articles/ (a file's name without `.md`) that explains a comment about a Cause, which the comment's footer links: the Go for what a person answers or decides, the pull request for what it holds, the red check, and Troubleshooting for the machine's.
export const causeArticle = (cause: Cause): string => {
	switch (cause) {
		case 'review':
		case 'changes':
		case 'tripwire':
		case 'secretFound':
		case 'conflict':
		case 'pullChecks':
			return 'pull-request';
		case 'check':
			return 'red-check';
		case 'machine':
		case 'passing':
		case 'stranded':
			return 'troubleshooting';
		case 'question':
		case 'outOfReach':
		case 'contract':
		case 'note':
		case 'unknown':
			return 'the-go';
	}
};

// A Cause family: the Causes whose moves are of one kind, so Today's Your move can group a long list into a few heads a person reads at a glance. Each family names the move its Causes share; each Cause keeps its own label on its row.
export type CauseFamily = 'decide' | 'code' | 'machine' | 'held' | 'unknown';

// Each family's name and its Causes, in the order Your move lists them: what was held for safety, as a secret or a guarded change cannot wait behind a network fault; then what only the person can decide, then code to fix, then the machine, then what nothing recorded. Every Cause is in exactly one, which a spec holds.
export const CAUSE_FAMILIES: readonly {
	readonly family: CauseFamily;
	readonly name: string;
	readonly causes: readonly Cause[];
}[] = [
	{ family: 'held', name: 'Held for safety', causes: ['tripwire', 'secretFound'] },
	{
		family: 'decide',
		name: 'Answer or decide',
		causes: ['question', 'outOfReach', 'contract', 'review', 'changes', 'note']
	},
	{ family: 'code', name: 'Fix the code', causes: ['check', 'pullChecks', 'conflict'] },
	{ family: 'machine', name: 'Fix the machine', causes: ['machine', 'passing', 'stranded'] },
	{ family: 'unknown', name: 'Cause unknown', causes: ['unknown'] }
];

// Whether a value read from a file is a Cause this code knows.
export const isCause = (value: unknown): value is Cause => CAUSES.some((cause) => cause === value);

// The Cause a file recorded: unknown when it recorded none, as one written before Causes were, or one this code does not know, as a newer Nightjar's.
export const causeOf = (value: unknown): Cause => (isCause(value) ? value : 'unknown');

// The kind of move a Hand-back step asks (GLOSSARY.md): a question only the person can answer, a hold for safety, or anything else to read or fix.
export type StepKind = 'question' | 'hold' | 'other';

// Every Cause in the order a hand-back lists its steps (docs/adr/0066-the-page-is-where-a-person-acts-and-the-tracker-never-misleads.md): questions first, as a pick can change the branch and with it what a Tripwire is about; then the holds for safety; then the rest, a person's own moves before the machine's, and unknown last.
export const STEP_RANK = [
	'review',
	'question',
	'tripwire',
	'secretFound',
	'outOfReach',
	'contract',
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

// A Cause added to the type and left out of STEP_RANK does not compile.
const _everyCauseRanked: [Exclude<Cause, (typeof STEP_RANK)[number]>] extends [never]
	? true
	: never = true;

// Which kind of move each Cause's step asks. A Record, so a Cause added without a kind does not compile.
const STEP_KINDS: Readonly<Record<Cause, StepKind>> = {
	review: 'question',
	question: 'question',
	tripwire: 'hold',
	secretFound: 'hold',
	outOfReach: 'other',
	contract: 'other',
	check: 'other',
	pullChecks: 'other',
	conflict: 'other',
	changes: 'other',
	note: 'other',
	machine: 'other',
	passing: 'other',
	stranded: 'other',
	unknown: 'other'
};

// The kind of move a Cause's step asks.
export const stepKind = (cause: Cause): StepKind => STEP_KINDS[cause];

// Hand-back steps in the order of STEP_RANK; steps of one Cause keep the order they came in.
export const rankSteps = <T extends { readonly cause: Cause }>(steps: readonly T[]): T[] =>
	steps
		.map((step, i) => ({ step, i, rank: STEP_RANK.indexOf(step.cause) }))
		.sort((a, b) => a.rank - b.rank || a.i - b.i)
		.map(({ step }) => step);

// The Hand-back steps a recorded hand-back asks, in order: the steps it recorded, or, for one that recorded none (written before Nightjar recorded steps, or by a hand-back that asks one move), one step of its Cause, unknown when it recorded none, with the Blocking Features it named.
export const stepsOf = (handed: {
	readonly cause?: Cause;
	readonly steps?: readonly HandBackStep[];
	readonly blocking?: readonly string[];
}): readonly HandBackStep[] =>
	handed.steps !== undefined && handed.steps.length > 0
		? handed.steps
		: [
				{
					cause: handed.cause ?? 'unknown',
					...(handed.blocking === undefined ? {} : { blocking: handed.blocking })
				}
			];
