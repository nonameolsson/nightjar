// The Review section of a pull request body: each Review of the build and each Review round after it, in order, then what is still open, then the issues a person settled by picking a Choice (the problem, the Choice, who picked it and the commit that acted on it), then the issues the rounds declined with their reasons. A Review on its axes shows Standards and Spec side by side, each with its summary or why it has none (its `summary`), and each issue still open names its axis.
import {
	AXIS_NAMES,
	axisIssueLine,
	declinedLine,
	REVIEW_AXES,
	settledLine,
	type Declined,
	type Review,
	type ReviewCriterion,
	type Settled
} from './prompt.js';
import { verifierText, type VerifierResult } from './verifier.js';
import { dollars } from './view-text.js';

const counted = (n: number) => (n === 0 ? 'no issues' : `${String(n)} issue${n === 1 ? '' : 's'}`);
const capital = (text: string) => `${text.charAt(0).toUpperCase()}${text.slice(1)}`;

// One Session of the build's Review, in order: a Review, or the Review round after it.
export type ReviewSession =
	// null when the Review did not finish
	| { readonly kind: 'review'; readonly review: Review | null }
	| {
			readonly kind: 'round';
			readonly round: number;
			// a round that landed one commit, or one thrown away
			readonly outcome: 'fixed' | 'thrown away';
			// the round's summary, or why it was thrown away
			readonly text: string;
			// what the round and its fix rounds cost
			readonly usd: number;
	  };

// What the build's last word on the Feature leaves open: the issues of its last Review, unless a round fixed them since and no Review has read the result.
function open(sessions: readonly ReviewSession[]): Review['issues'] {
	for (const session of sessions.toReversed()) {
		if (session.kind === 'review') return session.review?.issues ?? [];
		if (session.outcome === 'fixed') return [];
	}
	return [];
}

// One acceptance criterion as a checklist line: ticked when met, with its status in words when it is not.
function criterionLine(c: ReviewCriterion): string {
	const status = c.status === 'met' ? '' : `${c.status}: `;
	const evidence = c.evidence === '' ? '' : ` (${c.evidence})`;
	// the Verifier's spec and its result, when the Verifier ran
	const verified = c.verified === undefined ? '' : ` [Verifier, ${verifierText(c.verified)}]`;
	return `- [${c.status === 'met' ? 'x' : ' '}] #${String(c.ticket)} ${status}${c.criterion}${evidence}${verified}`;
}

// A criterion the Spec axis did not list, with the Verifier's spec and result beside it.
const unlistedLine = (r: VerifierResult): string =>
	`- [${r.result === 'met' ? 'x' : ' '}] #${r.ticket} ${r.criterion} [Verifier, ${verifierText(r)}]`;

// `posted` is the link to the code review the Code host holds the last Review's issues in; the last Review's block then says how many issues it raised and links it. Without it the section is as a Code host without postReview shows it.
export function reviewSection(
	sessions: readonly ReviewSession[],
	declined: readonly Declined[] = [],
	posted?: string,
	settled: readonly Settled[] = []
): string {
	let reviews = 0;
	const lastReview = sessions.findLastIndex((s) => s.kind === 'review');
	const blocks = sessions.map((session, at) => {
		if (session.kind === 'round') {
			return `### Review round ${String(session.round)}: ${session.outcome}, ${dollars(session.usd)}\n\n${session.text}`;
		}
		reviews += 1;
		const name = `### Review ${String(reviews)}`;
		if (session.review === null) return `${name}: did not finish`;
		const verdict = session.review.verdict === 'approve' ? 'Approve' : 'Changes asked';
		const list = [
			...(session.review.criteria ?? []).map(criterionLine),
			...(session.review.unlisted ?? []).map(unlistedLine)
		].join('\n');
		const head = `${name}: ${verdict}\n\n${session.review.summary}${list === '' ? '' : `\n\n${list}`}`;
		if (posted === undefined || at !== lastReview) return head;
		const { axes } = session.review;
		const all = session.review.issues;
		const link = `[the posted review](${posted})`;
		if (axes === undefined) return `${head}\n\n${capital(counted(all.length))} on ${link}.`;
		// a Review on its axes counts each axis's issues apart; one that was skipped or did not finish has none to count
		const each = REVIEW_AXES.filter((a) => axes[a].kind === 'reviewed')
			.map((a) => `${AXIS_NAMES[a]}, ${counted(all.filter((i) => i.axis === a).length)}`)
			.join('; ');
		return `${head}\n\nOn ${link}: ${each}.`;
	});
	// a settled issue is decided, so it is no longer open
	const decided = new Set(settled.map((s) => s.problem));
	const issues = open(sessions).filter((i) => !decided.has(i.problem));
	if (issues.length > 0) blocks.push(`### Still open\n\n${issues.map(axisIssueLine).join('\n')}`);
	if (settled.length > 0) blocks.push(`### Settled\n\n${settled.map(settledLine).join('\n')}`);
	if (declined.length > 0) {
		blocks.push(`### Issues declined\n\n${declined.map(declinedLine).join('\n')}`);
	}
	return `## Review\n\n${blocks.join('\n\n')}`;
}
