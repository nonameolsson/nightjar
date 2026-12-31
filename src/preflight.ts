// The Preflight (GLOSSARY.md): one reading Session before a Feature's first Ticket is built, which says whether the Feature's Sessions can build it in the sandbox. It fails open: a Preflight that gives no answer lets the build go on, and the pull request says why.
import { pauseFacts, type CodingAgent, type PreflightOutcome } from './coding-agent.js';
import { DEFAULT_PREFLIGHT } from './config.js';
import type { Note } from './logbook.js';
import type { PreflightAnswer } from './prompt.js';
import { runSession, type Runner, type Worded } from './session-runner.js';
import type { Allowance, Entry, LogEntry } from './spend.js';
import type { Comment, Feature, Ticket } from './tracker.js';
import type { Halt, WorkflowConfig } from './workflow.js';
import type { Worktree } from './worktree.js';

export type PreflightEnd =
	| { readonly kind: 'answered'; readonly answer: PreflightAnswer }
	// it gave no answer, and why: the build goes on as if it had not run
	| { readonly kind: 'none'; readonly why: string }
	| Halt;

const PREFLIGHT_WORDS =
	'Preflight: Nightjar reads this Feature to check that its Sessions can build it, before its first Ticket';

// The Status note's sentence while the Preflight runs, under the Building state word.
export const PREFLIGHT_SENTENCE = `${PREFLIGHT_WORDS}.`;

// The same sentence while Try `attempt` of `of` waits to start after a Passing fault, worded as a Ticket's retry is.
export const preflightRetrySentence = (attempt: number, of: number) =>
	`${PREFLIGHT_WORDS}, retrying after a fault (try ${String(attempt)} of ${String(of)}).`;

// The share of its cap a Preflight needs left to start another Try. A Preflight costs cents, so the floor every other Session needs, a dollar, would leave the default $1 cap no room for a retry.
export const PREFLIGHT_RETRY_SHARE = 0.25;

// The words a run's Status note line and its pull request's headline end with, when its Preflight gave no answer.
export const preflightMissText = (why: string) =>
	`The Preflight gave no answer (${why}), so the build went on without it.`;

// How much of each question the Logbook keeps.
const LOGGED_QUESTION_CHARS = 500;

// Where a fix for a Feature that is out of reach usually goes, which a person is told after the Preflight's reason.
export const OUT_OF_REACH_FIX =
	'A fix usually goes in `factory.json`: `setup` for something missing in the worktree, such as a dependency or a tool, or `allowedCommands` for a command a Session may run. A Session has no network, so what needs one cannot be fetched there.';

// Whether this machine's ledger holds a `buildable` answer from an earlier Preflight for the branch, which the next Go does not ask for again. Questions, out of reach and no answer are not remembered, so the next Go runs it once more; another machine has no such line and runs it once more too.
export const preflightRemembered = (
	entries: readonly Entry[],
	repo: string,
	branch: string
): boolean =>
	entries.some(
		(e) =>
			e.step === 'preflight' && e.repo === repo && e.branch === branch && e.answer === 'buildable'
	);

// What the Preflight works with: the run's seams and worktree, and how the run shows and logs it.
export interface PreflightContext {
	readonly codingAgent: Pick<CodingAgent, 'preflight'>;
	readonly newId: () => string;
	readonly say: (line: string) => void;
	// the waits between Tries, the clock, the money left of a cap, and a person's Stop: what the Session runner runs the Session on
	readonly sleep: (ms: number, signal?: AbortSignal) => Promise<void>;
	readonly now: () => Date;
	readonly allowance: (cap: number, spent: number) => Allowance;
	readonly signal?: AbortSignal;
	// factory.json's preflight caps, each at its default when it names none
	readonly caps: { readonly usd?: number; readonly minutes?: number };
	// factory.json's setup, which ran in the worktree before the Preflight
	readonly setupCommand?: string;
	readonly feature: Feature;
	// in Build order
	readonly tickets: readonly Ticket[];
	// only Trusted comments
	readonly featureComments: readonly Comment[];
	readonly workflow: { readonly name: string; readonly workflow: WorkflowConfig } | null;
	readonly tree: Pick<Worktree, 'at' | 'head' | 'changed' | 'revert'>;
	readonly log: (entry: LogEntry) => void;
	readonly note: Note;
	// marks the run building, as Try `attempt` of the Session `session`
	readonly building: (session: string, attempt: number) => void;
	// says on the Status note that Try `attempt` is about to start, for a run that has one
	readonly retrying?: (attempt: number) => void | Promise<void>;
}

