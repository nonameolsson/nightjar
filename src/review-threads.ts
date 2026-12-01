// The build's last Review as a Code host posts it (GLOSSARY.md, Review thread): one review whose top text is the verdict and the summary, with a Review thread for each issue on a line of the diff.
import { endsWithFooter, FOOTER, withFooter } from './footer.js';
import { issueLine, problemText, type Review, type ReviewIssue } from './prompt.js';

// An issue on a line of the diff's new side, which starts a Review thread of its own.
export interface LineIssue {
	readonly file: string;
	readonly line: number;
	readonly problem: string;
	readonly fix: ReviewIssue['fix'];
}

export interface PlacedIssues {
	// one Review thread each, in the Review's order; two on one line are two threads
	readonly threads: readonly LineIssue[];
	// the rest, which the top text lists as `file:line`: one with no line, or on a line or in a file the diff lacks
	readonly apart: readonly ReviewIssue[];
}

// The Review's answer is the Coding agent's, so an issue's line is checked, not trusted.
const isLine = (line: unknown): line is number =>
	typeof line === 'number' && Number.isInteger(line) && line > 0;

// Sorts the Review's issues before posting, since GitHub refuses a whole review when one of its line comments is off the diff. `onDiff` says whether a line of a file is on the new side of the pull request's diff.
export function placeIssues(
	issues: readonly ReviewIssue[],
	onDiff: (file: string, line: number) => boolean
): PlacedIssues {
	const threads: LineIssue[] = [];
	const apart: ReviewIssue[] = [];
	for (const issue of issues) {
		const { line } = issue;
		if (isLine(line) && onDiff(issue.file, line)) {
			threads.push({ file: issue.file, line, problem: issue.problem, fix: issue.fix });
		} else {
			apart.push(issue);
		}
	}
	return { threads, apart };
}

// How the top text starts, before the verdict.
const HEADING = '**Nightjar review: ';

// The review's top text: the verdict, the summary, then each issue in `listed`, then a link to the `earlier` review it replaces when there is one, ending with the footer. Given every issue and no earlier review, it is the plain comment a Code host without postReview gets.
export function reviewText(
	review: Review,
	listed: readonly ReviewIssue[] = review.issues,
	earlier?: string
): string {
	const verdict = review.verdict === 'approve' ? 'approve' : 'changes';
	const issues = listed.map(issueLine).join('\n');
	const replaces = earlier === undefined ? '' : `\n\nReplaces [the earlier review](${earlier}).`;
	return `${HEADING}${verdict}**\n\n${review.summary}${issues ? `\n\n${issues}` : ''}${replaces}${FOOTER}`;
}

// Whether a comment is a review's top text, or the plain comment a Code host without postReview gets: it starts with the verdict and ends with the footer. A Code host that keeps the top text in a comment, as Azure Repos does, finds the earlier review by it.
export const isReviewText = (body: string): boolean =>
	body.startsWith(HEADING) && endsWithFooter(body);

// A comment in a thread on a line of the diff, by the login that wrote it.
export interface ThreadComment {
	readonly author: string;
	readonly body: string;
}

// Whether a thread is a Review thread: `me`, the signed-in account, started it with a comment that ends with the footer. A thread a person started is never one, even when Nightjar answered in it.
export function isReviewThread(comments: readonly ThreadComment[], me: string): boolean {
	const [first] = comments;
	return first !== undefined && first.author === me && endsWithFooter(first.body);
}

// Whether a person replied in the thread: a comment after the first by another login, or one without the footer.
export const personReplied = (comments: readonly ThreadComment[], me: string): boolean =>
	comments.slice(1).some((c) => c.author !== me || !endsWithFooter(c.body));

// Whether a later Review resolves this unresolved thread: an earlier Review's thread no person replied in. One a person replied in stays open until a person resolves it.
export const resolvedByLaterReview = (comments: readonly ThreadComment[], me: string): boolean =>
	isReviewThread(comments, me) && !personReplied(comments, me);

// A Review thread's first comment: the issue's problem, marked when it is a person's to settle, ending with the footer, so it is never Feedback.
export const threadText = (issue: LineIssue): string => withFooter(problemText(issue));
