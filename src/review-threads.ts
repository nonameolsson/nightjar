// The build's last Review as a Code host posts it (GLOSSARY.md, Review thread): one review whose top text is the verdict and the summary, with a Review thread for each issue on a line of the diff.
import { FOOTER, withFooter } from './footer.js';
import { issueLine, type Review, type ReviewIssue } from './prompt.js';

// An issue on a line of the diff's new side, which starts a Review thread of its own.
export interface LineIssue {
	readonly file: string;
	readonly line: number;
	readonly problem: string;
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
			threads.push({ file: issue.file, line, problem: issue.problem });
		} else {
			apart.push(issue);
		}
	}
	return { threads, apart };
}

// The review's top text: the verdict, the summary, then each issue in `listed`, ending with the footer. Given every issue, it is the plain comment a Code host without postReview gets.
export function reviewText(review: Review, listed: readonly ReviewIssue[] = review.issues): string {
	const verdict = review.verdict === 'approve' ? 'approve' : 'changes';
	const issues = listed.map(issueLine).join('\n');
	return `**Nightjar review: ${verdict}**\n\n${review.summary}${issues ? `\n\n${issues}` : ''}${FOOTER}`;
}

// A Review thread's first comment: the issue's problem, ending with the footer, so it is never Feedback.
export const threadText = (issue: LineIssue): string => withFooter(issue.problem);