// The ledger's words for one Try's answer; a Try that changed a file is already a lasting failure by then.
const wordedOf = (got: PreflightOutcome): Worded | null => {
	switch (got.kind) {
		case 'paused':
			return { outcome: `paused: ${got.why}`, end: 'paused' };
		case 'aborted':
			return { outcome: 'stopped by a person', end: 'stopped' };
		case 'failed':
			return { outcome: `failed: ${got.why}`, end: 'failed' };
		case 'answered': {
			const { answer } = got.answer;
			return { outcome: answer, end: 'done', answer };
		}
	}
};

// One Preflight Session, through the Session runner: a Passing fault gets another Try, each from the commit before the first. Whatever a Try left in the worktree is thrown away, and an answer from a Session that changed a file counts as none, a lasting failure; a file left before it started is not its own.
export async function preflight(ctx: PreflightContext): Promise<PreflightEnd> {
	const { tree, feature } = ctx;
	const before = await tree.head();
	// what setup or a run before left is not the Session's: only a file changed since it started counts
	const left = new Set(await tree.changed());
	const usd = ctx.caps.usd ?? DEFAULT_PREFLIGHT.usd;
	const minutes = ctx.caps.minutes ?? DEFAULT_PREFLIGHT.minutes;
	const runner: Runner = {
		newId: ctx.newId,
		say: ctx.say,
		sleep: ctx.sleep,
		now: ctx.now,
		allowance: ctx.allowance,
		...(ctx.signal === undefined ? {} : { signal: ctx.signal }),
		tree: { revert: (commit) => tree.revert(commit), restore: () => Promise.resolve() }
	};
	const ran = await runSession<PreflightOutcome>(runner, {
		name: `#${feature.id}: Preflight`,
		start: { kind: 'fresh', said: (id) => `#${feature.id}: Preflight, session ${id}` },
		reset: { to: 'commit', commit: before },
		usd,
		floorUsd: usd * PREFLIGHT_RETRY_SHARE,
		deadline: ctx.now().getTime() + minutes * 60_000,
		line: { step: 'preflight', ticket: null },
		request: async (t) => {
			const got = await ctx.codingAgent.preflight({
				kind: 'preflight',
				at: tree.at,
				sessionId: t.sessionId,
				feature,
				tickets: ctx.tickets,
				featureComments: ctx.featureComments,
				...(ctx.workflow === null ? {} : { workflow: ctx.workflow }),
				...(ctx.setupCommand === undefined ? {} : { setupCommand: ctx.setupCommand }),
				minutes: t.minutes ?? minutes,
				budgetUsd: t.budgetUsd
			});
			const changed =
				(await tree.head()) !== before || (await tree.changed()).some((file) => !left.has(file));
			if (!changed) return got;
			await tree.revert(before);
			ctx.note({
				kind: 'thrownAway',
				branch: null,
				why: 'the Preflight changed a file',
				session: got.sessionId
			});
			// an answer from a Session that changed a file counts as none; a pause, a stop or a failure stands
			return got.kind === 'answered'
				? {
						kind: 'failed',
						why: 'it changed a file, which was thrown away',
						failure: 'lasting',
						sessionId: got.sessionId,
						costUsd: got.costUsd,
						...(got.models === undefined ? {} : { models: got.models }),
						...(got.refused === undefined ? {} : { refused: got.refused }),
						...(got.login === undefined ? {} : { login: got.login })
					}
				: got;
		},
		building: (session, attempt) => ctx.building(session, attempt),
		outcome: wordedOf,
		log: ctx.log,
		again: () => undefined,
		...(ctx.retrying === undefined ? {} : { retrying: ctx.retrying })
	});
	const { answer: got } = ran;
	const none = (why: string): PreflightEnd => {
		ctx.say(`#${feature.id}: the Preflight gave no answer: ${why}`);
		ctx.note({ kind: 'preflight', answer: null, why, session: got.sessionId });
		return { kind: 'none', why };
	};
	switch (got.kind) {
		case 'paused':
			return { kind: 'paused', why: got.why, ...pauseFacts(got) };
		case 'aborted':
			return { kind: 'aborted' };
		case 'failed': {
			// a reason of more than one line is a command's output; its first line says it
			const [first = ''] = got.why.split('\n');
			return none(first.trim());
		}
		case 'answered': {
			const { answer } = got.answer;
			ctx.note({
				kind: 'preflight',
				answer,
				...(got.answer.answer === 'questions'
					? {
							questions: got.answer.questions.map((q) => q.question.slice(0, LOGGED_QUESTION_CHARS))
						}
					: {}),
				...(got.answer.answer === 'out of reach' ? { reason: got.answer.reason } : {}),
				session: got.sessionId
			});
			return { kind: 'answered', answer: got.answer };
		}
	}
}
