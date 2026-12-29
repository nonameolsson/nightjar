// A Review round: one Session that fixes the issues the last Review found on a complete Feature, the check and its fix rounds, and one commit with a Factory-Review trailer. The Session runs through the Session runner, so a Passing fault gets another Try.
import type { CodingAgent, ReviewRoundOutcome } from './coding-agent.js';
import type { Note } from './logbook.js';
import { keepsWork, type CutState } from './cut.js';
import { DAILY_LIMIT } from './limit.js';
import type { Declined, Review, RoundTestNamed } from './prompt.js';
import type { RunRound } from './session-runner.js';
import type { Allowance } from './spend.js';
import type { Feature, Ticket } from './tracker.js';
import { DIFF_CHARS, type FixEnd, type FixWork, type Halt } from './workflow.js';
import type { TicketTest, Worktree } from './worktree.js';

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
	// the Feature's built Tickets in Build order, which the round is given as written; left out or empty for a Lone issue, which is its own Ticket
	readonly tickets?: readonly Ticket[];
	readonly tree: Pick<Worktree, 'at' | 'head' | 'diff' | 'discard' | 'commitReview'>;
	// the round of the build this is, from 1
	readonly round: number;
	// what the last Review asked to change
	readonly issues: Review['issues'];
	// the issues earlier rounds of the build declined, each with its reason
	readonly declined: readonly Declined[];
	// the issues are an earlier build's, handed over by its hand-back, so the branch may have changed since
	readonly carried?: true;
	// "note": the Feature's Workflow writes a note, so the round may revise only the note
	readonly output?: 'note';
	// why the day is over, once it is
	readonly dailyPause: () => string | null;
	readonly allowance: (cap: number, spent: number) => Allowance;
	// the check's fix rounds, in the round's Session
	readonly fix: (work: FixWork) => Promise<FixEnd>;
	// runs the round's Session through the Session runner, which makes its ids, marks the run building and writes the ledger lines
	readonly session: RunRound;
	readonly note: Note;
	// the round's Session a run before kept when the usage limit cut it off, which goes on in place of a new one; none for a new round
	readonly resumed?: CutState;
	// given in a repo with `tests` whose Workflow writes code: the round is asked to name its test files, and of those it names, these are kept on its commit; `before` is the commit the round started from
	readonly shown?: (
		before: string,
		named: readonly RoundTestNamed[]
	) => Promise<readonly TicketTest[]>;
	// puts what that Session left onto an attempt branch when it could not be resumed; the round then starts again in a new one
	readonly notResumed?: (session: string) => Promise<void>;
	// keeps the round's Session the usage limit cut off, with the work it left in the worktree, for the next build to resume
	readonly keep?: (state: CutState) => Promise<void>;
}

