// What a person can do when a Feature was handed back because its Review still asks for changes, each choice with the one line that says what it starts (a flag in it as a `backticked` code span). `nightjar ui` shows the ones by hand in the Feature page's status box and Give the Go on the Session page; they are exported through `@nonameolsson/nightjar/run` so another UI says the same words.
import { AXIS_NAMES } from './prompt.js';
import type { HandedReview, OpenIssue } from './status-shape.js';

// Each choice a person has when a Review still asks for changes, by its id.
export type ReviewChoiceId = 'giveGo' | 'replyThenGo' | 'byHand' | 'accept';

// One choice a person has when a Review still asks for changes: its id, its name, and the one line that says what it starts.
export interface ReviewChoice {
	readonly id: ReviewChoiceId;
	// the choice's name
	readonly label: string;
	// what it starts, in one line
	readonly line: string;
}

const CHOICES: Readonly<Record<ReviewChoiceId, ReviewChoice>> = {
	giveGo: {
		id: 'giveGo',
		label: 'Give the Go',
		line: 'A Session fixes what it can: a new build acts on any replies, then runs the Review again with fresh Review rounds.'
	},
	replyThenGo: {
		id: 'replyThenGo',
		label: 'Reply in the Review thread',
		line: 'Start your reply with the letter of your Choice. Once each of your Open issues has one, a Feedback round acts on them: by itself under `--watch`, else at your next Give the Go.'
	},
	byHand: {
		id: 'byHand',
		label: 'Fix it by hand',
		line: 'Push your fix to the branch, then mark the pull request ready.'
	},
	accept: {
		id: 'accept',
		label: 'Accept',
		line: 'Mark the pull request ready as it is; its Open issues stay listed on it.'
	}
};

// Give the Go's line where a person's issue is open: a Go before the reply runs the Review again, which raises the same issue, as a Review round is never given a person's issues
export const GO_AFTER_REPLY =
	'Once you have replied: a new build acts on your reply, then runs the Review again.';

// A card's move for a hand-back whose Review left nothing for the person to answer, in the words of the Feature page's status box (src/feature-status.ts), so no view sends the person to settle what a Session fixes: the Go, after the merge conflict where that is the person's
export const REVIEW_READY = 'Ready for the Go: a Session can fix what the Review left open.';
// the same on a Build of the Fleet, which reads no pull request and so cannot tell of its conflict
export const REVIEW_FOR_SESSION = 'A Session can fix what the Review left open: give the Go again.';
export const REVIEW_AFTER_CONFLICT =
	'Resolve the conflict with the base branch, then give the Go: a Session can fix what the Review left open.';

// The choices in the order to list them: Give the Go first when every Open issue is a Session's to fix (also when none was recorded), the reply in the Review thread first when any is a person's to settle, so the question is answered before a build is spent.
export function reviewChoices(
	open: readonly Pick<OpenIssue, 'fix'>[] = []
): readonly ReviewChoice[] {
	const person = open.some((issue) => issue.fix === 'person');
	return [
		...(person ? [CHOICES.replyThenGo, CHOICES.giveGo] : [CHOICES.giveGo, CHOICES.replyThenGo]),
		CHOICES.byHand,
		CHOICES.accept
	];
}

// The line a Fleet row and a Your move card say of a Review hand-back: the first Open issue with its axis, and "+N more" when there are others; null with no Open issue, so the caller keeps its reason line.
export function firstOpenIssueLine(open: readonly OpenIssue[] | undefined): string | null {
	const [first, ...rest] = open ?? [];
	if (first === undefined) return null;
	const axis = first.axis === undefined ? '' : `${AXIS_NAMES[first.axis]}: `;
	const more = rest.length === 0 ? '' : ` +${String(rest.length)} more`;
	return `${axis}${first.text}${more}`;
}

// The words a Review hand-back's reason starts with (`handReview`, src/build.ts): the only way to tell a hand-back from before Nightjar recorded its Open issues from one for a question or a note.
const REVIEW_REASONS = [
	'its Review still asks for changes',
	'its Review left issues for a person to settle',
	/^its Review round \d+ was thrown away/
] as const;

// Whether a Build was handed back for its Review: it recorded what the Review left, or its reason is one of the three `handReview` gives.
export function handedForReview(reason: string | null, handed: HandedReview | null): boolean {
	if (handed !== null) return true;
	if (reason === null) return false;
	return REVIEW_REASONS.some((r) =>
		typeof r === 'string' ? reason.startsWith(r) : r.test(reason)
	);
}
