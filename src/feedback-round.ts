// A Feedback round: one Session that answers the trusted feedback on a Feature's open draft pull request, the check and its fix rounds, and one commit whose trailer names what it answered. The Session runs through the Session runner, so a Passing fault gets another Try.
import type {
	ChangeRequest,
	Choice,
	CodeHost,
	Feedback,
	OpenPull,
	Pull,
	PullCommit,
	ChoiceQuestion
} from './code-host.js';
import type { CodingAgent, FeedbackOutcome, ModelEffort } from './coding-agent.js';
import { keepsWork, type CutState } from './cut.js';
import { DAILY_LIMIT } from './limit.js';
import type { Note } from './logbook.js';
import { bareLabel, type Settled } from './prompt.js';
import { latestPick } from './review-threads.js';
import { TRIES, type RunRound, type Stopped } from './session-runner.js';
import type { WaitingComment } from './status-note.js';
import type { Allowance, Entry } from './spend.js';
import type { Feature } from './tracker.js';
import { DIFF_CHARS, type FixEnd, type FixWork, type Halt } from './workflow.js';
import {
	FEEDBACK_ASKED_TRAILER,
	FEEDBACK_TRAILER,
	feedbackIds,
	trailersOf,
	type Worktree
} from './worktree.js';

// A piece of feedback the round did not answer, and why.
export interface Unanswered {
	readonly feedback: Feedback;
	readonly why: string;
}

export type FeedbackRoundEnd =
	// no round ran: the Code host reads no feedback, the branch has no open pull request, or all its trusted feedback is answered
	| { readonly kind: 'none' }
	// one commit on the branch, not pushed yet, naming the feedback in `answered`
	| {
			readonly kind: 'answered';
			readonly pull: Pull;
			// the commit's short id, which each reply names
			readonly commit: string;
			// what each reply answers: a pick names the Choice it acted on; an earlier pick on the same issue, answered with the latest, gets no reply of its own
			readonly answered: readonly {
				readonly feedback: Feedback;
				readonly note: string;
				readonly choice?: Choice;
				// the Session said this piece needed no change
				readonly noChange?: boolean;
			}[];
			readonly left: readonly Unanswered[];
	  }
	// thrown away, the attempt kept on `side` when it left anything
	| {
			readonly kind: 'failed';
			readonly pull: Pull;
			readonly why: string;
			readonly left: readonly Unanswered[];
			readonly side: string | null;
	  }
	| Halt;

// What the round works with: the run's seams and worktree, and how the run shows, logs and fixes a round.
export interface FeedbackRoundContext {
	readonly codeHost: CodeHost;
	readonly codingAgent: Pick<CodingAgent, 'feedback'>;
	readonly say: (line: string) => void;
	readonly now: () => Date;
	readonly setup: {
		readonly check: string;
		// a round runs on a Ticket's money and minutes
		readonly limits: { readonly ticketUsd: number; readonly ticketMinutes: number };
	};
	readonly feature: Feature;
	readonly tree: Pick<
		Worktree,
		'at' | 'head' | 'diff' | 'discard' | 'answeredFeedback' | 'commitFeedback'
	>;
	// why the day is over, once it is; checked only when there is feedback to answer
	readonly dailyPause: () => string | null;
	readonly allowance: (cap: number, spent: number) => Allowance;
	// the check's fix rounds, in the round's Session
	readonly fix: (work: FixWork) => Promise<FixEnd>;
	// runs the round's Session through the Session runner, which makes its ids, marks the run building and writes the ledger lines
	readonly session: RunRound;
	// writes the Feature's Logbook
	readonly note: Note;
	// the round has feedback to answer and is about to start its Session, or its Try `retry` after a Passing fault: the Status note says which pull request and how many replies
	readonly started: (
		round: { readonly pull: number; readonly replies: number },
		retry?: { readonly attempt: number; readonly of: number }
	) => Promise<void>;
	// the id of the request for changes that started a round with no Go, which its commit names
	readonly asked?: string;
	// the round's Session a run before kept when the usage limit cut it off, taken as the round starts it: it goes on in place of a new one; null for none
	readonly resume?: () => Promise<CutState | null>;
	// puts what that Session left onto an attempt branch when it could not be resumed; the round then starts again in a new one
	readonly notResumed?: (session: string) => Promise<void>;
	// keeps the round's Session the usage limit cut off, with the work it left in the worktree, for the next build to resume
	readonly keep?: (state: CutState) => Promise<void>;
	// the model and effort of the Feature's Workflow, which the round's Session runs on in place of the repo's defaults; left out on no Workflow
	readonly workflowDefaults?: ModelEffort;
}

