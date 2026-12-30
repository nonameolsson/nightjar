// What a pull request body says of the Review: the issues still open, in view, and the Review section, which its fold holds: the last Review of the build, with its summary and criteria (the met ones folded), then the Advisory issues (`Also noticed`), then the issues a person settled by picking a Choice (the problem, the Choice, who picked it and the commit that acted on it). The rest of the history folds under `<details>`: each earlier Review and each Review round on one line, then each issue the rounds declined on one line with its reason. A Review on its axes shows Standards and Spec side by side, each with its summary or why it has none (its `summary`), and each issue still open names its axis.
import {
	AXIS_NAMES,
	axisIssueLine,
	issueLine,
	REVIEW_AXES,
	settledLine,
	type Declined,
	type Review,
	type ReviewCriterion,
	type Settled
} from './prompt.js';
import { linkTerms } from './footer.js';
import { verifierText, type VerifierResult } from './verifier.js';
import { dollars } from './view-text.js';

const counted = (n: number) => (n === 0 ? 'no issues' : `${String(n)} issue${n === 1 ? '' : 's'}`);
const capital = (text: string) => `${text.charAt(0).toUpperCase()}${text.slice(1)}`;
const plural = (n: number, word: string) => `${String(n)} ${word}${n === 1 ? '' : 's'}`;

// One Session of the build's Review, in order: a Review, or the Review round after it.
export type ReviewSession =
	// null when the Review did not finish; `usd` is what it cost, when the build measured it
	| { readonly kind: 'review'; readonly review: Review | null; readonly usd?: number }
	| {
			readonly kind: 'round';
			readonly round: number;
			// a round that landed one commit, or one thrown away
			readonly outcome: 'fixed' | 'thrown away';
			// the round's summary, or why it was thrown away
			readonly text: string;
			// what the round and its fix rounds cost
			readonly usd: number;
			// the Advisory issues noticed before it, which no Review of this run may hold: a resumed round has none before it
			readonly advisory?: Review['advisory'];
	  };

// What the build's last word on the Feature leaves open: the issues of its last Review, unless a round fixed them since and no Review has read the result.
function open(sessions: readonly ReviewSession[]): Review['issues'] {
	for (const session of sessions.toReversed()) {
		if (session.kind === 'review') return session.review?.issues ?? [];
		if (session.outcome === 'fixed') return [];
	}
	return [];
}

// What the build leaves open, but for the issues a person settled by picking a Choice, which are decided.
export function stillOpen(
	sessions: readonly ReviewSession[],
	settled: readonly Settled[] = []
): Review['issues'] {
	const decided = new Set(settled.map((s) => s.problem));
	return open(sessions).filter((i) => !decided.has(i.problem));
}

// The Advisory issues the build noticed, which the last Review that finished, or a round after it, carries all of, but for any a person settled.
export function alsoNoticed(
	sessions: readonly ReviewSession[],
	settled: readonly Settled[] = []
): Review['issues'] {
	const last = sessions.findLast((s) =>
		s.kind === 'review' ? s.review !== null : s.advisory !== undefined
	);
	const noticed = (last?.kind === 'review' ? last.review?.advisory : last?.advisory) ?? [];
	const decided = new Set(settled.map((s) => s.problem));
	return noticed.filter((i) => !decided.has(i.problem));
}

// An Advisory issue as a line, with no Choices and no mark that it is a person's to settle, as nothing waits on it.
const noticedLine = ({ choices: _, ...i }: Review['issues'][number]) =>
	axisIssueLine({ ...i, fix: 'agent' });

