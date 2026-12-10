// The build's last Review as a Code host posts it (GLOSSARY.md, Review thread): one review whose top text is the verdict and the summary, with a Review thread for each issue on a line of the diff.
import type { ChoiceQuestion, Feedback } from './code-host.js';
import { endsWithFooter, FOOTER, withFooter } from './footer.js';
import {
	AXIS_NAMES,
	axisText,
	choiceLines,
	issueLine,
	MAX_CHOICES,
	MIN_CHOICES,
	PERSON_MARK,
	problemText,
	REPLY_LINE,
	REVIEW_AXES,
	type Choice,
	type Review,
	type ReviewIssue
} from './prompt.js';

// An issue on a line of the diff's new side, which starts a Review thread of its own.
export interface LineIssue {
	readonly file: string;
	readonly line: number;
	readonly problem: string;
	readonly fix: ReviewIssue['fix'];
	// the Review's axis that found it, which its thread names
	readonly axis?: ReviewIssue['axis'];
	// the Choices a person's issue offers, which its thread lists
	readonly choices?: ReviewIssue['choices'];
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
			const { file, problem, fix, axis, choices } = issue;
			threads.push({
				file,
				line,
				problem,
				fix,
				...(axis === undefined ? {} : { axis }),
				...(choices === undefined ? {} : { choices })
			});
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
	const replaces = earlier === undefined ? '' : `\n\nReplaces [the earlier review](${earlier}).`;
	return `${HEADING}${verdict}**\n\n${body(review, listed)}${replaces}${FOOTER}`;
}

// A list of issues after a blank line, or nothing for none.
const list = (issues: readonly ReviewIssue[]) =>
	issues.length === 0 ? '' : `\n\n${issues.map(issueLine).join('\n')}`;

// The summary and the issues `listed`. A Review on its axes shows Standards and Spec side by side: each axis's summary, or why it has none, with its own issues under it.
function body(review: Review, listed: readonly ReviewIssue[]): string {
	const { axes } = review;
	if (axes === undefined) return `${review.summary}${list(listed)}`;
	const blocks = REVIEW_AXES.map(
		(axis) => `${axisText(axis, axes[axis])}${list(listed.filter((i) => i.axis === axis))}`
	);
	// an issue with no axis, as only a Review built by hand has
	const loose = listed.filter((i) => i.axis === undefined);
	return `${blocks.join('\n\n')}${list(loose)}`;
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

// A Review thread's first comment: the axis that found the issue, when it has one, then its problem, marked when it is a person's to settle, then a line for each Choice and how to reply when it offers any, ending with the footer, so it is never Feedback.
export function threadText(issue: LineIssue): string {
	const axis = issue.axis === undefined ? '' : `**${AXIS_NAMES[issue.axis]}**: `;
	const choices = choiceLines(issue.choices);
	const offer = choices.length === 0 ? '' : `\n\n${choices.join('\n\n')}\n\n${REPLY_LINE}`;
	return withFooter(`${axis}${problemText(issue)}${offer}`);
}

// A person's issue with Choices, as `readQuestion` reads it back from the comment that asks it.
export interface AskedQuestion {
	// without its axis or the mark that it is a person's to settle
	readonly problem: string;
	readonly choices: readonly Choice[];
}

// One Choice's line as `choiceLine` writes it: its letter, `(recommended)` on the first, then its label and what follows.
const CHOICE_LINE = /^\*\*([A-Z])\*\* ?(\(recommended\))?: (.*)$/;

const SIGNATURE = FOOTER.trim();

// A Review thread's first comment read back into the problem and the Choices `threadText` wrote in it; null for one that offers no Choices, or that is not Nightjar's (it lacks the footer). A Code host keeps only the words it posted, so this is how it knows a thread's Choices. A label holding `. ` is split at its first one, which leaves the Choice's words whole when joined again.
export function readQuestion(body: string): AskedQuestion | null {
	const text = body.replace(/\r\n/g, '\n').trimEnd();
	if (!endsWithFooter(text)) return null;
	const blocks = text
		.slice(0, text.length - SIGNATURE.length)
		.trim()
		.split(/\n{2,}/)
		.map((b) => b.trim());
	if (blocks.at(-1) !== REPLY_LINE) return null;
	let first = blocks.length - 1;
	while (first > 0 && CHOICE_LINE.test(blocks[first - 1] ?? '')) first -= 1;
	const lines = blocks.slice(first, -1);
	if (lines.length < MIN_CHOICES || lines.length > MAX_CHOICES || first === 0) return null;
	const choices: Choice[] = [];
	for (const [n, line] of lines.entries()) {
		const [, letter = '', recommended, rest = ''] = CHOICE_LINE.exec(line) ?? [];
		if (letter !== String.fromCharCode(65 + n)) return null;
		const cut = rest.indexOf('. ');
		choices.push({
			letter,
			label: cut === -1 ? rest.trim() : rest.slice(0, cut).trim(),
			consequence: cut === -1 ? '' : rest.slice(cut + 2).trim(),
			recommended: recommended !== undefined
		});
	}
	const axes = Object.values(AXIS_NAMES).map((name) => `**${name}**: `);
	let problem = blocks.slice(0, first).join('\n\n');
	const axis = axes.find((a) => problem.startsWith(a));
	if (axis !== undefined) problem = problem.slice(axis.length);
	if (problem.endsWith(` ${PERSON_MARK}`)) problem = problem.slice(0, -PERSON_MARK.length - 1);
	return { problem: problem.trim(), choices };
}

// A reply's first word, a letter, then `.`, `)`, `:` or `,` or nothing, then the rest of the reply.
const PICK = /^([a-z])[.):,]?(?=\s|$)\s*([\s\S]*)$/i;

// The Choice a reply picks, and the rest of it as the note: its first word is one of `choices`' letters, in either case, optionally followed by `.`, `)`, `:` or `,`. Null for any other reply, which is Feedback as before.
export function readPick(
	body: string,
	choices: readonly Choice[]
): { readonly letter: string; readonly note: string } | null {
	const said = PICK.exec(body.trim());
	if (said === null) return null;
	const letter = (said[1] ?? '').toUpperCase();
	if (!choices.some((c) => c.letter === letter)) return null;
	return { letter, note: (said[2] ?? '').trim() };
}

// A reply in the thread of `question`, with its pick set when it is trusted and picks one of the question's Choices; else as it was. An untrusted author's reply never picks.
export function pickedIn(
	reply: Feedback,
	question: { readonly id: string; readonly choices: readonly Choice[] }
): Feedback {
	if (!reply.trusted) return reply;
	const pick = readPick(reply.body, question.choices);
	return pick === null ? reply : { ...reply, pick: { question: question.id, ...pick } };
}

// Each asked question with its latest trusted pick among `feedback`, by time, the later of two at one moment as `feedback` lists them.
export function questionsWith(
	asked: readonly (AskedQuestion & { readonly id: string })[],
	feedback: readonly Feedback[]
): ChoiceQuestion[] {
	return asked.map((q) => {
		const picks = feedback.filter((f) => f.trusted && f.pick?.question === q.id);
		const latest = picks.reduce<Feedback | undefined>(
			(last, f) => (last === undefined || f.at >= last.at ? f : last),
			undefined
		);
		const { id, problem, choices } = q;
		return { id, problem, choices, ...(latest === undefined ? {} : { pick: latest }) };
	});
}
