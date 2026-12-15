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

// An issue off the diff, with the number of its Decision when it is a person's issue that offers Choices.
export type ApartIssue = ReviewIssue & { readonly decision?: number };

// A person's issue with Choices that has no line on the diff, numbered from 1 in the Review's order, which is answered apart from the Review threads (GLOSSARY.md, Choice).
export interface DecisionIssue extends ReviewIssue {
	readonly decision: number;
	readonly choices: readonly Choice[];
}

export interface PlacedIssues {
	// one Review thread each, in the Review's order; two on one line are two threads
	readonly threads: readonly LineIssue[];
	// the rest, which the top text lists as `file:line`: one with no line, or on a line or in a file the diff lacks
	readonly apart: readonly ApartIssue[];
	// the issues of `apart` that offer Choices, which need a place to be answered: a Decision comment on GitHub, a thread with no file on Azure Repos
	readonly decisions: readonly DecisionIssue[];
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
	const apart: ApartIssue[] = [];
	const decisions: DecisionIssue[] = [];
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
			const { choices } = issue;
			if (issue.fix === 'person' && choices !== undefined && choices.length > 0) {
				const decision: DecisionIssue = { ...issue, decision: decisions.length + 1, choices };
				decisions.push(decision);
				apart.push(decision);
			} else {
				apart.push(issue);
			}
		}
	}
	return { threads, apart, decisions };
}

// How the top text starts, before the verdict.
const HEADING = '**Nightjar review: ';

// What the top text says after an issue that has a Decision comment, as GitHub numbers it.
export const decisionPointer = (decision: number): string => `See Decision ${String(decision)}.`;

// The review's top text: the verdict, the summary, then each issue in `listed`, then a link to the `earlier` review it replaces when there is one, ending with the footer. Given every issue and no earlier review, it is the plain comment a Code host without postReview gets. An issue `placeIssues` gave a Decision is followed by what `pointer` says of its number; a Code host that answers it in a thread of its own says so instead.
export function reviewText(
	review: Review,
	listed: readonly ApartIssue[] = review.issues,
	earlier?: string,
	pointer: (decision: number) => string = decisionPointer
): string {
	const verdict = review.verdict === 'approve' ? 'approve' : 'changes';
	const replaces = earlier === undefined ? '' : `\n\nReplaces [the earlier review](${earlier}).`;
	return `${HEADING}${verdict}**\n\n${body(review, listed, pointer)}${replaces}${FOOTER}`;
}

// A list of issues after a blank line, or nothing for none; an issue with a Decision points to it.
const list = (issues: readonly ApartIssue[], pointer: (decision: number) => string) =>
	issues.length === 0
		? ''
		: `\n\n${issues
				.map((i) =>
					i.decision === undefined ? issueLine(i) : `${issueLine(i)} ${pointer(i.decision)}`
				)
				.join('\n')}`;

// The summary and the issues `listed`. A Review on its axes shows Standards and Spec side by side: each axis's summary, or why it has none, with its own issues under it.
function body(
	review: Review,
	listed: readonly ApartIssue[],
	pointer: (decision: number) => string
): string {
	const { axes } = review;
	if (axes === undefined) return `${review.summary}${list(listed, pointer)}`;
	const blocks = REVIEW_AXES.map(
		(axis) =>
			`${axisText(axis, axes[axis])}${list(
				listed.filter((i) => i.axis === axis),
				pointer
			)}`
	);
	// an issue with no axis, as only a Review built by hand has
	const loose = listed.filter((i) => i.axis === undefined);
	return `${blocks.join('\n\n')}${list(loose, pointer)}`;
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
export function threadText(issue: ReviewIssue): string {
	return withFooter(asking(issue, REPLY_LINE));
}

// An issue as a comment asks it: its axis, its problem, a line for each Choice, then `reply`; no footer.
function asking(issue: ReviewIssue, reply: string): string {
	const axis = issue.axis === undefined ? '' : `**${AXIS_NAMES[issue.axis]}**: `;
	const choices = choiceLines(issue.choices);
	const offer = choices.length === 0 ? '' : `\n\n${choices.join('\n\n')}\n\n${reply}`;
	return `${axis}${problemText(issue)}${offer}`;
}

// What a Decision comment tells a person under its Choices: its number and a letter, as a conversation comment has no thread to reply in.
export const decisionReply = (decision: number): string =>
	`Reply with ${String(decision)} and a letter, or in your own words.`;

// A Decision comment's first block: its number, where its issue sits, and the review it is from, which tells the last Review's Decisions from an earlier one's.
const DECISION_HEAD = /^\*\*Decision (\d+)\*\*[^\n]* \(\[the Review\]\(([^)\s]+)\)\)$/;