// The end of a text's first sentence: a full stop, question or exclamation mark with any closing quotes or brackets, then a space and a word that starts one (a capital, a digit, a quote, a backtick or bold).
const SENTENCE_END = /[.!?]["'”’)\]]*(?= [\p{Lu}\p{N}"“'(`*])/u;

// A text's first sentence, on one line; the whole text when it has no second.
export function firstSentence(text: string): string {
	const flat = text.replaceAll(/\s+/g, ' ').trim();
	const end = SENTENCE_END.exec(flat);
	return end === null ? flat : flat.slice(0, end.index + end[0].length);
}

// One acceptance criterion as a checklist line: ticked when met, with its status in words when it is not.
function criterionLine(c: ReviewCriterion): string {
	const status = c.status === 'met' ? '' : `${c.status}: `;
	const evidence = c.evidence === '' ? '' : ` (${c.evidence})`;
	// the Verifier's spec and its result, when the Verifier ran
	const verified = c.verified === undefined ? '' : ` [Verifier, ${verifierText(c.verified)}]`;
	return `- [${c.status === 'met' ? 'x' : ' '}] #${String(c.ticket)} ${status}${c.criterion}${evidence}${verified}`;
}

// An earlier Review or a Review round as one line of the history: its number, its verdict or outcome, its cost, and the first sentence of what it said or did.
function historyLine(session: ReviewSession, review: number): string {
	const said = (clause: string) => (clause === '' ? '.' : `. ${clause}`);
	if (session.kind === 'round') {
		return `- **Review round ${String(session.round)}**: ${session.outcome}, ${dollars(session.usd)}${said(firstSentence(session.text))}`;
	}
	const cost = session.usd === undefined ? '' : `, ${dollars(session.usd)}`;
	const name = `- **Review ${String(review)}**`;
	if (session.review === null) return `${name}: did not finish${cost}.`;
	const verdict = session.review.verdict === 'approve' ? 'approved' : 'changes asked';
	return `${name}: ${verdict}${cost}${said(reviewClause(session.review))}`;
}

// What a Review said, for its line: on its axes, the first sentence of each axis that reviewed, so a skipped axis does not stand in for it; else the first sentence of its summary.
function reviewClause(review: Review): string {
	const { axes } = review;
	const said =
		axes === undefined
			? []
			: REVIEW_AXES.flatMap((a) => {
					const got = axes[a];
					return got.kind === 'reviewed' ? [`${AXIS_NAMES[a]}: ${firstSentence(got.summary)}`] : [];
				});
	return said.length === 0 ? firstSentence(review.summary) : said.join(' ');
}

// An issue a Review round declined, on one line: where it sits and what it is, then why, each cut to a sentence.
const declinedHistoryLine = (d: Declined) =>
	`${issueLine({ ...d, problem: firstSentence(d.problem) })} Reason: ${firstSentence(d.reason)}`;

// Each declined issue once, where rounds declined it again, with the reason it was last declined for.
function eachOnce(declined: readonly Declined[]): Declined[] {
	const key = (d: Declined) => `${d.file}\n${String(d.line)}\n${d.problem}`;
	const last = new Map(declined.map((d) => [key(d), d]));
	return [...last.values()];
}

// The fold of the build's Review history: the earlier Reviews and the rounds, a line each, then the declined issues; null when there is none.
function historySection(
	sessions: readonly ReviewSession[],
	lastReview: number,
	declined: readonly Declined[]
): string | null {
	let reviews = 0;
	const lines = sessions.flatMap((session, at) => {
		if (session.kind === 'review') reviews += 1;
		return at === lastReview ? [] : [historyLine(session, reviews)];
	});
	const once = eachOnce(declined);
	if (lines.length === 0 && once.length === 0) return null;
	const rounds = sessions.length - reviews;
	const parts = [
		...(lines.length === 0 ? [] : [lines.join('\n')]),
		...(once.length === 0
			? []
			: [
					`**Declined by the rounds (${String(once.length)})**`,
					once.map(declinedHistoryLine).join('\n')
				])
	];
	return `<details>\n<summary>Review history (${plural(reviews, 'Review')}, ${plural(rounds, 'round')})</summary>\n\n${parts.join('\n\n')}\n\n</details>`;
}

// The last Review's criteria: each one not met or not verified in view, as a person acts on it, then the met ones folded under how many they are, which the Review fold's title also counts; empty when the Review gave none.
function criteriaList(review: Review): string {
	const each = [
		...(review.criteria ?? []).map((c) => ({ met: c.status === 'met', line: criterionLine(c) })),
		...(review.unlisted ?? []).map((r) => ({ met: r.result === 'met', line: unlistedLine(r) }))
	];
	const open = each.filter((c) => !c.met).map((c) => c.line);
	const met = each.filter((c) => c.met).map((c) => c.line);
	const fold =
		met.length === 0
			? []
			: [
					`<details>\n<summary>Criteria met (${String(met.length)} of ${String(each.length)})</summary>\n\n${met.join('\n')}\n\n</details>`
				];
	return [...(open.length === 0 ? [] : [open.join('\n')]), ...fold].join('\n\n');
}

// The last Review's block: its verdict, summary and criteria, and with `posted` how many issues it raised and the link to them.
function lastReviewBlock(review: Review | null, number: number, posted?: string): string {
	const name = `### Review ${String(number)}`;
	if (review === null) return `${name}: did not finish`;
	const verdict = review.verdict === 'approve' ? 'Approve' : 'Changes asked';
	const list = criteriaList(review);
	const head = `${name}: ${verdict}\n\n${review.summary}${list === '' ? '' : `\n\n${list}`}`;
	if (posted === undefined) return head;
	const { axes } = review;
	const all = review.issues;
	const link = `[the posted review](${posted})`;
	if (axes === undefined) return `${head}\n\n${capital(counted(all.length))} on ${link}.`;
	// a Review on its axes counts each axis's issues apart; one that was skipped or did not finish has none to count
	const each = REVIEW_AXES.filter((a) => axes[a].kind === 'reviewed')
		.map((a) => `${AXIS_NAMES[a]}, ${counted(all.filter((i) => i.axis === a).length)}`)
		.join('; ');
	return `${head}\n\nOn ${link}: ${each}.`;
}

// A criterion the Spec axis did not list, with the Verifier's spec and result beside it.
const unlistedLine = (r: VerifierResult): string =>
	`- [${r.result === 'met' ? 'x' : ' '}] #${r.ticket} ${r.criterion} [Verifier, ${verifierText(r)}]`;

// The heading of the issues the build leaves open.
export const OPEN_ISSUES = 'Review issues still open';

// The issues the build leaves open, which the body shows outside its folds, so no one approves past them; null when there are none. A settled issue is decided, so it is no longer open.
export function openIssuesSection(
	sessions: readonly ReviewSession[],
	settled: readonly Settled[] = []
): string | null {
	const issues = stillOpen(sessions, settled);
	if (issues.length === 0) return null;
	return linkTerms(`## ${OPEN_ISSUES}\n\n${issues.map(axisIssueLine).join('\n')}`);
}

// The title of the Review's fold: the last Review's verdict, how many Reviews there were, and the criteria met of those the last one listed.
export function reviewTitle(sessions: readonly ReviewSession[]): string {
	const reviews = sessions.filter((s) => s.kind === 'review');
	const review = reviews.at(-1)?.review ?? null;
	const after = `after ${plural(reviews.length, 'Review')}`;
	if (review === null) return `Review: not finished ${after}`;
	const all = [
		...(review.criteria ?? []).map((c) => c.status === 'met'),
		...(review.unlisted ?? []).map((r) => r.result === 'met')
	];
	const met =
		all.length === 0
			? ''
			: `, ${String(all.filter(Boolean).length)} of ${String(all.length)} criteria met`;
	return `Review: ${review.verdict === 'approve' ? 'approved' : 'changes asked'} ${after}${met}`;
}

// `posted` is the link to the code review the Code host holds the last Review's issues in; the last Review's block then says how many issues it raised and links it. Without it the section is as a Code host without postReview shows it.
export function reviewSection(
	sessions: readonly ReviewSession[],
	declined: readonly Declined[] = [],
	posted?: string,
	settled: readonly Settled[] = []
): string {
	const lastReview = sessions.findLastIndex((s) => s.kind === 'review');
	const last = sessions[lastReview];
	const blocks: string[] = [];
	if (last?.kind === 'review') {
		const number = sessions.slice(0, lastReview + 1).filter((s) => s.kind === 'review').length;
		blocks.push(lastReviewBlock(last.review, number, posted));
	}
	const noticed = alsoNoticed(sessions, settled);
	if (noticed.length > 0) {
		blocks.push(
			`### Also noticed\n\nNone of these holds the Review back: fix one or leave it.\n\n${noticed.map(noticedLine).join('\n')}`
		);
	}
	if (settled.length > 0) blocks.push(`### Settled\n\n${settled.map(settledLine).join('\n')}`);
	const history = historySection(sessions, lastReview, declined);
	if (history !== null) blocks.push(history);
	return linkTerms(`## Review\n\n${blocks.join('\n\n')}`);
}