const NONE: FeedbackRoundEnd = { kind: 'none' };

// The most characters of an answered piece of Feedback its round's Logbook entry keeps.
export const FEEDBACK_TEXT_CHARS = 500;

// The trusted feedback on the pull request that no Factory-Feedback trailer on the branch names. A reply that picks on a person's issue one of whose picks a trailer names already is new Feedback, with no pick (GLOSSARY.md, Choice).
async function unanswered(
	codeHost: CodeHost,
	tree: FeedbackRoundContext['tree'],
	pull: Pull
): Promise<Feedback[]> {
	if (codeHost.feedback === undefined) return [];
	const answered = await tree.answeredFeedback();
	// feedback from an author Nightjar does not trust never reaches the Coding agent
	const trusted = (await codeHost.feedback(pull)).filter((f) => f.trusted);
	const closed = new Set(
		trusted.flatMap((f) => (f.pick !== undefined && answered.has(f.id) ? [f.pick.question] : []))
	);
	return trusted
		.filter((f) => !answered.has(f.id))
		.map((f) => (f.pick !== undefined && closed.has(f.pick.question) ? withoutPick(f) : f));
}

// A piece of Feedback read as one that picks nothing.
function withoutPick(f: Feedback): Feedback {
	const { pick: _pick, ...rest } = f;
	return rest;
}

// The pick that stands on a person's issue (GLOSSARY.md, Choice), given which commit's Factory-Feedback trailer names each answered piece of Feedback (`answeredBy`, undefined for one none names): once a round answered its picks, the latest pick that first round answered, `answered`, as every reply in its thread after it is new Feedback, even once a later round answers it; before that, its latest pick. Null while it has none. A Code host that lists no `picks` gives its `pick` alone.
export function standingPick(
	q: Pick<ChoiceQuestion, 'pick' | 'picks'>,
	answeredBy: (id: string) => string | undefined
): { readonly pick: Feedback; readonly answered: boolean } | null {
	const picks = q.picks ?? (q.pick === undefined ? [] : [q.pick]);
	const done = picks.filter((p) => answeredBy(p.id) !== undefined);
	const first = done.reduce<Feedback | undefined>(
		(early, p) => (early === undefined || p.at < early.at ? p : early),
		undefined
	);
	if (first !== undefined) {
		const round = answeredBy(first.id);
		const acted = latestPick(done.filter((p) => answeredBy(p.id) === round)) ?? first;
		return { pick: acted, answered: true };
	}
	const latest = latestPick(picks);
	return latest === undefined ? null : { pick: latest, answered: false };
}

// Each feedback id the branch's Factory-Feedback trailers name, with the commit that names it, as its place among `commits`.
const answeredIds = (commits: readonly PullCommit[]): Map<string, string> =>
	new Map(
		commits.flatMap((c, n) =>
			feedbackIds(trailersOf(c.message).get(FEEDBACK_TRAILER) ?? '').map(
				(id) => [id, String(n)] as const
			)
		)
	);

// The person's issue and the Choice a piece of Feedback picks.
interface Picked {
	readonly question: Omit<ChoiceQuestion, 'pick'>;
	readonly choice: Choice;
}

// How a round reads the picks among its Feedback (GLOSSARY.md, Choice).
interface Picks {
	// what the Session is given: every piece but an earlier pick on an issue that has a later one
	readonly given: readonly Feedback[];
	// the piece whose answer stands for this one's: for an earlier pick, the latest pick on its issue; for anything else, itself
	readonly actsFor: (f: Feedback) => Feedback;
	// the issue and the Choice a piece picks; undefined for one that picks none, or picks on an issue the last Review does not hold
	readonly picked: (f: Feedback) => Picked | undefined;
	// the issues the given picks answer, in the Review's order, without their picks
	readonly questions: readonly Omit<ChoiceQuestion, 'pick'>[];
}

