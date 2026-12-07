// A Review round: one Session that fixes the issues the last Review found on a complete Feature, the check and its fix rounds, and one commit with a Factory-Review trailer. The Session runs through the Session runner, so a Passing fault gets another Try.
import type { CodingAgent, ReviewRoundOutcome } from './coding-agent.js';
import type { Declined, Review } from './prompt.js';
import type { RunRound } from './session-runner.js';
import type { Allowance } from './spend.js';
import type { Feature } from './tracker.js';
import { DIFF_CHARS, type FixEnd, type FixWork, type Halt } from './workflow.js';
import type { Worktree } from './worktree.js';

export type ReviewRoundEnd =
	// one commit on the branch, not pushed yet; none when the round declined every issue and changed no file
	| { readonly kind: 'fixed'; readonly summary: string; readonly declined: readonly Declined[] }
	// thrown away, the attempt kept on `side` when it left anything
	| { readonly kind: 'failed'; readonly why: string; readonly side: string | null }
	| Halt;

// What the round works with: the run's seams and worktree, and how the run shows, logs and fixes a round.
export interface ReviewRoundContext {
	readonly codingAgent: Pick<CodingAgent, 'reviewRound'>;
	readonly say: (line: string) => void;
	readonly now: () => Date;
	readonly setup: {
		readonly check: string;
		// a round runs on a Ticket's money and minutes
		readonly limits: { readonly ticketUsd: number; readonly ticketMinutes: number };
	};
	readonly feature: Feature;
	readonly tree: Pick<Worktree, 'at' | 'head' | 'diff' | 'discard' | 'commitReview'>;
	// the round of the build this is, from 1
	readonly round: number;
	// what the last Review asked to change
	readonly issues: Review['issues'];
	// the issues earlier rounds of the build declined, each with its reason
	readonly declined: readonly Declined[];
	// "note": the Feature's Workflow writes a note, so the round may revise only the note
	readonly output?: 'note';
	// why the day is over, once it is
	readonly dailyPause: () => string | null;
	readonly allowance: (cap: number, spent: number) => Allowance;
	// the check's fix rounds, in the round's Session
	readonly fix: (work: FixWork) => Promise<FixEnd>;
	// runs the round's Session through the Session runner, which makes its ids, marks the run building and writes the ledger lines
	readonly session: RunRound;
}

export async function reviewRound(ctx: ReviewRoundContext): Promise<ReviewRoundEnd> {
	const { tree, feature, setup } = ctx;
	const day = ctx.dailyPause();
	if (day !== null) return { kind: 'paused', why: day };

	const cap = setup.limits.ticketUsd;
	const before = await tree.head();
	const name = `#${feature.id} Review round ${String(ctx.round)}`;
	const diff = await tree.diff(DIFF_CHARS);
	// each Try, from the commit before the round, on a Ticket's money and minutes
	const ran = await ctx.session<ReviewRoundOutcome>({
		name,
		start: {
			kind: 'fresh',
			said: (id) => `${name}: ${String(ctx.issues.length)} issues, session ${id}`
		},
		reset: { to: 'commit', commit: before },
		usd: cap,
		deadline: ctx.now().getTime() + setup.limits.ticketMinutes * 60_000,
		line: { step: 'reviewRound', ticket: null },
		request: (t) =>
			ctx.codingAgent.reviewRound({
				kind: 'reviewRound',
				at: tree.at,
				sessionId: t.sessionId,
				feature,
				issues: ctx.issues,
				declined: ctx.declined,
				diff,
				...(ctx.output === undefined ? {} : { output: ctx.output }),
				budgetUsd: t.budgetUsd,
				...(t.minutes === undefined ? {} : { minutes: t.minutes })
			}),
		outcome: (answer) => {
			switch (answer.kind) {
				case 'aborted':
					return 'stopped by a person';
				case 'paused':
					return `paused: ${answer.why}`;
				case 'failed':
					return `failed: ${answer.why}`;
				case 'blocked':
					return 'blocked';
				case 'fixed':
					return 'fixed';
			}
		}
	});
	// the last Try's answer; its Session id is the one the round's commit and fix rounds name
	const got = ran.answer;
	const failed = async (why: string): Promise<ReviewRoundEnd> => {
		const side = await tree.discard(before, 'review');
		ctx.say(`${name} thrown away: ${why}`);
		return { kind: 'failed', why, side };
	};
	const halted = async (halt: Halt): Promise<ReviewRoundEnd> => {
		await tree.discard(before, 'review');
		return halt;
	};

	switch (got.kind) {
		case 'paused':
		case 'aborted':
			return halted(got);
		case 'failed':
			return failed(got.why);
		case 'blocked':
			return failed(`it reports itself blocked: ${got.blocker}`);
		case 'fixed':
			break;
	}

	// the quick command and then the check run first, in the fix's own hands
	const fixed = await ctx.fix({
		ticket: null,
		name,
		sessionId: got.sessionId,
		cap,
		spent: ran.usd,
		of: { kind: 'reviewRound', ...(ctx.output === undefined ? {} : { output: ctx.output }) }
	});
	if (fixed.halt !== undefined) return halted(fixed.halt);
	if (!fixed.check.ok) {
		return failed(
			ctx.allowance(cap, fixed.spent).enough
				? `\`${setup.check}\` still fails after the fix rounds`
				: `it reached its cap of $${cap.toFixed(2)}`
		);
	}
	const summary = [got.summary, ...fixed.summaries].join('\n\n');
	const { declined } = got;
	if (!(await tree.commitReview(ctx.round, summary, got.sessionId))) {
		// a round that declines every issue has nothing to change: the Review is wrong, not the round
		if (declined.length < ctx.issues.length) {
			return failed('it said it fixed the issues but changed no file');
		}
		ctx.say(`${name}: declined every issue`);
		return { kind: 'fixed', summary, declined };
	}
	ctx.say(`${name}: committed`);
	return { kind: 'fixed', summary, declined };
}
