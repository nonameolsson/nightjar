// The Preflight (GLOSSARY.md): one reading Session before a Feature's first Ticket is built, which says whether the Feature's Sessions can build it in the sandbox. It fails open: a Preflight that gives no answer lets the build go on, and the pull request says why.
import { pauseFacts, type CodingAgent } from './coding-agent.js';
import { DEFAULT_PREFLIGHT } from './config.js';
import type { Note } from './logbook.js';
import type { PreflightAnswer } from './prompt.js';
import { sessionFactsOf, type Entry, type LogEntry, type SessionEnd } from './spend.js';
import type { Comment, Feature, Ticket } from './tracker.js';
import type { Halt, WorkflowConfig } from './workflow.js';
import type { Worktree } from './worktree.js';

export type PreflightEnd =
	| { readonly kind: 'answered'; readonly answer: PreflightAnswer }
	// it gave no answer, and why: the build goes on as if it had not run
	| { readonly kind: 'none'; readonly why: string }
	| Halt;

// The Status note's sentence while the Preflight runs, under the Building state word.
export const PREFLIGHT_SENTENCE =
	'Preflight: Nightjar reads this Feature to check that its Sessions can build it, before its first Ticket.';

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
	readonly building: (session: string) => void;
}

// One Preflight Session. Whatever it left in the worktree is thrown away, and an answer from a Session that changed a file counts as none; a file left before it started is not its own.
export async function preflight(ctx: PreflightContext): Promise<PreflightEnd> {
	const { tree, feature } = ctx;
	const before = await tree.head();
	// what setup or a run before left is not the Session's: only a file changed since it started counts
	const left = new Set(await tree.changed());
	const sessionId = ctx.newId();
	ctx.say(`#${feature.id}: Preflight, session ${sessionId}`);
	ctx.building(sessionId);
	const got = await ctx.codingAgent.preflight({
		kind: 'preflight',
		at: tree.at,
		sessionId,
		feature,
		tickets: ctx.tickets,
		featureComments: ctx.featureComments,
		...(ctx.workflow === null ? {} : { workflow: ctx.workflow }),
		...(ctx.setupCommand === undefined ? {} : { setupCommand: ctx.setupCommand }),
		minutes: ctx.caps.minutes ?? DEFAULT_PREFLIGHT.minutes,
		budgetUsd: ctx.caps.usd ?? DEFAULT_PREFLIGHT.usd
	});
	const changed =
		(await tree.head()) !== before || (await tree.changed()).some((file) => !left.has(file));
	if (changed) {
		await tree.revert(before);
		ctx.note({
			kind: 'thrownAway',
			branch: null,
			why: 'the Preflight changed a file',
			session: got.sessionId
		});
	}
	const log = (outcome: string, end: SessionEnd, extra: Partial<LogEntry> = {}) =>
		ctx.log({
			ticket: null,
			step: 'preflight',
			session: got.sessionId,
			costUsd: got.costUsd,
			...sessionFactsOf(got),
			outcome,
			end,
			...extra
		});
	const none = (why: string): PreflightEnd => {
		ctx.say(`#${feature.id}: the Preflight gave no answer: ${why}`);
		ctx.note({ kind: 'preflight', answer: null, why, session: got.sessionId });
		return { kind: 'none', why };
	};
	switch (got.kind) {
		case 'paused':
			log(`paused: ${got.why}`, 'paused');
			return { kind: 'paused', why: got.why, ...pauseFacts(got) };
		case 'aborted':
			log('stopped by a person', 'stopped');
			return { kind: 'aborted' };
		case 'failed': {
			log(`failed: ${got.why}`, 'failed', { failure: got.failure });
			// a reason of more than one line is a command's output; its first line says it
			const [first = ''] = got.why.split('\n');
			return none(first.trim());
		}
		case 'answered': {
			if (changed) {
				const why = 'it changed a file, which was thrown away';
				log(`failed: ${why}`, 'failed', { failure: 'lasting' });
				return none(why);
			}
			const { answer } = got.answer;
			log(answer, 'done', { answer });
			ctx.note({
				kind: 'preflight',
				answer,
				...(got.answer.answer === 'questions'
					? { questions: got.answer.questions.map((q) => q.slice(0, LOGGED_QUESTION_CHARS)) }
					: {}),
				...(got.answer.answer === 'out of reach' ? { reason: got.answer.reason } : {}),
				session: got.sessionId
			});
			return { kind: 'answered', answer: got.answer };
		}
	}
}