// The picks among `todo`, of the person's issues `listed`: on each issue the latest pick is the one acted on, and an earlier one is answered with it. A pick on an issue `listed` lacks is Feedback as any other.
function picksIn(todo: readonly Feedback[], listed: readonly ChoiceQuestion[]): Picks {
	const byId = new Map(listed.map((q) => [q.id, q]));
	const picked = (f: Feedback): Picked | undefined => {
		const q = f.pick === undefined ? undefined : byId.get(f.pick.question);
		const choice = q?.choices.find((c) => c.letter === f.pick?.letter);
		if (q === undefined || choice === undefined) return undefined;
		const { id, problem, choices } = q;
		return { question: { id, problem, choices }, choice };
	};
	const latest = new Map<string, Feedback>();
	for (const f of todo) {
		const id = picked(f)?.question.id;
		if (id === undefined) continue;
		const had = latest.get(id);
		if (had === undefined || f.at >= had.at) latest.set(id, f);
	}
	const actsFor = (f: Feedback) => {
		const id = picked(f)?.question.id;
		return id === undefined ? f : (latest.get(id) ?? f);
	};
	return {
		given: todo.filter((f) => actsFor(f) === f),
		actsFor,
		picked,
		questions: listed
			.filter((q) => latest.has(q.id))
			.map(({ id, problem, choices }) => ({ id, problem, choices }))
	};
}