export async function reviewRound(ctx: ReviewRoundContext): Promise<ReviewRoundEnd> {
	const { tree, feature, setup } = ctx;
	const resumed = ctx.resumed ?? null;
	const day = ctx.dailyPause();
	// a resumed round's work stays kept for the next build
	if (day !== null) {
		const pause = { kind: 'paused' as const, why: day, limit: DAILY_LIMIT };
		if (resumed !== null) await ctx.keep?.(resumed);
		return pause;
	}

	const cap = setup.limits.ticketUsd;
	const before = await tree.head();
	const name = `#${feature.id} Review round ${String(ctx.round)}`;
	const diff = await tree.diff(DIFF_CHARS);
	if (resumed !== null)
		ctx.say(`${name}: ${String(ctx.issues.length)} issues, resuming session ${resumed.session}`);
	// each Try, from the commit before the round, on a Ticket's money and minutes; a Session the usage limit cut off is resumed in each Try on the work it left, which no Try puts back
	const ran = await ctx.session<ReviewRoundOutcome>({
		name,
		start:
			resumed === null
				? {
						kind: 'fresh',
						said: (id) => `${name}: ${String(ctx.issues.length)} issues, session ${id}`
					}
				: { kind: 'resume', sessionId: resumed.session },
		reset: resumed === null ? { to: 'commit', commit: before } : { to: 'nothing' },
		usd: resumed === null ? cap : ctx.allowance(cap, resumed.spent).usd,
		deadline: ctx.now().getTime() + setup.limits.ticketMinutes * 60_000,
		line: { step: 'reviewRound', ticket: null },
		request: (t) =>
			ctx.codingAgent.reviewRound({
				kind: 'reviewRound',
				at: tree.at,
				sessionId: t.sessionId,
				feature,
				...(ctx.tickets === undefined || ctx.tickets.length === 0 ? {} : { tickets: ctx.tickets }),
				issues: ctx.issues,
				declined: ctx.declined,
				diff,
				...(ctx.carried === undefined ? {} : { carried: ctx.carried }),
				...(ctx.output === undefined ? {} : { output: ctx.output }),
				...(ctx.shown === undefined ? {} : { tests: true as const }),
				...(resumed === null ? {} : { cut: resumed.session }),
				budgetUsd: t.budgetUsd,
				...(t.minutes === undefined ? {} : { minutes: t.minutes })
			}),
		outcome: (answer) => {
			switch (answer.kind) {
				case 'aborted':
					return { outcome: 'stopped by a person', end: 'stopped' };
				case 'paused':
					return { outcome: `paused: ${answer.why}`, end: 'paused' };
				case 'failed':
					return { outcome: `failed: ${answer.why}`, end: 'failed' };
				case 'blocked':
					return { outcome: 'blocked', end: 'gaveUp' };
				case 'fixed':
					return { outcome: 'fixed', end: 'done' };
			}
		}
	});
	// the last Try's answer; its Session id is the one the round's commit and fix rounds name
	const got = ran.answer;
	const earlier = resumed?.summaries ?? [];
	// the round's Logbook entry: how it ended and the issues it declined, each with its reason
	const record = (
		end: 'fixed' | 'thrownAway' | 'paused' | 'stopped',
		o: {
			readonly declined?: readonly Declined[];
			readonly why?: string;
			readonly commit?: string;
		} = {}
	) =>
		ctx.note({
			kind: 'reviewRound',
			round: ctx.round,
			end,
			...(o.commit === undefined ? {} : { commit: o.commit }),
			...(o.why === undefined ? {} : { why: o.why }),
			declined: (o.declined ?? []).map((d) => ({
				file: d.file,
				...(d.line === undefined ? {} : { line: d.line }),
				problem: d.problem,
				...(d.axis === undefined ? {} : { axis: d.axis }),
				reason: d.reason
			})),
			session: got.sessionId
		});
	const failed = async (why: string): Promise<ReviewRoundEnd> => {
		const side = await tree.discard(before, 'review');
		ctx.say(`${name} thrown away: ${why}`);
		record('thrownAway', { why });
		return { kind: 'failed', why, side };
	};
	// `state` is what the round keeps when the usage limit cut its Session off: the work stays for the next build to resume. `ran` is true once the round's Session ran, so a Usage reserve that refuses its fix round keeps its work too.
	const halted = async (halt: Halt, state?: CutState, ran = false): Promise<ReviewRoundEnd> => {
		if (state !== undefined && ctx.keep !== undefined && keepsWork(halt, resumed !== null, ran)) {
			await ctx.keep(state);
		} else {
			await tree.discard(before, 'review');
		}
		record(halt.kind === 'paused' ? 'paused' : 'stopped', {
			why: halt.kind === 'paused' ? halt.why : 'stopped by a person'
		});
		return halt;
	};

	switch (got.kind) {
		case 'paused':
			return halted(got, {
				session: got.sessionId,
				spent: (resumed?.spent ?? 0) + ran.usd,
				rounds: resumed?.rounds ?? 0,
				quickRounds: resumed?.quickRounds ?? 0,
				summaries: earlier
			});
		case 'aborted':
			return halted(got);
		case 'failed': {
			if (got.notResumed !== true || ctx.notResumed === undefined) return failed(got.why);
			await ctx.notResumed(got.sessionId);
			const { resumed: _lost, ...fresh } = ctx;
			return reviewRound(fresh);
		}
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
		spent: (resumed?.spent ?? 0) + ran.usd,
		of: { kind: 'reviewRound', ...(ctx.output === undefined ? {} : { output: ctx.output }) },
		...(resumed === null
			? {}
			: { resumed: { rounds: resumed.rounds, quickRounds: resumed.quickRounds } })
	});
	const summaries = [...earlier, got.summary, ...fixed.summaries];
	if (fixed.halt !== undefined) {
		return halted(
			fixed.halt,
			{
				session: got.sessionId,
				spent: fixed.spent,
				rounds: fixed.rounds ?? 0,
				quickRounds: fixed.quickRounds ?? 0,
				summaries
			},
			true
		);
	}
	if (!fixed.check.ok) {
		return failed(
			ctx.allowance(cap, fixed.spent).enough
				? `\`${setup.check}\` still fails after the fix rounds`
				: `it reached its cap of $${cap.toFixed(2)}`
		);
	}
	const summary = summaries.join('\n\n');
	const { declined } = got;
	const shown = (await ctx.shown?.(before, got.tests ?? [])) ?? [];
	if (!(await tree.commitReview(ctx.round, summary, got.sessionId, shown))) {
		// a round that declines every issue has nothing to change: the Review is wrong, not the round
		if (declined.length < ctx.issues.length) {
			return failed('it said it fixed the issues but changed no file');
		}
		ctx.say(`${name}: declined every issue`);
		record('fixed', { declined });
		return { kind: 'fixed', summary, declined };
	}
	ctx.say(`${name}: committed`);
	record('fixed', { declined, commit: await tree.head() });
	return { kind: 'fixed', summary, declined };
}