// The comment GitHub gets for a person's issue with Choices and no line on the diff (GLOSSARY.md, Choice), top level on the pull request: headed `Decision N`, then the issue as a Review thread asks it, but for the reply line, ending with the footer, so it is never Feedback. `review` is the link of the review `postReview` posted it for.
export function decisionText(issue: DecisionIssue, review: string): string {
	const where = issue.line === undefined ? issue.file : `${issue.file}:${String(issue.line)}`;
	const head = `**Decision ${String(issue.decision)}**: \`${where}\` ([the Review](${review}))`;
	return withFooter(`${head}\n\n${asking(issue, decisionReply(issue.decision))}`);
}

// A Decision comment read back: its number and the review it is from, then the problem and the Choices as `readQuestion` reads a thread's.
export interface AskedDecision extends AskedQuestion {
	readonly number: number;
	readonly review: string;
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
	const blocks = blocksOf(body);
	return blocks === null ? null : askedIn(blocks, REPLY_LINE);
}

// A comment Nightjar wrote as its blank-line-separated blocks without its footer; null for a comment that lacks the footer.
function blocksOf(body: string): string[] | null {
	const text = body.replace(/\r\n/g, '\n').trimEnd();
	if (!endsWithFooter(text)) return null;
	return text
		.slice(0, text.length - SIGNATURE.length)
		.trim()
		.split(/\n{2,}/)
		.map((b) => b.trim());
}

// The problem and the Choices in `blocks`, which end with a block for each Choice and then `reply`.
function askedIn(blocks: readonly string[], reply: string): AskedQuestion | null {
	if (blocks.at(-1) !== reply) return null;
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

// A Decision comment read back into its number, its review's link, the problem and the Choices `decisionText` wrote in it; null for any other comment, one that is not Nightjar's (it lacks the footer) included.
export function readDecision(body: string): AskedDecision | null {
	const [head = '', ...rest] = blocksOf(body) ?? [];
	const named = DECISION_HEAD.exec(head);
	if (named === null) return null;
	const number = Number(named[1]);
	const asked = askedIn(rest, decisionReply(number));
	return asked === null ? null : { ...asked, number, review: named[2] ?? '' };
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

// The words of a person's reply that picks `letter`, as `readPick` reads them back in a Review thread and `pickedInDecision` on the conversation: the letter (`B`), or for a Decision its number and the letter (`2B`), then the note, if any, after a comma or a space. What `nightjar ui` posts for a person who picks on the page (`CodeHost.answer`).
export function pickText(letter: string, note: string, decision?: number): string {
	const said = note.trim();
	if (decision !== undefined) return `${String(decision)}${letter}${said === '' ? '' : ` ${said}`}`;
	return `${letter}${said === '' ? '' : `, ${said}`}`;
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

// A conversation comment's first word that picks a Decision's Choice: its number, then a letter, with room between them, then `.`, `)`, `:` or `,` or nothing, then the rest of the comment.
const DECISION_PICK = /^(\d+)\s*([a-z])[.):,]?(?=\s|$)\s*([\s\S]*)$/i;

// A conversation comment, with its pick set when it is trusted and its first word is a Decision's number and a letter of that Decision's Choices (`2B`, `2 b`). `before` are the Decisions said above it on the conversation, oldest first: of two with one number it picks on the later, so a comment never answers a Decision posted after it. Any other comment, and an untrusted author's, is as it was.
export function pickedInDecision(
	reply: Feedback,
	before: readonly (AskedDecision & { readonly id: string })[]
): Feedback {
	if (!reply.trusted) return reply;
	const said = DECISION_PICK.exec(reply.body.trim());
	if (said === null) return reply;
	const decision = before.findLast((d) => d.number === Number(said[1]));
	const letter = (said[2] ?? '').toUpperCase();
	if (decision === undefined || !decision.choices.some((c) => c.letter === letter)) return reply;
	return { ...reply, pick: { question: decision.id, letter, note: (said[3] ?? '').trim() } };
}

// The latest of `picks` by time, the later of two at one moment as `picks` lists them; undefined for none.
export const latestPick = (picks: readonly Feedback[]): Feedback | undefined =>
	picks.reduce<Feedback | undefined>(
		(last, f) => (last === undefined || f.at >= last.at ? f : last),
		undefined
	);

// Each asked question with its trusted picks among `feedback`, oldest first, and the latest of them by time, the later of two at one moment as `feedback` lists them.
export function questionsWith(
	asked: readonly (AskedQuestion & {
		readonly id: string;
		readonly url?: string;
		readonly number?: number;
	})[],
	feedback: readonly Feedback[]
): ChoiceQuestion[] {
	return asked.map((q) => {
		// a stable sort keeps two at one moment as `feedback` lists them
		const picks = feedback
			.filter((f) => f.trusted && f.pick?.question === q.id)
			.sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
		const latest = latestPick(picks);
		const { id, problem, choices, url, number } = q;
		return {
			id,
			problem,
			choices,
			...(url === undefined ? {} : { url }),
			...(number === undefined ? {} : { decision: number }),
			picks,
			...(latest === undefined ? {} : { pick: latest })
		};
	});
}