export async function feedbackRound(ctx: FeedbackRoundContext): Promise<FeedbackRoundEnd> {
	const { codeHost, tree, feature, setup } = ctx;
	if (codeHost.feedback === undefined || codeHost.reply === undefined) return NONE;
	const pull = await codeHost.openPull(tree.at.branch);
	if (pull === null) return NONE;
	const todo = await unanswered(codeHost, tree, pull);
	if (todo.length === 0) return NONE;
	const day = ctx.dailyPause();
	if (day !== null) return { kind: 'paused', why: day, limit: DAILY_LIMIT };

	// the person's issues of the last Review, read only when a piece picks one of their Choices
	const listed =
		codeHost.questions !== undefined && todo.some((f) => f.pick !== undefined)
			? await codeHost.questions(pull)
			: [];
	const picks = picksIn(todo, listed);
	const { given, actsFor, picked } = picks;

	const cap = setup.limits.ticketUsd;
	const before = await tree.head();
	const resumed = (await ctx.resume?.()) ?? null;
	const name = `#${feature.id} Feedback round`;
	const round = { pull: pull.id, replies: todo.length };
	await ctx.started(round);
	const diff = await tree.diff(DIFF_CHARS);
	// what the Session said of each piece of an answer; a piece it left out is not answered
	const saidIn = (answer: FeedbackOutcome | Stopped) =>
		new Map(answer.kind === 'answered' ? answer.items.map((i) => [i.id, i]) : []);
	const answeredIn = (answer: FeedbackOutcome | Stopped) =>
		given.filter((f) => saidIn(answer).get(f.id)?.answered === true);
	if (resumed !== null)
		ctx.say(
			`${name}: ${String(todo.length)} unanswered on ${pull.url}, resuming session ${resumed.session}`
		);
	// each Try, from the commit before the round, on a Ticket's money and minutes; a Session the usage limit cut off is resumed in each Try on the work it left, which no Try puts back
	const ran = await ctx.session<FeedbackOutcome>({
		name,
		start:
			resumed === null
				? {
						kind: 'fresh',
						said: (id) => `${name}: ${String(todo.length)} unanswered on ${pull.url}, session ${id}`
					}
				: { kind: 'resume', sessionId: resumed.session },
		reset: resumed === null ? { to: 'commit', commit: before } : { to: 'nothing' },
		usd: resumed === null ? cap : ctx.allowance(cap, resumed.spent).usd,
		deadline: ctx.now().getTime() + setup.limits.ticketMinutes * 60_000,
		line: { step: 'feedback', ticket: null },
		request: (t) =>
			ctx.codingAgent.feedback({
				kind: 'feedback',
				at: tree.at,
				sessionId: t.sessionId,
				feature,
				feedback: given,
				...(picks.questions.length === 0 ? {} : { questions: picks.questions }),
				diff,
				...(ctx.workflowDefaults === undefined ? {} : { workflowDefaults: ctx.workflowDefaults }),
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
				case 'answered':
					return {
						outcome: `answered ${String(answeredIn(answer).length)} of ${String(given.length)}`,
						end: 'done'
					};
			}
		},
		retrying: (attempt) => ctx.started(round, { attempt, of: TRIES })
	});
	// the last Try's answer; its Session id is the one the round's commit, Logbook entry and fix rounds name
	const got = ran.answer;
	const earlier = resumed?.summaries ?? [];

	const said = saidIn(got);
	// an earlier pick on an issue stands or falls with the latest, which the Session answered
	const saidOf = (f: Feedback) => said.get(actsFor(f).id);
	const isAnswered = (f: Feedback) => saidOf(f)?.answered === true;
	const needsNoChange = (f: Feedback) => isAnswered(f) && saidOf(f)?.noChange === true;
	const noteOf = (f: Feedback) => {
		const note = saidOf(f)?.note.trim() ?? '';
		return note === '' ? 'the Session said nothing of it' : note;
	};
	// the round's Logbook entry: what it answered and what it left, each with its reason
	const record = (
		end: 'answered' | 'thrownAway' | 'paused' | 'stopped',
		o: {
			readonly answered?: readonly Feedback[];
			readonly left: readonly Unanswered[];
			readonly commit?: string;
			readonly why?: string;
		}
	) =>
		ctx.note({
			kind: 'feedbackRound',
			end,
			...(o.commit === undefined ? {} : { commit: o.commit }),
			...(o.why === undefined ? {} : { why: o.why }),
			answered: (o.answered ?? []).map((f) => f.id),
			...((o.answered ?? []).some(needsNoChange)
				? { noChange: (o.answered ?? []).filter(needsNoChange).map((f) => f.id) }
				: {}),
			// only a round that landed keeps the text; a failed one keeps nothing new
			...(end === 'answered' && o.answered !== undefined && o.answered.length > 0
				? {
						feedback: o.answered.map((f) => ({
							id: f.id,
							author: f.author,
							text: f.body.slice(0, FEEDBACK_TEXT_CHARS)
						}))
					}
				: {}),
			left: o.left.map((u) => ({ id: u.feedback.id, why: u.why })),
			session: got.sessionId
		});
	const failed = async (why: string): Promise<FeedbackRoundEnd> => {
		const side = await tree.discard(before, 'feedback');
		ctx.say(`${name} thrown away: ${why}`);
		// a piece the Session declined keeps its own reason; the rest fall with the round
		const left = todo.map((f) => ({
			feedback: f,
			why: saidOf(f) !== undefined && !isAnswered(f) ? noteOf(f) : why
		}));
		ctx.note({ kind: 'thrownAway', branch: side, why, session: got.sessionId });
		record('thrownAway', { left, why });
		return { kind: 'failed', pull, why, left, side };
	};
	// `state` is what the round keeps when the usage limit cut its Session off: the work stays for the next build to resume, work a cut kept through any Pause. `ran` is true once the round's Session ran, so a Usage reserve that refuses its fix round keeps its work too.
	const halted = async (halt: Halt, state?: CutState, ran = false): Promise<FeedbackRoundEnd> => {
		const why = halt.kind === 'paused' ? `paused: ${halt.why}` : 'stopped by a person';
		if (state !== undefined && ctx.keep !== undefined && keepsWork(halt, resumed !== null, ran)) {
			await ctx.keep(state);
		} else {
			const side = await tree.discard(before, 'feedback');
			if (side !== null)
				ctx.note({ kind: 'thrownAway', branch: side, why, session: got.sessionId });
		}
		record(halt.kind === 'paused' ? 'paused' : 'stopped', {
			left: todo.map((f) => ({ feedback: f, why })),
			why
		});
		return halt;
	};

	if (got.kind === 'paused')
		return halted(got, {
			session: got.sessionId,
			spent: (resumed?.spent ?? 0) + ran.usd,
			rounds: resumed?.rounds ?? 0,
			quickRounds: resumed?.quickRounds ?? 0,
			summaries: earlier
		});
	if (got.kind === 'aborted') return halted(got);
	if (got.kind === 'failed') {
		if (got.notResumed !== true || ctx.notResumed === undefined) return failed(got.why);
		await ctx.notResumed(got.sessionId);
		const { resume: _lost, ...fresh } = ctx;
		return feedbackRound(fresh);
	}
	if (got.kind === 'blocked') return failed(`it reports itself blocked: ${got.blocker}`);
	const yes = todo.filter(isAnswered);
	if (yes.length === 0) return failed('it answered none of the feedback');

	// the quick command and then the check run first, in the fix's own hands
	const fixed = await ctx.fix({
		ticket: null,
		name,
		sessionId: got.sessionId,
		cap,
		spent: (resumed?.spent ?? 0) + ran.usd,
		of: { kind: 'feedback' },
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
	const ids = yes.map((f) => f.id);
	// a round may land with no change when no piece it answers claims one: a picked Choice can agree with the code as it is
	const mayBeEmpty = yes.every((f) => picked(f) !== undefined || needsNoChange(f));
	const commit = await tree.commitFeedback(ids, summary, got.sessionId, ctx.asked, mayBeEmpty);
	if (commit === null) return failed('it said it answered feedback but changed no file');
	ctx.say(`${name}: ${commit} answers ${ids.join(', ')}`);
	const left = todo.filter((f) => !isAnswered(f)).map((f) => ({ feedback: f, why: noteOf(f) }));
	record('answered', { answered: yes, left, commit });
	// one reply for each piece the Session was given: an earlier pick shares the latest's thread and its answer
	const replied = yes.filter((f) => actsFor(f) === f);
	return {
		kind: 'answered',
		pull,
		commit,
		answered: replied.map((f) => {
			const choice = picked(f)?.choice;
			return {
				feedback: f,
				note: noteOf(f),
				...(choice === undefined ? {} : { choice }),
				...(needsNoChange(f) ? { noChange: true } : {})
			};
		}),
		left
	};
}

// The most Feedback rounds a request for changes starts on one pull request; after them only a Go starts another.
export const AUTOMATIC_ROUNDS = 5;

// What a pull request's commits say of its Feedback rounds: when the last one was made, and how many a request for changes started.
export interface FeedbackHistory {
	readonly lastAt: string | null;
	readonly automatic: number;
}

export function feedbackHistory(commits: readonly PullCommit[]): FeedbackHistory {
	const rounds = commits.map((c) => ({ at: c.at, trailers: trailersOf(c.message) }));
	const answered = rounds.filter((c) => c.trailers.has(FEEDBACK_TRAILER));
	return {
		lastAt: answered.at(-1)?.at ?? null,
		automatic: answered.filter((c) => c.trailers.has(FEEDBACK_ASKED_TRAILER)).length
	};
}

// The newest trusted request for changes made after the last Feedback round, or after the pull request opened when it has had none; null when there is none. A time that cannot be read is never later.
export function newRequest(
	open: Pick<OpenPull, 'commits' | 'changesRequested'>
): ChangeRequest | null {
	const { lastAt } = feedbackHistory(open.commits);
	const since = lastAt === null ? -Infinity : Date.parse(lastAt);
	const later = open.changesRequested.filter((r) => r.trusted && Date.parse(r.at) > since);
	return later.at(-1) ?? null;
}

// The pick that starts a Feedback round with no Go (GLOSSARY.md, Choice): the latest of the picks no round answered, once every person's issue with Choices of the last Review has a pick that stands (`standingPick`) and at least one unanswered pick is later than the branch's last Feedback round, or after the pull request opened when it has had none. Null while some issue has no pick, or every pick is answered already, and for a Review with no such issue. A reply in a thread whose pick a round answered is new Feedback, so it starts nothing here. A time that cannot be read is never later.
export function newPicks(
	questions: readonly Pick<ChoiceQuestion, 'pick' | 'picks'>[],
	commits: readonly PullCommit[]
): Feedback | null {
	const answered = answeredIds(commits);
	const standing = questions.map((q) => standingPick(q, (id) => answered.get(id)));
	const given = standing.filter((s) => s !== null);
	if (given.length === 0 || given.length < standing.length) return null;
	const { lastAt } = feedbackHistory(commits);
	const since = lastAt === null ? -Infinity : Date.parse(lastAt);
	const fresh = given
		.filter((s) => !s.answered && Date.parse(s.pick.at) > since)
		.map((s) => s.pick);
	if (fresh.length === 0) return null;
	return fresh.reduce((last, p) => (Date.parse(p.at) >= Date.parse(last.at) ? p : last));
}

// The person's issues of the Reviews posted on the pull request (`questions` with `every`, oldest first) that a Feedback round answered through a pick (GLOSSARY.md, Choice): those one of whose picks a branch's commit names in its `Factory-Feedback` trailer, as the pick the first such round acted on (`standingPick`); a reply in its thread after that is new Feedback, answered or not, and leaves it settled as it was. `answeredBy` gives each answered piece of Feedback's id the short id of the commit that answered it. An issue with no pick, or whose picks no round has answered yet, is not settled. An issue two Reviews both raised shows once, as the later settled it.
export function settledOf(
	questions: readonly ChoiceQuestion[],
	answeredBy: ReadonlyMap<string, string>
): Settled[] {
	const found = new Map<string, Settled>();
	for (const q of questions) {
		const standing = standingPick(q, (id) => answeredBy.get(id));
		const pick = standing?.answered === true ? standing.pick : undefined;
		const commit = pick === undefined ? undefined : answeredBy.get(pick.id);
		const choice = q.choices.find((c) => c.letter === pick?.pick?.letter);
		if (pick === undefined || commit === undefined || choice === undefined) continue;
		found.set(q.problem, {
			problem: q.problem,
			choice,
			note: pick.pick?.note ?? '',
			by: pick.author,
			commit
		});
	}
	return [...found.values()];
}

// One piece of feedback as a line of a list: its id, its author, and where it sits.
export function feedbackLine(u: Unanswered): string {
	const f = u.feedback;
	const at =
		f.path === undefined
			? ''
			: ` on \`${f.line === undefined ? f.path : `${f.path}:${String(f.line)}`}\`${f.outdated === true ? ' (an earlier version)' : ''}`;
	return `- \`${f.id}\` by ${f.author}${at}: ${u.why}`;
}

// What a reply to answered feedback says, naming the Choice a pick acted on, and that the piece needed no change when the Session said so; the Code host adds the footer.
export const replyText = (commit: string, note: string, choice?: Choice, noChange = false) => {
	if (choice === undefined)
		return `Answered in ${commit}${noChange ? ', no change was needed' : ''}: ${note}`;
	const none = noChange ? 'No change was needed. ' : '';
	return `Answered in ${commit}: ${choice.letter}, ${bareLabel(choice.label)}. ${none}${note}`;
};

// What a Feature whose round was thrown away tells a person: why, in the sentence the comment and the Status note open with, and each piece left unanswered. The pull request's Feedback section holds the rest.
export function thrownAwayAsk(
	end: Extract<FeedbackRoundEnd, { kind: 'failed' }>
): Pick<WaitingComment, 'sentence' | 'cause' | 'pull'> {
	const kept = end.side === null ? '' : ` The attempt is kept on branch \`${end.side}\`.`;
	return {
		sentence: `Nightjar could not answer the feedback on its pull request: ${end.why}.`,
		cause: `Its Feedback round was thrown away.${kept}\n\nLeft unanswered:\n\n${end.left.map(feedbackLine).join('\n')}`,
		pull: { url: end.pull.url, section: 'Feedback' }
	};
}

// The Feedback rounds of a branch, from the ledger: one Session each, its fix rounds resuming it.
export function feedbackRounds(
	entries: readonly Entry[],
	repo: string,
	branch: string
): { readonly rounds: number; readonly usd: number } {
	const ours = entries.filter(
		(e) => e.step === 'feedback' && e.repo === repo && e.branch === branch
	);
	return {
		rounds: new Set(ours.map((e) => e.session)).size,
		usd: ours.reduce((n, e) => n + e.costUsd, 0)
	};
}

// The pull request's Feedback section: every round its branch had, what they cost, and what this run left unanswered.
export function feedbackSection(
	spent: { readonly rounds: number; readonly usd: number },
	left: readonly Unanswered[]
): string {
	const rounds = `${String(spent.rounds)} Feedback round${spent.rounds === 1 ? '' : 's'}`;
	const head = `## Feedback\n\n${rounds} on this branch, $${spent.usd.toFixed(2)}.`;
	return left.length === 0
		? head
		: `${head}\n\nLeft unanswered:\n\n${left.map(feedbackLine).join('\n')}`;
}
